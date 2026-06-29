#!/usr/bin/env node
/**
 * Validate multi-frame responsive export merge (audit point 8).
 *
 * Usage:
 *   node scripts/validate-responsive-export.cjs --slug client-acme-home
 *   node scripts/validate-responsive-export.cjs --payload export.json
 *   node scripts/validate-responsive-export.cjs --fixture multi-breakpoint-three-frame-input.json
 */

const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { validateResponsiveExportReadiness } = require("../src/validators/responsiveExportReadiness");

const fixturesDir = path.resolve(__dirname, "../tests/fixtures");

function parseArgs(argv) {
  const args = { slug: "", payload: "", fixture: "" };
  for (let i = 2; i < argv.length; i += 1) {
    if ((argv[i] === "--slug" || argv[i] === "-s") && argv[i + 1]) {
      args.slug = argv[i + 1];
      i += 1;
    } else if ((argv[i] === "--payload" || argv[i] === "-p") && argv[i + 1]) {
      args.payload = argv[i + 1];
      i += 1;
    } else if ((argv[i] === "--fixture" || argv[i] === "-f") && argv[i + 1]) {
      args.fixture = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function loadPayloadFromArgs(args) {
  if (args.fixture) {
    let name = args.fixture;
    if (!name.endsWith(".json")) {
      name = name.endsWith("-input") ? `${name}.json` : `${name}-input.json`;
    }
    return JSON.parse(fs.readFileSync(path.join(fixturesDir, name), "utf8"));
  }
  if (args.slug) {
    const p = path.join(DATASET_ROOT, args.slug, "figma-payload.json");
    return JSON.parse(fs.readFileSync(p, "utf8"));
  }
  if (args.payload) {
    const data = JSON.parse(fs.readFileSync(path.resolve(args.payload), "utf8"));
    return Array.isArray(data.selection) ? data : data.requestPayload;
  }
  return null;
}

function main() {
  const args = parseArgs(process.argv);
  const payload = loadPayloadFromArgs(args);
  if (!payload) {
    console.error("Usage: validate-responsive-export.cjs --slug <slug> | --payload <file> | --fixture <name>");
    process.exit(1);
  }

  const result = convertSelectionToElementor(payload);
  const report = validateResponsiveExportReadiness(
    payload,
    result.diagnostics,
    result.diagnostics?.conversionPlan
  );

  console.log(JSON.stringify(report, null, 2));
  console.log("\nChecklist:");
  for (const line of report.checklist || []) {
    console.log(`  - ${line}`);
  }

  if (!report.ok) {
    process.exit(1);
  }
  process.exit(0);
}

main();
