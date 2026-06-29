#!/usr/bin/env node
/**
 * Run all automated acceptance checks (reference + optional real-client gate).
 *
 * Usage:
 *   node scripts/acceptance-preflight.cjs
 *   node scripts/acceptance-preflight.cjs --min-real-clients 1
 */

const { execFileSync } = require("child_process");
const path = require("path");

const backendDir = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const args = { minRealClients: 0 };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--min-real-clients" && argv[i + 1]) {
      args.minRealClients = Math.max(0, Number(argv[i + 1]) || 0);
      i += 1;
    } else if (argv[i] === "--require-real-clients") {
      args.minRealClients = Math.max(1, args.minRealClients || 1);
    }
  }
  return args;
}

function run(label, script, extraArgs = []) {
  console.log(`\n=== ${label} ===`);
  execFileSync(process.execPath, [path.join(backendDir, "scripts", script), ...extraArgs], {
    cwd: backendDir,
    stdio: "inherit",
  });
}

function main() {
  const { minRealClients } = parseArgs(process.argv);
  const qaExtra = minRealClients > 0 ? ["--min-real-clients", String(minRealClients)] : [];

  console.log("\n=== Unit tests ===");
  execFileSync("npm", ["test"], { cwd: backendDir, stdio: "inherit", shell: true });

  run("Real baseline shape", "validate-real-baselines.mjs");
  run("QA acceptance (reference WARN ok)", "validate-qa-acceptance.cjs");

  if (qaExtra.length > 0) {
    run(`QA acceptance (require ${minRealClients} real client)`, "validate-qa-acceptance.cjs", qaExtra);
  }

  run("Responsive fixture smoke", "validate-responsive-export.cjs", [
    "--fixture",
    "multi-breakpoint-three-frame-input.json",
  ]);

  run("Batch validate manifest slugs", "batch-validate-slugs.cjs");
  run("Classifier retrain-if-ready", "retrain-if-ready.cjs");
  run("Playwright package check", "verify-playwright.cjs");

  console.log("\n=== acceptance-preflight complete ===");
}

main();
