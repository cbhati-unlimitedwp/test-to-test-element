#!/usr/bin/env node
/**
 * Run visual QA on every backend/dataset/<slug>/ that has both screenshots.
 */

const fs = require("fs");
const path = require("path");
const { runDatasetVisualQa, DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { VISUAL_SCORE_THRESHOLD } = require("../src/qa/screenshotCompare");

function parseThreshold(argv) {
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--threshold" || argv[i] === "-t") {
      return Number(argv[i + 1]) || VISUAL_SCORE_THRESHOLD;
    }
  }
  return VISUAL_SCORE_THRESHOLD;
}

function main() {
  if (!fs.existsSync(DATASET_ROOT)) {
    console.log("No dataset/ directory.");
    process.exit(0);
  }

  const threshold = parseThreshold(process.argv);
  const slugs = fs
    .readdirSync(DATASET_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== ".git")
    .map((d) => d.name);

  let ok = true;
  let ran = 0;

  for (const slug of slugs) {
    const dir = path.join(DATASET_ROOT, slug);
    const figma = path.join(dir, "figma-screenshot.png");
    const wp = path.join(dir, "wordpress-screenshot.png");
    if (!fs.existsSync(figma) || !fs.existsSync(wp)) {
      continue;
    }
    try {
      const result = runDatasetVisualQa(slug, { threshold });
      ran += 1;
      const line = `${slug}: ${result.qualityScore.visualScore} ${result.qualityScore.passedThreshold ? "PASS" : "FAIL"}`;
      if (result.qualityScore.passedThreshold) {
        console.log(line);
      } else {
        console.error(line);
        ok = false;
      }
    } catch (err) {
      console.error(`${slug}: ${err.message}`);
      ok = false;
    }
  }

  if (ran === 0) {
    console.log("No dataset slugs with both figma-screenshot.png and wordpress-screenshot.png.");
    process.exit(0);
  }

  process.exit(ok ? 0 : 2);
}

main();
