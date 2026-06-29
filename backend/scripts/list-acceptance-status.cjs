#!/usr/bin/env node
/**
 * Print acceptance status for every manifest slug + dataset folder.
 *
 * Usage: node scripts/list-acceptance-status.cjs
 */

const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { isRealClientEntry } = require("../src/services/acceptanceStatus");

const manifestPath = path.resolve(__dirname, "../../baselines/captured/real/acceptance-manifest.json");

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function pngBytes(slug, name) {
  const p = path.join(DATASET_ROOT, slug, name);
  return fs.existsSync(p) ? fs.statSync(p).size : 0;
}

function main() {
  const manifest = readJson(manifestPath) || { entries: [] };
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
  const diskSlugs = fs.existsSync(DATASET_ROOT)
    ? fs.readdirSync(DATASET_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];

  const allSlugs = [...new Set([...entries.map((e) => e.slug), ...diskSlugs])].filter(Boolean).sort();

  console.log("slug\t\t\t\ttype\t\tfigma\twp\tscore\ttrust\tready");
  console.log("-".repeat(90));

  for (const slug of allSlugs) {
    const entry = entries.find((e) => e.slug === slug);
    let type = "dataset-only";
    if (entry) {
      if (entry.acceptPlaceholderScreenshots || entry.source === "reference-fixture") {
        type = "reference";
      } else if (/^demo-/i.test(String(entry.source || "")) || entry.source === "demo-fixture-exercise") {
        type = "demo";
      } else if (isRealClientEntry(entry)) {
        type = "client";
      } else {
        type = "other";
      }
    }
    const figmaB = pngBytes(slug, "figma-screenshot.png");
    const wpB = pngBytes(slug, "wordpress-screenshot.png");
    const qs = readJson(path.join(DATASET_ROOT, slug, "quality-score.json"));
    const report = readJson(path.join(DATASET_ROOT, slug, "acceptance-report.json"));
    const score = qs?.visualScore != null ? qs.visualScore.toFixed(2) : "—";
    const trust = qs?.trustworthyVisualScore === false ? "no" : qs ? "yes" : "—";
    const ready = report?.readyForClientAcceptance === true ? "YES" : report ? "no" : "—";
    console.log(
      `${slug.padEnd(24)}\t${type.padEnd(12)}\t${figmaB}\t${wpB}\t${score}\t${trust}\t${ready}`
    );
  }

  const clientReady = entries.filter((e) => {
    if (!isRealClientEntry(e)) return false;
    const qs = readJson(path.join(DATASET_ROOT, e.slug, "quality-score.json"));
    return qs?.passedThreshold === true && qs?.trustworthyVisualScore !== false;
  });
  console.log(`\nReal client slugs passing trustworthy QA: ${clientReady.length}`);
}

main();
