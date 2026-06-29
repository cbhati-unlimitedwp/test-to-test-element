const test = require("node:test");
const assert = require("node:assert/strict");
const { computeSubtreeConfidence, confidenceBandFromScore } = require("../../src/ir/confidenceScoring");
const {
  collectConfidenceDiagnostics,
  buildConfidenceWarnings,
} = require("../../src/ir/confidenceDiagnostics");
const { figmaPayloadToIr } = require("../../src/ir/figmaPayloadToIr");
const { reconstructSelection } = require("../../src/pipeline/reconstructSelection");
const { convertSelectionToElementor } = require("../../src/services/figmaTransformService");
const fs = require("fs");
const path = require("path");

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, relativePath), "utf8"));
}

test("confidenceBandFromScore maps thresholds", () => {
  assert.equal(confidenceBandFromScore(0.9), "high");
  assert.equal(confidenceBandFromScore(0.75), "high");
  assert.equal(confidenceBandFromScore(0.6), "medium");
  assert.equal(confidenceBandFromScore(0.4), "low");
});

test("empty text node scores low with needs_manual fallback", () => {
  const node = {
    id: "t1",
    type: "text",
    role: "text",
    layout: "none",
    text: "   ",
    semantic: { role: "text", confidence: 0.5, inferredFrom: ["fixture"] },
    children: [],
  };
  const partial = {
    kind: "text",
    pattern: { kind: "generic" },
    supportedV1: [],
    layout: { mode: "unknown" },
    textPreview: undefined,
  };
  const c = computeSubtreeConfidence(node, partial);
  assert.equal(c.band, "low");
  assert.equal(c.fallback, "needs_manual");
  assert.ok(c.flags.includes("empty_text"));
});

test("supported pattern + auto-layout scores high on fixture IR", () => {
  const payload = readJson("../fixtures/simple-heading-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  assert.equal(ir.roots[0].confidence.band, "high");
  assert.ok(ir.roots[0].confidence.score >= 0.75);
});

test("convertSelectionToElementor attaches figmaImport confidence meta", () => {
  const payload = readJson("../fixtures/simple-heading-input.json");
  const result = convertSelectionToElementor(payload);
  assert.ok(result.elementorDocument.figmaImport);
  assert.ok(result.elementorDocument.figmaImport.confidence.bandCounts);
  assert.ok(Number(result.elementorDocument.figmaImport.confidence.bandCounts.high || 0) >= 1);
  assert.ok(result.diagnostics.confidence);
});

test("compact diagnostics include confidence summary", () => {
  const payload = readJson("../fixtures/simple-heading-input.json");
  const result = convertSelectionToElementor({ ...payload, diagnosticsMode: "compact" });
  assert.ok(result.diagnostics.confidence.bandCounts);
  assert.ok(result.diagnostics.ir.confidenceBandCounts);
  assert.ok(!Object.prototype.hasOwnProperty.call(result.diagnostics.confidence, "lowConfidenceNodes"));
});

test("buildConfidenceWarnings mentions low-confidence roots", () => {
  const warnings = buildConfidenceWarnings({
    lowConfidenceRootCount: 2,
    needsManualCount: 3,
    bandCounts: { high: 0, medium: 1, low: 3 },
    lowConfidenceRoots: [{ id: "a", score: 0.3, flags: [] }],
    lowConfidenceNodes: [],
  });
  assert.ok(warnings.some((w) => w.includes("top-level section")));
  assert.ok(warnings.some((w) => w.includes("needs_manual")));
});

test("buildConfidenceWarnings mentions raster_slice_candidate roots", () => {
  const warnings = buildConfidenceWarnings({
    lowConfidenceRootCount: 1,
    needsManualCount: 1,
    rasterSliceCandidateRootCount: 1,
    bandCounts: { high: 0, medium: 0, low: 1 },
    lowConfidenceRoots: [{ id: "a", score: 0.3, flags: [] }],
    lowConfidenceNodes: [],
  });
  assert.ok(warnings.some((w) => w.includes("raster_slice_candidate")));
});
