const test = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveLowConfidenceFallback,
  collectRasterSliceFallbackFromIr,
  nodeHasComplexPaint,
} = require("../../src/ir/rasterSliceFallback");
const { computeSubtreeConfidence } = require("../../src/ir/confidenceScoring");
const { figmaPayloadToIr } = require("../../src/ir/figmaPayloadToIr");
const { reconstructSelection } = require("../../src/pipeline/reconstructSelection");
const { convertSelectionToElementor } = require("../../src/services/figmaTransformService");
const fs = require("fs");
const path = require("path");

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, relativePath), "utf8"));
}

function findElementWithCssClass(elements, className) {
  if (!Array.isArray(elements)) {
    return null;
  }
  for (const el of elements) {
    if (String(el.settings?.css_classes || "") === className) {
      return el;
    }
    const nested = findElementWithCssClass(el.elements, className);
    if (nested) {
      return nested;
    }
  }
  return null;
}

test("resolveLowConfidenceFallback picks raster_slice_candidate for structural risk", () => {
  const node = { id: "n1", children: [{}, {}, {}, {}] };
  const partial = { pattern: { kind: "generic" } };
  assert.equal(
    resolveLowConfidenceFallback("low", ["unsupported_pattern", "absolute_children"], node, partial),
    "raster_slice_candidate",
  );
  assert.equal(resolveLowConfidenceFallback("low", ["empty_text"], node, partial), "needs_manual");
  assert.equal(resolveLowConfidenceFallback("high", ["unsupported_pattern"], node, partial), undefined);
});

test("nodeHasComplexPaint detects gradients and exotic blend", () => {
  assert.equal(
    nodeHasComplexPaint({
      raw: { paint: { fills: [{ type: "GRADIENT_LINEAR", visible: true }] }, effects: [] },
    }),
    true,
  );
  assert.equal(
    nodeHasComplexPaint({
      raw: { appearance: { blendMode: "MULTIPLY" }, paint: { fills: [], effects: [] } },
    }),
    true,
  );
  assert.equal(nodeHasComplexPaint({ raw: { paint: { fills: [], effects: [] } } }), false);
});

test("chaos fixture IR marks absolute children as raster_slice_candidate", () => {
  const payload = readJson("../fixtures/raster-slice-candidate-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  const collected = collectRasterSliceFallbackFromIr(ir);
  assert.ok(collected.rasterSliceCandidateCount >= 1);
  assert.ok(collected.rasterSliceCandidateNodeIds.some((id) => id.startsWith("abs-")));
});

test("convertSelectionToElementor tags raster candidates with css class", () => {
  const payload = readJson("../fixtures/raster-slice-candidate-input.json");
  const result = convertSelectionToElementor(payload);
  assert.ok(Number(result.diagnostics.confidence.rasterSliceCandidateCount || 0) >= 1);
  const tagged = findElementWithCssClass(
    result.elementorDocument.content,
    "figma-raster-slice-candidate",
  );
  assert.ok(tagged, "expected element with figma-raster-slice-candidate css class");
});

test("empty text still gets needs_manual not raster candidate", () => {
  const node = {
    id: "t1",
    type: "text",
    role: "text",
    layout: "none",
    text: "   ",
    semantic: { confidence: 0.5, inferredFrom: ["fixture"] },
    children: [],
  };
  const partial = {
    kind: "text",
    pattern: { kind: "generic" },
    supportedV1: [],
    layout: { mode: "unknown" },
  };
  const c = computeSubtreeConfidence(node, partial);
  assert.equal(c.band, "low");
  assert.equal(c.fallback, "needs_manual");
});
