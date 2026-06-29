const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { PNG } = require("pngjs");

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
  return PNG.sync.write(png).toString("base64");
}

test("saveConversionDataset writes expected files", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "figma-dataset-"));
  const { saveConversionDataset } = require("../../src/dataset/saveConversionDataset");

  t.after(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  const figmaBase64 = makeSolidPng(128, 128, [10, 20, 30]);
  const wpBase64 = makeSolidPng(128, 128, [12, 22, 28]);

  const result = saveConversionDataset({
    datasetRoot: tempRoot,
    datasetSlug: "Test Page 01",
    payload: {
      selection: [{ id: "1:1", name: "Frame" }],
      figmaScreenshot: { format: "png", base64: figmaBase64 },
      wordpressScreenshot: { format: "png", base64: wpBase64 },
      wordpress: { enabled: true, applicationPassword: "secret" },
    },
    conversionPlan: { version: "1.0", sections: [] },
    elementorDocument: { title: "Test", content: [] },
  });

  assert.equal(result.slug, "test-page-01");
  assert.ok(result.filesWritten.includes("figma-payload.json"));
  assert.ok(result.filesWritten.includes("quality-score.json"));
  assert.ok(result.qualityScore.visualScore > 0.8);

  const savedPayload = JSON.parse(
    fs.readFileSync(path.join(result.directory, "figma-payload.json"), "utf8"),
  );
  assert.equal(savedPayload.wordpress.applicationPassword, "[REDACTED]");
});
