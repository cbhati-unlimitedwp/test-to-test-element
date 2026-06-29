const test = require("node:test");
const assert = require("node:assert/strict");
const { PNG } = require("pngjs");
const { validateExportReadiness } = require("../../src/validators/exportReadiness");

function solidPngBase64(w, h) {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 100;
    png.data[i + 1] = 120;
    png.data[i + 2] = 140;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png).toString("base64");
}

test("validateExportReadiness fails on fast export profile", () => {
  const r = validateExportReadiness({
    exportProfile: "fast",
    selection: [{ id: "1:1", name: "Frame" }],
  });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /fast/i);
});

test("validateExportReadiness passes full export with large screenshot", () => {
  const r = validateExportReadiness({
    exportProfile: "full",
    capabilities: ["layout-v2"],
    selection: [{ id: "1:1", name: "Frame" }],
    figmaScreenshot: { format: "png", base64: solidPngBase64(128, 128) },
  });
  assert.equal(r.ok, true);
  assert.equal(r.errors.length, 0);
});
