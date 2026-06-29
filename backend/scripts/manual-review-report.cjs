#!/usr/bin/env node
/**
 * Build a per-slug manual-review checklist from backend/dataset/<slug>/conversion-plan.json.
 *
 * Usage:
 *   node scripts/manual-review-report.cjs --slug client-acme-home
 *   node scripts/manual-review-report.cjs --all
 *
 * Writes:
 *   backend/dataset/<slug>/manual-review.md
 *   backend/dataset/<slug>/manual-review.json (machine-readable copy)
 */

const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { buildManualReviewReport, renderManualReviewMarkdown } = require("../src/reports/manualReviewReport");

function parseArgs(argv) {
  const args = { slug: "", all: false };
  for (let i = 2; i < argv.length; i += 1) {
    if ((argv[i] === "--slug" || argv[i] === "-s") && argv[i + 1]) {
      args.slug = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--all") {
      args.all = true;
    }
  }
  return args;
}

function reportForSlug(slug) {
  const dir = path.join(DATASET_ROOT, slug);
  const planPath = path.join(dir, "conversion-plan.json");
  if (!fs.existsSync(planPath)) {
    return { slug, skipped: true, reason: "no conversion-plan.json" };
  }
  const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));

  let qualityScore = null;
  const qsPath = path.join(dir, "quality-score.json");
  if (fs.existsSync(qsPath)) {
    try {
      qualityScore = JSON.parse(fs.readFileSync(qsPath, "utf8"));
    } catch {
      qualityScore = null;
    }
  }

  const report = buildManualReviewReport(plan);
  const md = renderManualReviewMarkdown(slug, report, { qualityScore });

  fs.writeFileSync(path.join(dir, "manual-review.md"), md, "utf8");
  fs.writeFileSync(
    path.join(dir, "manual-review.json"),
    `${JSON.stringify({ slug, ...report }, null, 2)}\n`,
    "utf8"
  );
  return { slug, total: report.total, summary: report.summary };
}

function main() {
  const { slug, all } = parseArgs(process.argv);
  if (!slug && !all) {
    console.error("Usage: node scripts/manual-review-report.cjs --slug <slug>|--all");
    process.exit(1);
  }

  const slugs = all
    ? fs
        .readdirSync(DATASET_ROOT, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    : [slug];

  let anyFailed = false;
  for (const s of slugs) {
    try {
      const r = reportForSlug(s);
      if (r.skipped) {
        console.log(`SKIP ${s}: ${r.reason}`);
      } else {
        console.log(`OK   ${s} items=${r.total} ${JSON.stringify(r.summary)}`);
      }
    } catch (err) {
      console.error(`FAIL ${s}: ${err instanceof Error ? err.message : String(err)}`);
      anyFailed = true;
    }
  }
  process.exit(anyFailed ? 1 : 0);
}

main();
