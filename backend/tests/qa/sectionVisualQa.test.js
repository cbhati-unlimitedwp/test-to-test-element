const test = require("node:test");
const assert = require("node:assert/strict");
const { PNG } = require("pngjs");
const {
  cropPngVerticalBand,
  buildSectionBands,
  compareSectionsVisualQa,
} = require("../../src/qa/sectionVisualQa");

function solidPng(width, height, rgb, bandRgb) {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    const useBand = bandRgb && y >= height / 2;
    const c = useBand ? bandRgb : rgb;
    for (let x = 0; x < width; x += 1) {
      const idx = (width * y + x) << 2;
      png.data[idx] = c[0];
      png.data[idx + 1] = c[1];
      png.data[idx + 2] = c[2];
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

test("cropPngVerticalBand extracts lower half", () => {
  const png = PNG.sync.read(solidPng(100, 200, [10, 10, 10], [200, 50, 50]));
  const band = cropPngVerticalBand(png, 0.5, 1);
  assert.equal(band.height, 100);
  assert.equal(band.width, 100);
  const idx = (band.width * 10 + 10) << 2;
  assert.equal(band.data[idx], 200);
});

test("buildSectionBands uses Figma Y bounds", () => {
  const selection = [
    {
      id: "page",
      bounds: { x: 0, y: 0, width: 1200, height: 1000 },
      children: [
        { id: "a", bounds: { x: 0, y: 0, width: 1200, height: 400 } },
        { id: "b", bounds: { x: 0, y: 400, width: 1200, height: 600 } },
      ],
    },
  ];
  const planSections = [
    { sourceNodeId: "a", name: "Top", pageSectionType: "hero" },
    { sourceNodeId: "b", name: "Bottom", pageSectionType: "footer" },
  ];
  const bands = buildSectionBands(planSections, selection);
  assert.equal(bands.length, 2);
  assert.ok(bands[0].yEndRatio <= 0.45);
  assert.ok(bands[1].yStartRatio >= 0.35);
});

test("compareSectionsVisualQa scores per-section bands", () => {
  const figma = solidPng(120, 400, [30, 30, 30], [30, 120, 30]);
  const wp = solidPng(120, 400, [30, 30, 30], [30, 125, 30]);
  const plan = {
    sections: [{ sourceNodeId: "page", name: "Page", pageSectionType: "generic" }],
  };
  const selection = [{ id: "page", bounds: { x: 0, y: 0, width: 120, height: 400 } }];
  const result = compareSectionsVisualQa(figma, wp, plan, selection, { threshold: 0.8 });
  assert.equal(result.sectionCount, 1);
  assert.ok(result.sectionScores[0].visualScore > 0.85);
});
