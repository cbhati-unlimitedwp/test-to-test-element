const test = require("node:test");
const assert = require("node:assert/strict");
const { PNG } = require("pngjs");
const { structuralReferencePngBase64, STRUCTURAL_REFERENCE_WIDTH } = require("../../src/dataset/structuralReferencePng");
const { isPlaceholderScreenshotSize } = require("../../src/qa/screenshotCompare");

test("structuralReferencePngBase64 is 128x128 and not a placeholder", () => {
  const buf = Buffer.from(structuralReferencePngBase64(), "base64");
  const png = PNG.sync.read(buf);
  assert.equal(png.width, STRUCTURAL_REFERENCE_WIDTH);
  assert.equal(png.height, STRUCTURAL_REFERENCE_WIDTH);
  assert.equal(isPlaceholderScreenshotSize({ width: png.width, height: png.height }), false);
});
