#!/usr/bin/env node
/**
 * Validate svg_fallback sections have bytes in payload.assets (audit point 7).
 *
 * Usage:
 *   node scripts/validate-svg-fallback.cjs --slug client-acme-home
 *   node scripts/validate-svg-fallback.cjs --payload export.json [--convert]
 */

const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { validateSvgFallbackReadiness } = require("../src/validators/svgFallbackReadiness");

function parseArgs(argv) {
  const args = { slug: "", payload: "", convert: false };
  for (let i = 2; i < argv.length; i += 1) {
    if ((argv[i] === "--slug" || argv[i] === "-s") && argv[i + 1]) {
      args.slug = argv[i + 1];
      i += 1;
    } else if ((argv[i] === "--payload" || argv[i] === "-p") && argv[i + 1]) {
      args.payload = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--convert") {
      args.convert = true;
    }
  }
  return args;
}

function loadFromSlug(slug) {
  const dir = path.join(DATASET_ROOT, slug);
  const payloadPath = path.join(dir, "figma-payload.json");
  const planPath = path.join(dir, "conversion-plan.json");
  const elPath = path.join(dir, "elementor-output.json");
  if (!fs.existsSync(payloadPath)) {
    throw new Error(`Missing ${payloadPath}`);
  }
  const payload = JSON.parse(fs.readFileSync(payloadPath, "utf8"));
  const plan = fs.existsSync(planPath) ? JSON.parse(fs.readFileSync(planPath, "utf8")) : null;
  const elementorDocument = fs.existsSync(elPath) ? JSON.parse(fs.readFileSync(elPath, "utf8")) : null;
  return { payload, plan, elementorDocument };
}

function main() {
  const { slug, payload: payloadPath, convert } = parseArgs(process.argv);

  let payload;
  let plan;
  let elementorDocument;

  if (slug) {
    ({ payload, plan, elementorDocument } = loadFromSlug(slug));
  } else if (payloadPath) {
    payload = JSON.parse(fs.readFileSync(path.resolve(payloadPath), "utf8"));
    if (payload.requestPayload?.selection) payload = payload.requestPayload;
    if (convert) {
      const result = convertSelectionToElementor(payload);
      plan = result.diagnostics?.conversionPlan;
      elementorDocument = result.elementorDocument;
    }
  } else {
    console.error("Usage: validate-svg-fallback.cjs --slug <slug> | --payload <file> [--convert]");
    process.exit(1);
  }

  if (!plan) {
    const result = convertSelectionToElementor(payload);
    plan = result.diagnostics?.conversionPlan;
    elementorDocument = result.elementorDocument;
  }

  const report = validateSvgFallbackReadiness(plan, payload.assets, elementorDocument);
  console.log(JSON.stringify(report, null, 2));

  if (!report.ok) {
    process.exit(1);
  }
  process.exit(0);
}

main();
