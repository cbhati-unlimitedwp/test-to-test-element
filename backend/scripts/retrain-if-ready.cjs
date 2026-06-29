#!/usr/bin/env node
/**
 * Retrain k-NN classifier when enough real-client datasets have trustworthy visual QA (audit point 9).
 *
 * Usage:
 *   node scripts/retrain-if-ready.cjs
 *   node scripts/retrain-if-ready.cjs --min-real 3 --force
 */

const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { trainAndSaveStrategyClassifier } = require("../src/planner/trainStrategyClassifier");

const { isRealClientEntry, MANIFEST_PATH } = require("../src/services/acceptanceStatus");
const manifestPath = MANIFEST_PATH;

function parseArgs(argv) {
  const args = { minReal: 3, force: false, noFixtures: false };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--min-real" && argv[i + 1]) {
      args.minReal = Math.max(1, Number(argv[i + 1]) || 3);
      i += 1;
    } else if (argv[i] === "--force") {
      args.force = true;
    } else if (argv[i] === "--no-fixtures") {
      args.noFixtures = true;
    }
  }
  return args;
}

function readManifest() {
  if (!fs.existsSync(manifestPath)) return { entries: [] };
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

function countTrustworthyRealClients() {
  const manifest = readManifest();
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
  const slugs = entries.filter(isRealClientEntry).map((e) => String(e.slug));
  let count = 0;
  const ready = [];
  for (const slug of slugs) {
    const qsPath = path.join(DATASET_ROOT, slug, "quality-score.json");
    if (!fs.existsSync(qsPath)) continue;
    try {
      const qs = JSON.parse(fs.readFileSync(qsPath, "utf8"));
      if (qs.trustworthyVisualScore !== false && qs.passedThreshold === true) {
        count += 1;
        ready.push(slug);
      }
    } catch {
      /* skip */
    }
  }
  return { count, ready, slugs };
}

function main() {
  const { minReal, force, noFixtures } = parseArgs(process.argv);
  const { count, ready, slugs } = countTrustworthyRealClients();

  console.log(`Real-client manifest slugs: ${slugs.length}`);
  console.log(`Trustworthy + passing QA: ${count} (${ready.join(", ") || "none"})`);
  console.log(`Required: ${minReal}`);

  if (!force && count < minReal) {
    console.log(`\nSKIP retrain — need ${minReal} real client dataset(s). Use run-real-slug.cjs to add more.`);
    process.exit(0);
  }

  const result = trainAndSaveStrategyClassifier({ includeFixtures: !noFixtures });
  console.log(
    JSON.stringify(
      {
        savedPath: result.savedPath,
        exampleCount: result.exampleCount,
        datasetSlugs: result.datasetSlugs,
        fixtureBootstrap: result.fixtureBootstrap,
      },
      null,
      2
    )
  );
  console.log("\nOK classifier retrained.");
}

main();
