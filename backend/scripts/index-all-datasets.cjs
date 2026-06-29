#!/usr/bin/env node
/**
 * Index every saved dataset folder into the local memory store (Phase B).
 * No network. Run after exports to populate retrieval memory.
 *
 *   node scripts/index-all-datasets.cjs
 */

const fs = require("fs");
const path = require("path");

const { DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { indexConversionRun } = require("../src/intelligence/memory/indexer");
const { compact, readLatest } = require("../src/intelligence/memory/jsonStore");

function main() {
  if (!fs.existsSync(DATASET_ROOT)) {
    console.error(`No dataset root at ${DATASET_ROOT}`);
    process.exit(1);
  }

  const slugs = fs
    .readdirSync(DATASET_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .filter((name) => fs.existsSync(path.join(DATASET_ROOT, name, "conversion-plan.json")));

  let indexed = 0;
  let failed = 0;
  for (const slug of slugs) {
    const directory = path.join(DATASET_ROOT, slug);
    const result = indexConversionRun({ slug, directory });
    if (result.indexed) {
      indexed += 1;
      console.log(`✓ ${slug} → ${(result.recordIds || []).length} record(s)`);
    } else {
      failed += 1;
      console.log(`• ${slug} skipped: ${result.reason}`);
    }
  }

  const compacted = compact();
  const latest = readLatest();
  console.log(`\nDone. indexed=${indexed} skipped=${failed} store=${compacted.path} unique=${latest.length}`);
}

main();
