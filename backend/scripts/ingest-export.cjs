#!/usr/bin/env node
/**
 * Validate and stage a Figma plugin export for run-real-slug.
 *
 * Copies payload to backend/exports/ingested-<slug>.json and prints the run-real-slug command.
 *
 * Usage:
 *   node scripts/ingest-export.cjs --slug client-acme --payload path/to/export.json
 */

const fs = require("fs");
const path = require("path");
const { validateExportReadiness } = require("../src/validators/exportReadiness");
const { sanitizeDatasetSlug } = require("../src/dataset/saveConversionDataset");

const exportsDir = path.resolve(__dirname, "../exports");

function parseArgs(argv) {
  const args = { slug: "", payload: "", strict: false };
  for (let i = 2; i < argv.length; i += 1) {
    if ((argv[i] === "--slug" || argv[i] === "-s") && argv[i + 1]) {
      args.slug = argv[i + 1];
      i += 1;
    } else if ((argv[i] === "--payload" || argv[i] === "-p") && argv[i + 1]) {
      args.payload = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--strict") {
      args.strict = true;
    }
  }
  return args;
}

function loadPayload(payloadPath) {
  const data = JSON.parse(fs.readFileSync(payloadPath, "utf8"));
  if (Array.isArray(data.selection)) return data;
  if (data.requestPayload?.selection) return data.requestPayload;
  throw new Error("Not a plugin export JSON.");
}

function main() {
  const { slug: rawSlug, payload: payloadPath, strict } = parseArgs(process.argv);
  const slug = sanitizeDatasetSlug(rawSlug);
  if (!slug || !payloadPath || !fs.existsSync(payloadPath)) {
    console.error("Usage: node scripts/ingest-export.cjs --slug <name> --payload <file.json> [--strict]");
    process.exit(1);
  }

  const payload = loadPayload(path.resolve(payloadPath));
  const readiness = validateExportReadiness(payload);

  fs.mkdirSync(exportsDir, { recursive: true });
  const outPath = path.join(exportsDir, `ingested-${slug}.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");

  console.log(`Staged: ${outPath}`);
  console.log(JSON.stringify({ readiness: { ok: readiness.ok, errors: readiness.errors, warnings: readiness.warnings } }, null, 2));

  if (!readiness.ok || (strict && readiness.warnings.length > 0)) {
    console.error("\nFix export issues before run-real-slug.");
    process.exit(1);
  }

  console.log("\nNext:");
  console.log(`  npm run run-real-slug -- --slug ${slug} --payload ${path.relative(process.cwd(), outPath).replace(/\\/g, "/")} --wp-url <published-page-url>`);
}

main();
