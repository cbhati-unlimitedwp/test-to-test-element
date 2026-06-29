#!/usr/bin/env node
/**
 * Validate a Figma plugin export JSON before convert (audit point 10).
 *
 * Usage:
 *   node scripts/check-export-payload.cjs --payload path/to/export.json
 *   node scripts/check-export-payload.cjs --payload path/to/export.json --strict
 */

const fs = require("fs");
const path = require("path");
const { validateExportReadiness } = require("../src/validators/exportReadiness");

function parseArgs(argv) {
  const args = { payload: "", strict: false };
  for (let i = 2; i < argv.length; i += 1) {
    if ((argv[i] === "--payload" || argv[i] === "-p") && argv[i + 1]) {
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
  const { payload: payloadPath, strict } = parseArgs(process.argv);
  if (!payloadPath || !fs.existsSync(payloadPath)) {
    console.error("Usage: node scripts/check-export-payload.cjs --payload <file.json> [--strict]");
    process.exit(1);
  }

  const result = validateExportReadiness(loadPayload(path.resolve(payloadPath)));
  console.log(JSON.stringify({ checks: result.checks, errors: result.errors, warnings: result.warnings }, null, 2));

  if (!result.ok) {
    console.error("\nFAIL export readiness (errors above).");
    process.exit(1);
  }
  if (strict && result.warnings.length > 0) {
    console.error("\nFAIL strict mode — warnings treated as errors.");
    process.exit(1);
  }
  if (result.warnings.length) {
    console.warn(`\nWARN ${result.warnings.length} warning(s) — review before client acceptance.`);
  } else {
    console.log("\nOK export payload ready for convert.");
  }
  process.exit(0);
}

main();
