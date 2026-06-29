#!/usr/bin/env node
/**
 * Run visual QA on backend/dataset/<slug>/ when both screenshots exist.
 *
 * Usage:
 *   node scripts/qa-dataset.cjs --slug minimally-invasive
 */

const { runDatasetVisualQa } = require("../src/dataset/saveConversionDataset");

function parseArgs(argv) {
  const args = { slug: "", threshold: undefined };
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--slug" || token === "-s") {
      args.slug = argv[i + 1] || "";
      i += 1;
      continue;
    }
    if (token === "--threshold" || token === "-t") {
      args.threshold = Number(argv[i + 1]);
      i += 1;
    }
  }
  return args;
}

const { slug, threshold } = parseArgs(process.argv);
if (!slug) {
  console.error("Usage: node scripts/qa-dataset.cjs --slug <dataset-slug> [--threshold 0.8]");
  process.exit(1);
}

try {
  const result = runDatasetVisualQa(slug, { threshold });
  console.log(JSON.stringify(result.qualityScore, null, 2));
  process.exit(result.qualityScore.passedThreshold ? 0 : 2);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
