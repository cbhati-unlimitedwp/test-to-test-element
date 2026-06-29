const test = require("node:test");
const assert = require("node:assert/strict");
const { validateSvgFallbackReadiness } = require("../../src/validators/svgFallbackReadiness");

test("validateSvgFallbackReadiness requires SVG bytes for svg_fallback sections", () => {
  const plan = {
    sections: [
      {
        sourceNodeId: "1:2",
        name: "Logo",
        strategy: "svg_fallback",
        fallbackSvgAssetRef: "fallback_svg_1_2",
        fallbackAssetRef: "fallback_png_1_2",
      },
    ],
  };
  const missing = validateSvgFallbackReadiness(plan, {});
  assert.equal(missing.ok, false);

  const ok = validateSvgFallbackReadiness(plan, {
    fallback_svg_1_2: { format: "svg", base64: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString("base64") },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.total, 1);
});
