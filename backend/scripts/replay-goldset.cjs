#!/usr/bin/env node
/**
 * Goldset replay runner.
 *
 *   npm run eval:smoke   → smoke tier (fast, runs in CI)
 *   npm run eval:all     → every goldset entry
 *
 * Reads all goldset pointer files under
 *   backend/src/intelligence/goldset/*.json
 * picks the ones matching the requested tier, replays each, and exits non-zero
 * if any of them regress.
 *
 * Deterministic, no network, no models.
 */

const fs = require("fs");
const path = require("path");

const { replayMany } = require("../src/intelligence/feedback/replay");

const GOLDSET_DIR = path.resolve(__dirname, "..", "src", "intelligence", "goldset");

function parseArgs(argv) {
  const args = { tier: "smoke", allowWidgetDelta: 0 };
  for (const a of argv.slice(2)) {
    if (a === "--all") args.tier = "all";
    else if (a.startsWith("--tier=")) args.tier = a.slice("--tier=".length);
    else if (a.startsWith("--allow-widget-delta=")) {
      args.allowWidgetDelta = Number(a.slice("--allow-widget-delta=".length)) || 0;
    }
  }
  return args;
}

function loadGoldset(tier) {
  if (!fs.existsSync(GOLDSET_DIR)) return [];
  const entries = fs
    .readdirSync(GOLDSET_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return { file: f, data: JSON.parse(fs.readFileSync(path.join(GOLDSET_DIR, f), "utf8")) };
      } catch (err) {
        console.error(`[goldset] skipping ${f}: ${err.message}`);
        return null;
      }
    })
    .filter(Boolean);
  if (tier === "all") return entries;
  return entries.filter((e) => String(e.data.tier || "smoke") === tier);
}

function main() {
  const args = parseArgs(process.argv);
  const entries = loadGoldset(args.tier);
  if (entries.length === 0) {
    console.warn(`[goldset] no entries for tier=${args.tier}`);
    process.exit(0);
  }

  const slugs = entries.map((e) => e.data.datasetSlug).filter(Boolean);
  console.log(`[goldset] replaying ${slugs.length} slug(s) (tier=${args.tier}):`);
  for (const s of slugs) console.log(`  - ${s}`);

  const result = replayMany(slugs, { allowWidgetDelta: args.allowWidgetDelta });

  for (const r of result.reports) {
    if (!r.ok) {
      console.error(`✗ ${r.slug}: ${r.reason}`);
      continue;
    }
    const widgetDelta = r.widgetDiff.totalAbsDelta;
    const stratDelta = r.strategyDiff.length;
    const flag = r.deterministic && widgetDelta === 0 && stratDelta === 0 ? "✓" : "•";
    console.log(
      `${flag} ${r.slug}  deterministic=${r.deterministic}  widgetDelta=${widgetDelta}  strategyChanges=${stratDelta}`,
    );
    if (widgetDelta > 0) {
      console.log("    widget diff:", JSON.stringify(r.widgetDiff.perWidget));
    }
    if (stratDelta > 0) {
      console.log("    strategy diff:", JSON.stringify(r.strategyDiff));
    }
  }

  if (!result.pass) {
    console.error(`\n[goldset] FAIL: ${result.regressions.length} regression(s)`);
    process.exit(1);
  }
  console.log(`\n[goldset] PASS: ${result.reports.length} slug(s) deterministic & within limits`);
}

main();
