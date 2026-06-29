#!/usr/bin/env node
/**
 * Phase 6: print kit-delta worksheet rows from a synthetic baseline slug.
 * Usage: node scripts/kit-delta-worksheet.mjs [slug]
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const slug = process.argv[2] || "simple-heading";
const fpPath = path.resolve(__dirname, `../../baselines/captured/synthetic/${slug}-fingerprint.json`);

if (!fs.existsSync(fpPath)) {
  console.error(`Missing fingerprint: ${fpPath}`);
  process.exit(1);
}

const fp = JSON.parse(fs.readFileSync(fpPath, "utf8"));
console.log(`# Kit delta worksheet — ${slug}\n`);
console.log("| Field | Stock / neutral kit | Recommended kit |");
console.log("|-------|---------------------|-----------------|");
console.log(`| Baseline slug | ${slug} | ${slug} |`);
console.log(`| Root pattern | ${fp.rootPatternKind || "—"} | |`);
console.log(`| Container count | ${fp.containerCount ?? "—"} | |`);
console.log(`| Widget types | ${JSON.stringify(fp.widgetTypes || {})} | |`);
console.log(`| Confidence bands | ${JSON.stringify(fp.confidenceBandCounts || {})} | |`);
console.log(`| Warnings (convert) | ${fp.warningCount ?? "—"} | |`);
console.log("\nFill visual deltas manually; see baselines/captured/kit-delta-template.md");
