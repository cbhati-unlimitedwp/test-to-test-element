#!/usr/bin/env node
/**
 * Run export/svg/responsive validators for every manifest slug (or --slug one).
 *
 * Usage:
 *   node scripts/batch-validate-slugs.cjs
 *   node scripts/batch-validate-slugs.cjs --slug client-acme-home
 */

const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../src/dataset/saveConversionDataset");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { validateSvgFallbackReadiness } = require("../src/validators/svgFallbackReadiness");
const { validateResponsiveExportReadiness } = require("../src/validators/responsiveExportReadiness");
const { validateExportReadiness } = require("../src/validators/exportReadiness");
const { MANIFEST_PATH } = require("../src/services/acceptanceStatus");

function parseArgs(argv) {
  const args = { slug: "" };
  for (let i = 2; i < argv.length; i += 1) {
    if ((argv[i] === "--slug" || argv[i] === "-s") && argv[i + 1]) {
      args.slug = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function loadSlugPayload(slug) {
  const p = path.join(DATASET_ROOT, slug, "figma-payload.json");
  if (!fs.existsSync(p)) {
    throw new Error(`Missing ${p}`);
  }
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function validateSlug(slug) {
  const payload = loadSlugPayload(slug);
  const exportCheck = validateExportReadiness(payload);
  const result = convertSelectionToElementor(payload);
  const svgCheck = validateSvgFallbackReadiness(
    result.diagnostics?.conversionPlan,
    payload.assets,
    result.elementorDocument
  );
  const responsiveCheck = validateResponsiveExportReadiness(
    payload,
    result.diagnostics,
    result.diagnostics?.conversionPlan
  );

  const ok = exportCheck.ok && svgCheck.ok && responsiveCheck.ok;
  return { slug, ok, exportCheck, svgCheck, responsiveCheck };
}

function main() {
  const { slug } = parseArgs(process.argv);
  const slugs = slug
    ? [slug]
    : (() => {
        if (!fs.existsSync(MANIFEST_PATH)) return [];
        const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
        return (manifest.entries || []).map((e) => e.slug).filter(Boolean);
      })();

  if (slugs.length === 0) {
    console.error("No slugs. Use --slug or bootstrap-reference-data.");
    process.exit(1);
  }

  let allOk = true;
  for (const s of slugs) {
    try {
      const r = validateSlug(s);
      const icon = r.ok ? "OK" : "FAIL";
      console.log(
        `${icon} ${s} export=${r.exportCheck.ok} svg=${r.svgCheck.ok} responsive=${r.responsiveCheck.ok} svg_sections=${r.svgCheck.total || 0}`
      );
      if (!r.ok) allOk = false;
    } catch (err) {
      console.error(`FAIL ${s}: ${err.message}`);
      allOk = false;
    }
  }
  process.exit(allOk ? 0 : 1);
}

main();
