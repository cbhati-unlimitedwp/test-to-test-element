#!/usr/bin/env node
/**
 * Suggest per-slug minVisualScore thresholds based on observed real-client scores.
 *
 * Reads quality-score.json from each backend/dataset/<slug>/ that matches a real-client
 * acceptance-manifest entry. Recommends a threshold = max(floor, observedScore - margin).
 *
 * Usage:
 *   node scripts/tune-acceptance.cjs               # dry-run, prints suggestions
 *   node scripts/tune-acceptance.cjs --apply       # writes back to manifest
 *   node scripts/tune-acceptance.cjs --margin 0.05 # how much slack to give each slug
 *   node scripts/tune-acceptance.cjs --floor 0.7   # never drop below this
 *
 * Only touches entries with source != "reference-fixture" and without acceptPlaceholderScreenshots.
 */

const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../src/dataset/saveConversionDataset");

const { isRealClientEntry, MANIFEST_PATH } = require("../src/services/acceptanceStatus");
const manifestPath = MANIFEST_PATH;

function parseArgs(argv) {
  const args = { apply: false, margin: 0.05, floor: 0.7 };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--apply") {
      args.apply = true;
    } else if (argv[i] === "--margin" && argv[i + 1]) {
      args.margin = Math.max(0, Math.min(0.5, Number(argv[i + 1]) || 0));
      i += 1;
    } else if (argv[i] === "--floor" && argv[i + 1]) {
      args.floor = Math.max(0, Math.min(1, Number(argv[i + 1]) || 0));
      i += 1;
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

function readQualityScore(slug) {
  const file = path.join(DATASET_ROOT, slug, "quality-score.json");
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function round3(n) {
  return Math.round(Number(n) * 1000) / 1000;
}

function main() {
  const { apply, margin, floor } = parseArgs(process.argv);
  const manifest = readManifest();
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
  const suggestions = [];
  let dirty = false;

  for (const entry of entries) {
    if (!isRealClientEntry(entry)) continue;
    const slug = String(entry.slug || "");
    const qs = readQualityScore(slug);
    if (!qs) {
      suggestions.push({ slug, current: entry.minVisualScore, recommended: null, reason: "no quality-score.json" });
      continue;
    }
    if (qs.trustworthyVisualScore === false || qs.placeholderScreenshot === true) {
      suggestions.push({ slug, current: entry.minVisualScore, recommended: null, reason: "placeholder screenshots" });
      continue;
    }
    const observed = Number(qs.visualScore) || 0;
    const recommended = round3(Math.max(floor, observed - margin));
    suggestions.push({
      slug,
      current: entry.minVisualScore,
      observed: round3(observed),
      recommended,
      reason: `observed ${round3(observed)} - margin ${margin}`,
    });
    if (apply && recommended > 0 && entry.minVisualScore !== recommended) {
      entry.minVisualScore = recommended;
      dirty = true;
    }
  }

  if (suggestions.length === 0) {
    console.log("No real-client entries to tune. Use scripts/run-real-slug.cjs to add one.");
    process.exit(0);
  }

  console.log("Per-slug threshold suggestions:");
  for (const s of suggestions) {
    if (s.recommended == null) {
      console.log(`  ${s.slug}: current=${s.current} (skipped — ${s.reason})`);
    } else {
      console.log(`  ${s.slug}: current=${s.current} observed=${s.observed} -> recommended=${s.recommended}`);
    }
  }

  if (apply && dirty) {
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    console.log(`\nWrote ${manifestPath}`);
  } else if (apply) {
    console.log("\nNo changes needed.");
  } else {
    console.log("\nDry-run only. Re-run with --apply to write changes.");
  }
}

main();
