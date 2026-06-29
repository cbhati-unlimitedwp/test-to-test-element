#!/usr/bin/env node
/**
 * Capture a real baseline pair from a Figma plugin export JSON file.
 *
 * Usage:
 *   node scripts/capture-real-baseline.cjs --slug client-acme-home --payload path/to/export.json
 *   node scripts/capture-real-baseline.cjs --slug client-acme-home --payload path/to/export.json --dataset
 *
 * Writes:
 *   baselines/captured/real/<slug>-payload.json
 *   baselines/captured/real/<slug>-elementor-response.json
 * Optional --dataset also writes backend/dataset/<slug>/ via saveConversionDataset.
 */

const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { saveConversionDataset, sanitizeDatasetSlug } = require("../src/dataset/saveConversionDataset");

const realDir = path.resolve(__dirname, "../../baselines/captured/real");
const manifestPath = path.join(realDir, "acceptance-manifest.json");

function parseArgs(argv) {
  const args = { slug: "", payload: "", dataset: false, skipManifest: false };
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--slug" || token === "-s") {
      args.slug = argv[i + 1] || "";
      i += 1;
      continue;
    }
    if (token === "--payload" || token === "-p") {
      args.payload = argv[i + 1] || "";
      i += 1;
      continue;
    }
    if (token === "--dataset" || token === "-d") {
      args.dataset = true;
    }
    if (token === "--skip-manifest") {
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
  throw new Error("JSON must be a plugin export (selection[]) or exports/latest-export requestPayload.");
}

function updateManifest(slug, source) {
  let manifest = { version: "1.0", entries: [] };
  if (fs.existsSync(manifestPath)) {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (!Array.isArray(manifest.entries)) {
      manifest.entries = [];
    }
  }
  const existing = manifest.entries.find((e) => e.slug === slug);
  const entry = {
    slug,
    source,
    capturedAt: new Date().toISOString(),
    minVisualScore: 0.8,
    requireQaWhenScreenshotsPresent: true,
  };
  if (existing) {
    Object.assign(existing, entry);
  } else {
    manifest.entries.push(entry);
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

function main() {
  const { slug: rawSlug, payload: payloadPath, dataset, skipManifest } = parseArgs(process.argv);
  const slug = sanitizeDatasetSlug(rawSlug);
  if (!slug || slug === "export") {
    console.error("Usage: node scripts/capture-real-baseline.cjs --slug <name> --payload <file.json> [--dataset]");
    process.exit(1);
  }
  if (!payloadPath || !fs.existsSync(payloadPath)) {
    console.error(`Payload file not found: ${payloadPath}`);
    process.exit(1);
  }

  fs.mkdirSync(realDir, { recursive: true });
  const payload = loadPayload(path.resolve(payloadPath));
  const result = convertSelectionToElementor(payload);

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
      2,
    )}\n`,
    "utf8",
  );

  if (!skipManifest) {
    updateManifest(slug, "figma-export");
  }

  console.log(`Wrote ${payloadOut}`);
  console.log(`Wrote ${responseOut}`);

  if (dataset) {
    const saved = saveConversionDataset({
      datasetSlug: slug,
      payload,
      conversionPlan: result.diagnostics?.conversionPlan,
      elementorDocument: result.elementorDocument,
    });
    console.log(`Dataset: ${saved.directory}`);
    console.log(`  files: ${saved.filesWritten.join(", ")}`);
    if (!saved.hasWordpressScreenshot) {
      console.log("  Tip: add wordpress-screenshot.png then run npm run qa-dataset -- --slug " + slug);
    }
  }

  console.log("Run: npm run validate-real-baselines");
}

main();
