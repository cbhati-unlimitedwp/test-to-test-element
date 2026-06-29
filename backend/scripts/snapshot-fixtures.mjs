#!/usr/bin/env node
/**
 * Regenerate synthetic baseline snapshots from backend/tests/fixtures (Phase 0 helper).
 * Usage: node scripts/snapshot-fixtures.mjs
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { buildSyntheticBaselineFingerprint } = require("../src/utils/baselineFingerprint");

const fixturesDir = path.resolve(__dirname, "../tests/fixtures");
const outDir = path.resolve(__dirname, "../../baselines/captured/synthetic");

function listFixtureFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith("-input.json"))
    .sort();
}

function slugFromFixture(name) {
  return name.replace(/-input\.json$/i, "");
}

function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const files = listFixtureFiles(fixturesDir);
  const index = [];

  for (const file of files) {
    const slug = slugFromFixture(file);
    const payload = JSON.parse(fs.readFileSync(path.join(fixturesDir, file), "utf8"));
    const result = convertSelectionToElementor(payload);
    const fingerprint = buildSyntheticBaselineFingerprint(result);
    const outName = `${slug}-elementor-response.json`;
    const outPath = path.join(outDir, outName);
    fs.writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
    fs.writeFileSync(
      path.join(outDir, `${slug}-fingerprint.json`),
      `${JSON.stringify(fingerprint, null, 2)}\n`,
      "utf8",
    );
    index.push({
      slug,
      fixture: file,
      output: `synthetic/${outName}`,
      fingerprint: `synthetic/${slug}-fingerprint.json`,
      pattern: fingerprint.rootPatternKind,
      responsiveMode: fingerprint.responsiveMode,
    });
  }

  fs.writeFileSync(path.join(outDir, "index.json"), `${JSON.stringify({ generatedAt: new Date().toISOString(), entries: index }, null, 2)}\n`);
  console.log(`Wrote ${files.length} snapshots to ${outDir}`);
}

main();
