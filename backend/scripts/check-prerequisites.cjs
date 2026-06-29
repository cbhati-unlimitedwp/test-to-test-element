#!/usr/bin/env node
/**
 * Check what is ready for real client acceptance (no secrets required).
 *
 * Usage: node scripts/check-prerequisites.cjs
 */

const fs = require("fs");
const path = require("path");
const { getAcceptanceStatus } = require("../src/services/acceptanceStatus");

const exportsDir = path.resolve(__dirname, "../exports");
const envPath = path.resolve(__dirname, "../.env");

function check(name, ok, detail) {
  return { name, ok, detail };
}

function main() {
  const results = [];

  const pngjsPaths = [
    path.resolve(__dirname, "../node_modules/pngjs"),
    path.resolve(__dirname, "../../node_modules/pngjs"),
  ];
  const depsOk = pngjsPaths.some((p) => fs.existsSync(p));
  results.push(
    check(
      "Backend dependencies",
      depsOk,
      depsOk ? "OK" : "Run: npm install (from repo root: npm run install:all)"
    )
  );

  let playwrightOk = false;
  try {
    require("playwright");
    playwrightOk = true;
  } catch {
    playwrightOk = false;
  }
  results.push(
    check("Playwright package", playwrightOk, playwrightOk ? "OK" : "Run: npm run setup-playwright")
  );

  const latestPayload = path.join(exportsDir, "latest-export-payload.json");
  const hasLatestExport = fs.existsSync(latestPayload);
  results.push(
    check(
      "Figma export JSON",
      hasLatestExport,
      hasLatestExport
        ? latestPayload
        : "Export from Figma plugin OR save JSON → npm run ingest-export -- --slug <slug> --payload <file>"
    )
  );

  const envExists = fs.existsSync(envPath);
  let wpUrl = process.env.WORDPRESS_BASE_URL || "";
  if (envExists && !wpUrl) {
    const text = fs.readFileSync(envPath, "utf8");
    const m = text.match(/WORDPRESS_BASE_URL=(.+)/);
    if (m) wpUrl = m[1].trim();
  }
  results.push(
    check(
      "WordPress base URL (.env)",
      Boolean(wpUrl && wpUrl.startsWith("http")),
      wpUrl || "Optional for --wp-url on CLI; set WORDPRESS_BASE_URL in backend/.env"
    )
  );

  const status = getAcceptanceStatus();
  results.push(
    check(
      "Real client slugs passing QA",
      status.summary.realClientPassing >= 1,
      `${status.summary.realClientPassing} / ${status.summary.minRealClientsRecommended} recommended (see npm run list-acceptance-status)`
    )
  );

  console.log("Prerequisites for real 80% acceptance\n");
  let allCodeReady = true;
  for (const r of results) {
    const icon = r.ok ? "[OK]" : "[--]";
    console.log(`${icon} ${r.name}`);
    console.log(`    ${r.detail}\n`);
    if (r.name === "Real client slugs passing QA") {
      continue;
    }
    if (!r.ok && r.name !== "WordPress base URL (.env)" && r.name !== "Figma export JSON") {
      allCodeReady = false;
    }
  }

  console.log("---");
  if (status.summary.realClientPassing >= status.summary.minRealClientsRecommended) {
    console.log("Goal met: operational acceptance complete for", status.summary.minRealClientsRecommended, "clients.");
    process.exit(0);
  }

  if (!hasLatestExport) {
    console.log("YOUR ACTION: Provide (1) Figma export JSON + (2) published WordPress page URL.");
    console.log("See docs/WHAT_YOU_NEED_TO_PROVIDE.md");
  } else {
    console.log("Export file found. Next: npm run run-real-slug -- --slug <name> --payload ... --wp-url <url>");
  }

  process.exit(allCodeReady ? 0 : 1);
}

main();
