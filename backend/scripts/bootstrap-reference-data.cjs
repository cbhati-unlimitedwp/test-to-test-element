#!/usr/bin/env node
/**
 * Bootstrap reference real baselines + dataset rows from representative fixtures.
 * Replace entries later with true client exports via capture-real-baseline.cjs.
 *
 * Usage: node scripts/bootstrap-reference-data.cjs
 */

const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { saveConversionDataset } = require("../src/dataset/saveConversionDataset");
const { enrichPayloadWithFigmaScreenshot } = require("../src/dataset/payloadScreenshot");

const fixturesDir = path.resolve(__dirname, "../tests/fixtures");
const realDir = path.resolve(__dirname, "../../baselines/captured/real");
const manifestPath = path.join(realDir, "acceptance-manifest.json");

/** @type {{ slug: string, file: string, label: string }[]} */
const REFERENCES = [
  { slug: "reference-simple-heading", file: "simple-heading-input.json", label: "simple" },
  { slug: "reference-hero-split", file: "hero-media-text-split-input.json", label: "hero" },
  { slug: "reference-messy-absolute", file: "client-arbitrary-layout-input.json", label: "messy-client" },
  { slug: "reference-stacked-sections", file: "stacked-sections-input.json", label: "complex" },
];

function writePair(slug, payload, result) {
  fs.writeFileSync(path.join(realDir, `${slug}-payload.json`), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  fs.writeFileSync(
    path.join(realDir, `${slug}-elementor-response.json`),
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
}

function removeLegacyFixturePairs() {
  if (!fs.existsSync(realDir)) {
    return;
  }
  for (const name of fs.readdirSync(realDir)) {
    if (name.startsWith("fixture-") && (name.endsWith("-payload.json") || name.endsWith("-elementor-response.json"))) {
      fs.unlinkSync(path.join(realDir, name));
      console.log(`Removed legacy ${name}`);
    }
  }
}

function main() {
  fs.mkdirSync(realDir, { recursive: true });
  removeLegacyFixturePairs();

  const entries = [];

  for (const { slug, file, label } of REFERENCES) {
    const payloadPath = path.join(fixturesDir, file);
    let payload = JSON.parse(fs.readFileSync(payloadPath, "utf8"));
    payload = enrichPayloadWithFigmaScreenshot(payload);
    const result = convertSelectionToElementor(payload);

    writePair(slug, payload, result);

    const dataset = saveConversionDataset({
      datasetSlug: slug,
      payload,
      conversionPlan: result.diagnostics?.conversionPlan,
      elementorDocument: result.elementorDocument,
    });

    entries.push({
      slug,
      label,
      source: "reference-fixture",
      capturedAt: new Date().toISOString(),
      minVisualScore: 0.8,
      requireQaWhenScreenshotsPresent: true,
      datasetDirectory: path.relative(path.resolve(__dirname, "../.."), dataset.directory).replace(/\\/g, "/"),
    });

    console.log(`OK ${slug} (dataset: ${dataset.filesWritten.length} files)`);
  }

  const manifest = {
    version: "1.0",
    description:
      "Acceptance slugs for real baselines and datasets. Replace reference-* rows with client captures using capture-real-baseline.cjs.",
    entries,
  };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  console.log(`\nWrote manifest: ${manifestPath}`);
  console.log("Next:");
  console.log("  npm run prepare-reference-qa");
  console.log("  npm run validate-real-baselines");
  console.log("  npm run validate-qa-acceptance");
  console.log("  npm run train-classifier");
}

main();
