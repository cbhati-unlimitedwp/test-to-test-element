const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveViewportWidth,
  MIN_VIEWPORT_WIDTH,
  MAX_VIEWPORT_WIDTH,
  DEFAULT_VIEWPORT_WIDTH,
} = require("../../src/services/wpPageScreenshot");

test("resolveViewportWidth defaults to 1440 when nothing is provided", () => {
  assert.equal(resolveViewportWidth({ env: {} }), DEFAULT_VIEWPORT_WIDTH);
  assert.equal(resolveViewportWidth(undefined), DEFAULT_VIEWPORT_WIDTH);
});

test("resolveViewportWidth follows explicit viewportWidth first", () => {
  assert.equal(
    resolveViewportWidth({
      viewportWidth: 1920,
      figmaScreenshotSize: { width: 1440 },
      env: { FIGMA_WP_SCREENSHOT_WIDTH: "1280" },
    }),
    1920,
  );
});

test("resolveViewportWidth uses Figma frame width when explicit option is missing", () => {
  assert.equal(
    resolveViewportWidth({ figmaScreenshotSize: { width: 375 }, env: {} }),
    375,
  );
  assert.equal(
    resolveViewportWidth({ figmaScreenshotSize: { width: 1920 }, env: {} }),
    1920,
  );
});

test("resolveViewportWidth honors env override when no Figma size present", () => {
  assert.equal(
    resolveViewportWidth({ env: { FIGMA_WP_SCREENSHOT_WIDTH: "1366" } }),
    1366,
  );
});

test("resolveViewportWidth clamps to [320, 2560] for safety", () => {
  assert.equal(resolveViewportWidth({ figmaScreenshotSize: { width: 50 }, env: {} }), MIN_VIEWPORT_WIDTH);
  assert.equal(resolveViewportWidth({ figmaScreenshotSize: { width: 9999 }, env: {} }), MAX_VIEWPORT_WIDTH);
});

test("resolveViewportWidth ignores non-finite candidates and falls through", () => {
  assert.equal(
    resolveViewportWidth({
      viewportWidth: NaN,
      figmaScreenshotSize: { width: "not a number" },
      env: { FIGMA_WP_SCREENSHOT_WIDTH: "" },
    }),
    DEFAULT_VIEWPORT_WIDTH,
  );
});

test("resolveViewportWidth accepts numeric strings (Figma 2x exports often round)", () => {
  assert.equal(
    resolveViewportWidth({ figmaScreenshotSize: { width: "1280" }, env: {} }),
    1280,
  );
});
