const test = require("node:test");
const assert = require("node:assert/strict");
const { PNG } = require("pngjs");
const {
  compareScreenshotBuffers,
  isPlaceholderScreenshotSize,
  MIN_REAL_SCREENSHOT_DIMENSION,
} = require("../../src/qa/screenshotCompare");

function makeSolidPng(width, height, rgb) {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (width * y + x) << 2;
      png.data[idx] = rgb[0];
      png.data[idx + 1] = rgb[1];
      png.data[idx + 2] = rgb[2];
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

test("compareScreenshotBuffers scores identical images at 1.0", () => {
  const buffer = makeSolidPng(128, 128, [120, 80, 200]);
  const result = compareScreenshotBuffers(buffer, buffer);
  assert.equal(result.visualScore, 1);
  assert.equal(result.passedThreshold, true);
  assert.equal(result.trustworthyVisualScore, true);
});

test("compareScreenshotBuffers scores different colors lower", () => {
  const a = makeSolidPng(80, 60, [20, 40, 60]);
  const b = makeSolidPng(120, 90, [220, 180, 40]);
  const result = compareScreenshotBuffers(a, b);
  assert.ok(result.visualScore < 0.5);
  assert.equal(result.passedThreshold, false);
});

test("compareScreenshotBuffers accepts different dimensions", () => {
  const a = makeSolidPng(120, 120, [100, 100, 100]);
  const b = makeSolidPng(200, 100, [102, 98, 101]);
  const result = compareScreenshotBuffers(a, b);
  assert.ok(result.visualScore > 0.9);
});

test("compareScreenshotBuffers marks tiny images as placeholder", () => {
  const tiny = makeSolidPng(1, 1, [255, 0, 0]);
  const result = compareScreenshotBuffers(tiny, tiny);
  assert.equal(result.visualScore, 1);
  assert.equal(result.placeholderScreenshot, true);
  assert.equal(result.trustworthyVisualScore, false);
  assert.equal(result.passedThreshold, false);
  assert.equal(isPlaceholderScreenshotSize({ width: 1, height: 1 }), true);
  assert.equal(isPlaceholderScreenshotSize({ width: MIN_REAL_SCREENSHOT_DIMENSION, height: 200 }), false);
});

test("compareScreenshotBuffers exposes color and structural scores", () => {
  const buffer = makeSolidPng(128, 128, [120, 80, 200]);
  const result = compareScreenshotBuffers(buffer, buffer);
  assert.equal(result.visualScore, 1);
  assert.ok(result.details.colorScore >= 0.99);
  assert.ok(result.details.structuralScore >= 0.99);
});

test("structural score drops when layout bands differ", () => {
  const top = makeSolidPng(80, 80, [20, 20, 20]);
  const bottomHeavy = makeSolidPng(80, 80, [240, 240, 240]);
  for (let y = 40; y < 80; y += 1) {
    for (let x = 0; x < 80; x += 1) {
      const idx = (80 * y + x) << 2;
      bottomHeavy[idx] = 20;
      bottomHeavy[idx + 1] = 20;
      bottomHeavy[idx + 2] = 20;
    }
  }
  const result = compareScreenshotBuffers(top, bottomHeavy);
  assert.ok(result.details.structuralScore < result.details.colorScore + 0.15);
});
