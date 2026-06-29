#!/usr/bin/env node
/**
 * Verify Playwright is installed and can capture a URL (audit point 4).
 *
 * Usage:
 *   node scripts/verify-playwright.cjs
 *   node scripts/verify-playwright.cjs --url https://example.com
 */

const { captureWordPressPageAsPngBuffer } = require("../src/services/wpPageScreenshot");
const { isPlaceholderScreenshotSize } = require("../src/qa/screenshotCompare");
const { PNG } = require("pngjs");

function parseArgs(argv) {
  const args = { url: process.env.WORDPRESS_BASE_URL || process.env.FIGMA_WP_VERIFY_URL || "" };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--url" && argv[i + 1]) {
      args.url = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function main() {
  let chromium;
  try {
    ({ chromium } = require("playwright"));
    console.log("OK playwright package loaded");
  } catch {
    console.error("FAIL playwright not installed. Run: npm run setup-playwright");
    process.exit(1);
  }

  try {
    const browser = await chromium.launch({ headless: true });
    await browser.close();
    console.log("OK chromium launches");
  } catch (err) {
    console.error(`FAIL chromium launch: ${err.message}`);
    console.error("Run: npm run setup-playwright");
    process.exit(1);
  }

  const { url } = parseArgs(process.argv);
  if (!url) {
    console.log("\nSkip URL capture — pass --url or set WORDPRESS_BASE_URL / FIGMA_WP_VERIFY_URL");
    process.exit(0);
  }

  console.log(`\nCapturing: ${url}`);
  const buf = await captureWordPressPageAsPngBuffer(url);
  if (!buf || buf.length < 500) {
    console.error("FAIL capture returned empty or tiny buffer");
    process.exit(1);
  }

  const png = PNG.sync.read(buf);
  const size = { width: png.width, height: png.height };
  console.log(`OK screenshot ${buf.length} bytes, ${size.width}x${size.height}`);

  if (isPlaceholderScreenshotSize(size)) {
    console.error("FAIL screenshot dimensions too small for visual QA");
    process.exit(1);
  }

  console.log("\nPlaywright WordPress capture is ready for run-real-slug --wp-url");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
