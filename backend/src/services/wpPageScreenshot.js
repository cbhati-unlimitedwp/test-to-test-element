/**
 * Optional Playwright capture of a published WordPress page (full-page PNG).
 * Install: npm install playwright && npx playwright install chromium
 *
 * The viewport width should match the Figma frame width so visual QA is a fair
 * apples-to-apples compare. We support 320..2560 to cover mobile (320/375),
 * tablet (768/834), laptop (1280/1366/1440), desktop (1920), and ultra-wide
 * (2560). Anything outside that range is clamped to a sensible default.
 */

const MIN_VIEWPORT_WIDTH = 320;
const MAX_VIEWPORT_WIDTH = 2560;
const DEFAULT_VIEWPORT_WIDTH = 1440;
const DEFAULT_VIEWPORT_HEIGHT = 900;

/**
 * Pick the viewport width for a WordPress capture so it matches the Figma
 * frame dimensions whenever possible. Explicit options win; env var is the
 * fallback for backwards compatibility; the default is 1440.
 *
 * @param {{
 *   viewportWidth?: number | string | null,
 *   figmaScreenshotSize?: { width?: number | string | null } | null,
 *   env?: { FIGMA_WP_SCREENSHOT_WIDTH?: string },
 * }} [options]
 * @returns {number}
 */
function resolveViewportWidth(options) {
  const env = options?.env || process.env;
  const candidates = [
    options?.viewportWidth,
    options?.figmaScreenshotSize?.width,
    env?.FIGMA_WP_SCREENSHOT_WIDTH,
  ];
  for (const candidate of candidates) {
    const n = Number(candidate);
    if (Number.isFinite(n) && n > 0) {
      if (n < MIN_VIEWPORT_WIDTH) return MIN_VIEWPORT_WIDTH;
      if (n > MAX_VIEWPORT_WIDTH) return MAX_VIEWPORT_WIDTH;
      return Math.round(n);
    }
  }
  return DEFAULT_VIEWPORT_WIDTH;
}

/**
 * Capture a published WordPress page as a full-page PNG and report any HTTP
 * status problems so visual QA never silently compares against a 404/login
 * page (which is what caused trustworthyVisualScore: true but bogus 0.26
 * scores in earlier runs).
 *
 * @param {string} pageUrl
 * @param {{ viewportWidth?: number, figmaScreenshotSize?: { width?: number } }} [options]
 * @returns {Promise<{ buffer: Buffer | null, status: number | null, warning: string | null }>}
 */
async function captureWordPressPageWithStatus(pageUrl, options) {
  if (!pageUrl || typeof pageUrl !== "string") {
    return { buffer: null, status: null, warning: "WordPress page URL was empty — visual QA skipped." };
  }

  let chromium;
  try {
    ({ chromium } = require("playwright"));
  } catch {
    return {
      buffer: null,
      status: null,
      warning:
        "Playwright is not installed on the backend host — install it with `npm install playwright && npx playwright install chromium` to enable visual QA captures.",
    };
  }

  const viewportWidth = resolveViewportWidth(options);

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: viewportWidth, height: DEFAULT_VIEWPORT_HEIGHT },
    });
    const response = await page.goto(pageUrl, { waitUntil: "networkidle", timeout: 60000 });
    const status = response ? response.status() : null;
    if (status && status >= 400) {
      return {
        buffer: null,
        status,
        warning: `WordPress capture failed: HTTP ${status} at ${pageUrl}. The page may be a draft or scheduled — set wordpress.postStatus to "publish" so the QA capture can reach it.`,
      };
    }
    await new Promise((resolve) =>
      setTimeout(resolve, Number(process.env.FIGMA_WP_SCREENSHOT_SETTLE_MS || 1500)),
    );
    const figmaHeight = Number(options?.figmaScreenshotSize?.height || 0);
    if (Number.isFinite(figmaHeight) && figmaHeight > DEFAULT_VIEWPORT_HEIGHT) {
      const targetHeight = Math.min(16000, Math.max(DEFAULT_VIEWPORT_HEIGHT, Math.round(figmaHeight)));
      await page.setViewportSize({ width: viewportWidth, height: targetHeight });
      await page.evaluate(() => window.scrollTo(0, 0));
      await new Promise((resolve) => setTimeout(resolve, 400));
    }

    // Phase F1: when the page uses Elementor Canvas (global header/footer in
    // theme builder), or the caller asks for main-only QA, screenshot just
    // the main Elementor content. Falls back to fullPage on failure.
    const mainOnly =
      options?.mainOnly === true || process.env.FIGMA_WP_SCREENSHOT_MAIN_ONLY === "1";
    if (mainOnly) {
      const buf = await captureMainContentScreenshot(page);
      if (buf) {
        return { buffer: buf, status, warning: null };
      }
    }

    const buffer = await page.screenshot({ type: "png", fullPage: true });
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    return { buffer: buf, status, warning: null };
  } catch (err) {
    return {
      buffer: null,
      status: null,
      warning: `WordPress capture errored: ${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    await browser.close();
  }
}

/**
 * Try to screenshot only the page main content (skip theme header/footer).
 * Falls back to null on any failure so the caller can fullPage instead.
 *
 * Selector priority:
 *   1. main.elementor-page  (Elementor canvas / theme builder)
 *   2. .elementor-section-wrap (Elementor classic)
 *   3. main, [role=main]
 *
 * @param {object} page Playwright Page
 * @returns {Promise<Buffer | null>}
 */
async function captureMainContentScreenshot(page) {
  const selectors = [
    "main.elementor-page",
    "main .elementor-section-wrap",
    "main",
    "[role=main]",
    ".elementor-section-wrap",
  ];
  for (const selector of selectors) {
    try {
      const handle = await page.$(selector);
      if (!handle) continue;
      const box = await handle.boundingBox();
      if (!box || box.height < 100) continue;
      const buffer = await handle.screenshot({ type: "png" });
      return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    } catch {
      // try next selector
    }
  }
  return null;
}

/**
 * Back-compat wrapper that returns just the buffer.
 * @param {string} pageUrl
 * @param {{ viewportWidth?: number, figmaScreenshotSize?: { width?: number } }} [options]
 * @returns {Promise<Buffer | null>}
 */
async function captureWordPressPageAsPngBuffer(pageUrl, options) {
  const result = await captureWordPressPageWithStatus(pageUrl, options);
  return result.buffer;
}

/**
 * @param {string} pageUrl
 * @param {{ viewportWidth?: number, figmaScreenshotSize?: { width?: number } }} [options]
 * @returns {Promise<string | null>} base64 PNG or null
 */
async function captureWordPressPageScreenshotBase64(pageUrl, options) {
  const buf = await captureWordPressPageAsPngBuffer(pageUrl, options);
  return buf ? buf.toString("base64") : null;
}

module.exports = {
  captureWordPressPageWithStatus,
  captureWordPressPageAsPngBuffer,
  captureWordPressPageScreenshotBase64,
  resolveViewportWidth,
  MIN_VIEWPORT_WIDTH,
  MAX_VIEWPORT_WIDTH,
  DEFAULT_VIEWPORT_WIDTH,
  DEFAULT_VIEWPORT_HEIGHT,
};
