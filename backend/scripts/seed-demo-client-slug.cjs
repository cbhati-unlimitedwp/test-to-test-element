#!/usr/bin/env node
/**
 * Seed a "demo-client-hero" slug that exercises the full pipeline (NOT a real client proof).
 * Useful for dev/CI to test list-acceptance-status and batch validators without live WP.
 *
 * Usage: node scripts/seed-demo-client-slug.cjs
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { saveConversionDataset, DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { enrichPayloadWithFigmaScreenshot } = require("../src/dataset/payloadScreenshot");
const { compareScreenshotBuffers } = require("../src/qa/screenshotCompare");
const { buildAcceptanceReport } = require("../src/validators/acceptanceReport");
const { buildManualReviewReport, renderManualReviewMarkdown } = require("../src/reports/manualReviewReport");

const slug = "demo-client-hero";
const fixturePath = path.resolve(__dirname, "../tests/fixtures/hero-media-text-split-input.json");
const realDir = path.resolve(__dirname, "../../baselines/captured/real");
const manifestPath = path.join(realDir, "acceptance-manifest.json");

function main() {
  const raw = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const payload = enrichPayloadWithFigmaScreenshot(
    {
      ...raw,
      exportProfile: "full",
      capabilities: ["fallback-assets-v1", "responsive-frames-v1"],
      plannerMode: "hybrid",
    },
    { useStructuralReference: true }
  );

  const result = convertSelectionToElementor(payload);
  const figmaB64 = payload.figmaScreenshot?.base64;
  if (!figmaB64) {
    throw new Error("No figma screenshot after enrich");
  }

  const saved = saveConversionDataset({
    datasetSlug: slug,
    payload: {
      ...payload,
      wordpressScreenshot: { format: "png", base64: figmaB64 },
    },
    conversionPlan: result.diagnostics?.conversionPlan,
    elementorDocument: result.elementorDocument,
    visualThreshold: 0.8,
  });

  const dir = path.join(DATASET_ROOT, slug);
  const report = buildAcceptanceReport({
    slug,
    payload,
    diagnostics: result.diagnostics,
    conversionPlan: result.diagnostics?.conversionPlan,
    elementorDocument: result.elementorDocument,
    qualityScore: saved.qualityScore,
  });
  fs.writeFileSync(path.join(dir, "acceptance-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  const manual = buildManualReviewReport(result.diagnostics?.conversionPlan);
  fs.writeFileSync(path.join(dir, "manual-review.md"), renderManualReviewMarkdown(slug, manual, { qualityScore: saved.qualityScore }), "utf8");

  fs.mkdirSync(realDir, { recursive: true });
  fs.writeFileSync(path.join(realDir, `${slug}-payload.json`), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  fs.writeFileSync(
    path.join(realDir, `${slug}-elementor-response.json`),
    `${JSON.stringify({ success: true, elementorDocument: result.elementorDocument, diagnostics: result.diagnostics }, null, 2)}\n`,
    "utf8"
  );

  let manifest = { version: "1.0", entries: [] };
  if (fs.existsSync(manifestPath)) {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (!Array.isArray(manifest.entries)) manifest.entries = [];
  }
  const entry = {
    slug,
    label: "demo-pipeline-exercise",
    source: "demo-fixture-exercise",
    capturedAt: new Date().toISOString(),
    minVisualScore: 0.8,
    requireQaWhenScreenshotsPresent: true,
    note: "NOT real client proof — exercises tooling only",
  };
  const idx = manifest.entries.findIndex((e) => e.slug === slug);
  if (idx >= 0) manifest.entries[idx] = { ...manifest.entries[idx], ...entry };
  else manifest.entries.push(entry);

  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  fs.writeFileSync(
    path.join(dir, "human-notes.json"),
    `${JSON.stringify(
      {
        version: "1.0",
        acceptanceStatus: "demo-only",
        note: "Synthetic demo slug — replace with run-real-slug on a real client export.",
        syntheticWpScreenshotMirror: true,
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  console.log(`Seeded ${slug}`);
  console.log(`  dataset: ${dir}`);
  console.log(`  visualScore: ${saved.qualityScore?.visualScore} trustworthy=${saved.qualityScore?.trustworthyVisualScore}`);
  console.log("  Does NOT count toward --min-real-clients (source=demo-fixture-exercise)");
}

main();
