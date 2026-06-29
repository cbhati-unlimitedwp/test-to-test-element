#!/usr/bin/env node
/**
 * One-command real-slug pipeline (covers audit points 1-5).
 *
 * What it does (in order):
 *   1. Load a real Figma plugin export payload (must contain real, full-size figma screenshot
 *      OR a fallback asset PNG, not a 1x1 placeholder).
 *   2. Run the backend converter (planner + mapper) on the payload.
 *   3. Optionally capture a real WordPress page screenshot via Playwright (--wp-url) OR
 *      load a screenshot PNG from disk (--wp-screenshot).
 *   4. Save backend/dataset/<slug>/ with payload, plan, elementor output, both screenshots,
 *      quality-score.json, human-notes.json.
 *   5. Write a baselines/captured/real/<slug>-payload.json + -elementor-response.json pair and
 *      upsert acceptance-manifest.json (without acceptPlaceholderScreenshots).
 *   6. Print a pass/fail summary and exit non-zero if the result is not trustworthy.
 *
 * Usage:
 *   node scripts/run-real-slug.cjs \
 *       --slug client-acme-home \
 *       --payload ./exports/acme-home.json \
 *       --wp-url https://staging.acme.test/home \
 *       --threshold 0.8
 *
 *   node scripts/run-real-slug.cjs \
 *       --slug client-acme-home \
 *       --payload ./exports/acme-home.json \
 *       --wp-screenshot ./exports/acme-home-wp.png
 *
 * Required: --slug, --payload
 * Optional: --wp-url OR --wp-screenshot, --threshold, --label
 */

const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { saveConversionDataset, sanitizeDatasetSlug, DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { isPlaceholderScreenshotSize, MIN_REAL_SCREENSHOT_DIMENSION } = require("../src/qa/screenshotCompare");
const { validateExportReadiness } = require("../src/validators/exportReadiness");
const { buildAcceptanceReport } = require("../src/validators/acceptanceReport");
const { buildManualReviewReport, renderManualReviewMarkdown } = require("../src/reports/manualReviewReport");

const realDir = path.resolve(__dirname, "../../baselines/captured/real");
const manifestPath = path.join(realDir, "acceptance-manifest.json");

function parseArgs(argv) {
  const args = {
    slug: "",
    payload: "",
    wpUrl: "",
    wpScreenshot: "",
    threshold: 0.8,
    label: "",
    strictExport: false,
    retrainIfReady: false,
    skipManifest: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    const next = argv[i + 1];
    if ((token === "--slug" || token === "-s") && next) {
      args.slug = next;
      i += 1;
    } else if ((token === "--payload" || token === "-p") && next) {
      args.payload = next;
      i += 1;
    } else if (token === "--wp-url" && next) {
      args.wpUrl = next;
      i += 1;
    } else if (token === "--wp-screenshot" && next) {
      args.wpScreenshot = next;
      i += 1;
    } else if ((token === "--threshold" || token === "-t") && next) {
      args.threshold = Number(next);
      i += 1;
    } else if (token === "--label" && next) {
      args.label = next;
      i += 1;
    } else if (token === "--strict-export") {
      args.strictExport = true;
    } else if (token === "--retrain-if-ready") {
      args.retrainIfReady = true;
    } else if (token === "--skip-manifest") {
      args.skipManifest = true;
    }
  }
  return args;
}

function loadPayload(payloadPath) {
  const raw = fs.readFileSync(payloadPath, "utf8");
  const data = JSON.parse(raw);
  if (Array.isArray(data.selection)) {
    return data;
  }
  if (data.requestPayload && Array.isArray(data.requestPayload.selection)) {
    return data.requestPayload;
  }
  throw new Error(
    "Payload JSON must be a plugin export (selection[]) or exports/latest-export wrapper (requestPayload.selection[])."
  );
}

async function maybeCaptureWordPressBase64({ wpUrl, wpScreenshot }) {
  if (wpScreenshot) {
    const abs = path.resolve(wpScreenshot);
    if (!fs.existsSync(abs)) {
      throw new Error(`--wp-screenshot file not found: ${abs}`);
    }
    return fs.readFileSync(abs).toString("base64");
  }
  if (wpUrl) {
    const { captureWordPressPageScreenshotBase64 } = require("../src/services/wpPageScreenshot");
    const base64 = await captureWordPressPageScreenshotBase64(wpUrl);
    if (!base64) {
      throw new Error(
        `Failed to capture ${wpUrl}. Run: npm run setup-playwright. Then retry. Or pass --wp-screenshot.`
      );
    }
    return base64;
  }
  return null;
}

function upsertManifest(slug, label, source) {
  fs.mkdirSync(realDir, { recursive: true });
  let manifest = { version: "1.0", entries: [] };
  if (fs.existsSync(manifestPath)) {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (!Array.isArray(manifest.entries)) {
      manifest.entries = [];
    }
  }
  const entry = {
    slug,
    label: label || slug,
    source,
    capturedAt: new Date().toISOString(),
    minVisualScore: 0.8,
    requireQaWhenScreenshotsPresent: true,
    datasetDirectory: `backend/dataset/${slug}`,
  };
  const existing = manifest.entries.findIndex((e) => e.slug === slug);
  if (existing >= 0) {
    delete manifest.entries[existing].acceptPlaceholderScreenshots;
    manifest.entries[existing] = { ...manifest.entries[existing], ...entry };
  } else {
    manifest.entries.push(entry);
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

function writeBaselinePair(slug, payload, result) {
  fs.mkdirSync(realDir, { recursive: true });
  const payloadOut = path.join(realDir, `${slug}-payload.json`);
  const responseOut = path.join(realDir, `${slug}-elementor-response.json`);
  fs.writeFileSync(payloadOut, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  fs.writeFileSync(
    responseOut,
    `${JSON.stringify(
      {
        success: true,
        elementorDocument: result.elementorDocument,
        diagnostics: result.diagnostics,
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  return { payloadOut, responseOut };
}

function summarize(qualityScore) {
  if (!qualityScore) {
    return "no visual QA (missing one screenshot)";
  }
  const f = qualityScore.details?.figmaSize;
  const w = qualityScore.details?.wordpressSize;
  const dims = `figma=${f?.width}x${f?.height} wp=${w?.width}x${w?.height}`;
  return `visualScore=${qualityScore.visualScore} trustworthy=${qualityScore.trustworthyVisualScore} ${dims}`;
}

async function main() {
  const args = parseArgs(process.argv);
  const rawSlug = args.slug;
  const slug = sanitizeDatasetSlug(rawSlug);
  if (!slug || slug === "export") {
    console.error("Usage: node scripts/run-real-slug.cjs --slug <name> --payload <file.json> [--wp-url <url> | --wp-screenshot <file.png>] [--threshold 0.8] [--label <text>]");
    process.exit(1);
  }
  if (!args.payload || !fs.existsSync(args.payload)) {
    console.error(`--payload file not found: ${args.payload}`);
    process.exit(1);
  }

  console.log(`[1/7] Loading payload: ${args.payload}`);
  const payload = loadPayload(path.resolve(args.payload));

  console.log("[2/7] Export readiness check...");
  const exportCheck = validateExportReadiness(payload);
  for (const w of exportCheck.warnings) {
    console.warn(`  WARN: ${w}`);
  }
  for (const e of exportCheck.errors) {
    console.error(`  ERR:  ${e}`);
  }
  if (!exportCheck.ok || (args.strictExport && exportCheck.warnings.length > 0)) {
    console.error("\nResult: FAIL — fix export payload before convert (Full mode, real screenshot).");
    process.exit(5);
  }

  console.log("[3/7] Converting (planner + mapper)...");
  const result = convertSelectionToElementor(payload);

  console.log("[4/7] Resolving WordPress screenshot...");
  const wpBase64 = await maybeCaptureWordPressBase64(args);
  if (wpBase64) {
    payload.wordpressScreenshot = { format: "png", base64: wpBase64 };
  }

  console.log(`[5/7] Saving dataset backend/dataset/${slug}/ ...`);
  const saved = saveConversionDataset({
    datasetSlug: slug,
    payload,
    conversionPlan: result.diagnostics?.conversionPlan,
    elementorDocument: result.elementorDocument,
    visualThreshold: args.threshold,
  });
  console.log(`  files: ${saved.filesWritten.join(", ")}`);

  console.log("[6/7] Writing baselines/captured/real/ pair + manifest...");
  const { payloadOut, responseOut } = writeBaselinePair(slug, payload, result);
  if (!args.skipManifest) {
    upsertManifest(slug, args.label, "client-real-export");
  }
  console.log(`  ${payloadOut}`);
  console.log(`  ${responseOut}`);

  const datasetDir = path.join(DATASET_ROOT, slug);
  const acceptanceReport = buildAcceptanceReport({
    slug,
    payload,
    diagnostics: result.diagnostics,
    conversionPlan: result.diagnostics?.conversionPlan,
    elementorDocument: result.elementorDocument,
    qualityScore: saved.qualityScore,
  });
  fs.writeFileSync(
    path.join(datasetDir, "acceptance-report.json"),
    `${JSON.stringify(acceptanceReport, null, 2)}\n`,
    "utf8"
  );

  const manualReport = buildManualReviewReport(result.diagnostics?.conversionPlan);
  fs.writeFileSync(
    path.join(datasetDir, "manual-review.md"),
    renderManualReviewMarkdown(slug, manualReport, { qualityScore: saved.qualityScore }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(datasetDir, "manual-review.json"),
    `${JSON.stringify({ slug, ...manualReport }, null, 2)}\n`,
    "utf8"
  );
  console.log("[7/7] Wrote acceptance-report.json + manual-review.md");

  if (args.retrainIfReady) {
    const { execFileSync } = require("child_process");
    console.log("Running retrain-if-ready...");
    execFileSync(process.execPath, [path.join(__dirname, "retrain-if-ready.cjs")], {
      cwd: path.resolve(__dirname, ".."),
      stdio: "inherit",
    });
  }

  console.log("\n--- Acceptance ---");
  console.log(`slug:         ${slug}`);
  console.log(`figma png:    ${saved.hasFigmaScreenshot ? "present" : "MISSING"}`);
  console.log(`wp png:       ${saved.hasWordpressScreenshot ? "present" : "MISSING"}`);
  console.log(`quality:      ${summarize(saved.qualityScore)}`);

  const qs = saved.qualityScore;
  if (!qs) {
    console.log("\nResult: PARTIAL — dataset saved without visual QA. Provide --wp-url or --wp-screenshot to enable scoring.");
    process.exit(2);
  }

  const figmaSize = qs.details?.figmaSize || {};
  const wpSize = qs.details?.wordpressSize || {};
  const placeholder =
    isPlaceholderScreenshotSize(figmaSize) || isPlaceholderScreenshotSize(wpSize);

  if (placeholder) {
    console.error(
      `\nResult: FAIL — placeholder screenshot detected (need >= ${MIN_REAL_SCREENSHOT_DIMENSION}px on each axis).`
    );
    process.exit(3);
  }
  if (!qs.passedThreshold) {
    console.error(`\nResult: FAIL — visualScore ${qs.visualScore} < threshold ${qs.threshold}.`);
    process.exit(4);
  }
  if (acceptanceReport.blockers.length > 0) {
    console.warn(`\nVisual QA passed but acceptance blockers remain:`);
    for (const b of acceptanceReport.blockers) {
      console.warn(`  - ${b}`);
    }
  }
  console.log(`\nResult: PASS — visualScore ${qs.visualScore} >= ${qs.threshold}.`);
  console.log(`Next: npm run validate-svg-fallback -- --slug ${slug}`);
  console.log(`      npm run validate-responsive-export -- --slug ${slug}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});
