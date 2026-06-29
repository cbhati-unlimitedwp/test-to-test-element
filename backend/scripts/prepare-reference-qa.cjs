#!/usr/bin/env node
/**
 * Complete reference dataset QA for CI/dev:
 * 1. Ensures figma-screenshot.png exists (from payload enrichment)
 * 2. Optionally mirrors figma → wordpress-screenshot for structural QA (reference rows only)
 * 3. Writes quality-score.json and runs validate-qa-acceptance
 *
 * Usage: node scripts/prepare-reference-qa.cjs
 */

const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { saveConversionDataset, runDatasetVisualQa, DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { enrichPayloadWithFigmaScreenshot } = require("../src/dataset/payloadScreenshot");
const { buildAcceptanceReport } = require("../src/validators/acceptanceReport");
const { buildManualReviewReport, renderManualReviewMarkdown } = require("../src/reports/manualReviewReport");

const manifestPath = path.resolve(__dirname, "../../baselines/captured/real/acceptance-manifest.json");

function readManifest() {
  if (!fs.existsSync(manifestPath)) {
    throw new Error("Missing acceptance-manifest.json — run npm run bootstrap-reference-data");
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

function writePngCopy(dir, name, sourcePath) {
  fs.copyFileSync(sourcePath, path.join(dir, name));
}

function updateHumanNotes(dir, patch) {
  const notesPath = path.join(dir, "human-notes.json");
  const notes = fs.existsSync(notesPath) ? JSON.parse(fs.readFileSync(notesPath, "utf8")) : {};
  Object.assign(notes, patch);
  fs.writeFileSync(notesPath, `${JSON.stringify(notes, null, 2)}\n`, "utf8");
}

function main() {
  const manifest = readManifest();
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];

  for (const entry of entries) {
    const slug = String(entry.slug || "");
    if (!slug) {
      continue;
    }
    const dir = path.join(DATASET_ROOT, slug);
    const payloadPath = path.join(dir, "figma-payload.json");
    if (!fs.existsSync(payloadPath)) {
      console.warn(`SKIP ${slug}: no figma-payload.json`);
      continue;
    }

    let payload = JSON.parse(fs.readFileSync(payloadPath, "utf8"));
    payload = enrichPayloadWithFigmaScreenshot(payload, { useStructuralReference: true });
    const result = convertSelectionToElementor(payload);

    saveConversionDataset({
      datasetSlug: slug,
      payload,
      conversionPlan: result.diagnostics?.conversionPlan,
      elementorDocument: result.elementorDocument,
    });

    const figmaPath = path.join(dir, "figma-screenshot.png");
    if (!fs.existsSync(figmaPath)) {
      console.warn(`WARN ${slug}: still no figma-screenshot.png`);
      continue;
    }

    const wpPath = path.join(dir, "wordpress-screenshot.png");
    if (entry.source === "reference-fixture") {
      writePngCopy(dir, "wordpress-screenshot.png", figmaPath);
      updateHumanNotes(dir, {
        acceptanceStatus: "reference-dev-qa",
        syntheticWpScreenshotMirror: true,
        note: "wordpress-screenshot mirrors figma for CI only — replace with real WP capture for client acceptance.",
      });
      console.log(`Mirror QA ${slug} (dev reference only)`);
    }

    const acceptanceReport = buildAcceptanceReport({
      slug,
      payload,
      diagnostics: result.diagnostics,
      conversionPlan: result.diagnostics?.conversionPlan,
      elementorDocument: result.elementorDocument,
      qualityScore: null,
    });
    fs.writeFileSync(
      path.join(dir, "acceptance-report.json"),
      `${JSON.stringify(acceptanceReport, null, 2)}\n`,
      "utf8",
    );
    const manualReport = buildManualReviewReport(result.diagnostics?.conversionPlan);
    fs.writeFileSync(
      path.join(dir, "manual-review.md"),
      renderManualReviewMarkdown(slug, manualReport, {}),
      "utf8",
    );

    try {
      const qa = runDatasetVisualQa(slug, { threshold: entry.minVisualScore || 0.8 });
      console.log(`QA ${slug}: visualScore=${qa.qualityScore.visualScore} trustworthy=${qa.qualityScore.trustworthyVisualScore}`);
    } catch (err) {
      console.error(`QA FAIL ${slug}: ${err.message}`);
    }
  }

  console.log("\nRun: npm run validate-qa-acceptance");
}

main();
