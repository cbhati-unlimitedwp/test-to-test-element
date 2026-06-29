#!/usr/bin/env node
/**
 * CI-style gate: visual QA >= threshold for acceptance manifest slugs when both screenshots exist.
 * Also scans backend/dataset/<slug>/ with quality-score.json.
 *
 * Usage:
 *   node scripts/validate-qa-acceptance.cjs
 *   node scripts/validate-qa-acceptance.cjs --threshold 0.8
 */

const fs = require("fs");
const path = require("path");
const { runDatasetVisualQa, DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { VISUAL_SCORE_THRESHOLD } = require("../src/qa/screenshotCompare");
const { isRealClientEntry } = require("../src/services/acceptanceStatus");

const realDir = path.resolve(__dirname, "../../baselines/captured/real");
const manifestPath = path.join(realDir, "acceptance-manifest.json");

function parseArgs(argv) {
  const args = { threshold: VISUAL_SCORE_THRESHOLD, minRealClients: 0, requireRealClients: false };
  for (let i = 2; i < argv.length; i += 1) {
    if ((argv[i] === "--threshold" || argv[i] === "-t") && argv[i + 1]) {
      args.threshold = Number(argv[i + 1]);
      i += 1;
    } else if (argv[i] === "--min-real-clients" && argv[i + 1]) {
      args.minRealClients = Math.max(0, Number(argv[i + 1]) || 0);
      args.requireRealClients = args.minRealClients > 0;
      i += 1;
    } else if (argv[i] === "--require-real-clients") {
      args.requireRealClients = true;
      if (args.minRealClients <= 0) args.minRealClients = 1;
    }
  }
  return args;
}

function readManifest() {
  if (!fs.existsSync(manifestPath)) {
    return { version: "1.0", entries: [] };
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

function datasetHasBothScreenshots(slug) {
  const dir = path.join(DATASET_ROOT, slug);
  return (
    fs.existsSync(path.join(dir, "figma-screenshot.png")) &&
    fs.existsSync(path.join(dir, "wordpress-screenshot.png"))
  );
}

function main() {
  const { threshold, minRealClients, requireRealClients } = parseArgs(process.argv);
  const manifest = readManifest();
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];

  let ok = true;
  let checked = 0;
  let skipped = 0;
  let realClientPassed = 0;

  for (const entry of entries) {
    const slug = String(entry.slug || "").trim();
    if (!slug) {
      continue;
    }
    const minScore = Number(entry.minVisualScore) > 0 ? Number(entry.minVisualScore) : threshold;
    const requireQa = entry.requireQaWhenScreenshotsPresent !== false;

    if (!datasetHasBothScreenshots(slug)) {
      console.log(`SKIP ${slug} (no figma+wordpress screenshots in dataset/)`);
      skipped += 1;
      continue;
    }

    try {
      const result = runDatasetVisualQa(slug, { threshold: minScore });
      checked += 1;
      const qs = result.qualityScore;
      const score = qs.visualScore;
      const placeholder = qs.placeholderScreenshot === true;
      const allowPlaceholder = entry.acceptPlaceholderScreenshots === true;

      if (placeholder && !allowPlaceholder) {
        const figma = qs.details?.figmaSize;
        const wp = qs.details?.wordpressSize;
        console.error(
          `FAIL ${slug} placeholder screenshot (${figma?.width}x${figma?.height} vs ${wp?.width}x${wp?.height}); need real Figma + WordPress captures`
        );
        ok = false;
        continue;
      }

      if (placeholder && allowPlaceholder) {
        console.warn(`WARN ${slug} visualScore=${score} (placeholder screenshots — not design proof)`);
        continue;
      }

      if (qs.passedThreshold) {
        console.log(`OK ${slug} visualScore=${score}`);
        if (isRealClientEntry(entry)) {
          realClientPassed += 1;
        }
      } else {
        console.error(`FAIL ${slug} visualScore=${score} < ${minScore}`);
        ok = false;
      }
    } catch (err) {
      if (requireQa) {
        console.error(`FAIL ${slug}: ${err.message}`);
        ok = false;
      } else {
        console.log(`SKIP ${slug}: ${err.message}`);
        skipped += 1;
      }
    }
  }

  if (entries.length === 0) {
    console.log("No acceptance-manifest entries. Run: npm run bootstrap-reference-data");
    process.exit(0);
  }

  console.log(`\nChecked ${checked}, skipped ${skipped}, threshold ${threshold}`);
  console.log(`Real-client slugs passed: ${realClientPassed}`);
  if (requireRealClients && realClientPassed < minRealClients) {
    console.error(
      `FAIL acceptance gate: need >= ${minRealClients} real-client slug(s) passing (got ${realClientPassed}). Use scripts/run-real-slug.cjs to add one.`
    );
    process.exit(1);
  }
  process.exit(ok ? 0 : 1);
}

main();
