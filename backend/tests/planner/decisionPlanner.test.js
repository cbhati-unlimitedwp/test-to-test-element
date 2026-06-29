const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { buildConversionPlan, decideStrategy } = require("../../src/planner/decisionPlanner");
const { scoreNodeComplexity } = require("../../src/planner/complexityScoring");
const { validateConversionPlan, normalizeConversionPlan } = require("../../src/planner/conversionPlanSchema");
const { convertSelectionToElementor } = require("../../src/services/figmaTransformService");
const { reconstructSelection } = require("../../src/pipeline/reconstructSelection");
const { figmaPayloadToIr } = require("../../src/ir/figmaPayloadToIr");

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, relativePath), "utf8"));
}

test("scoreNodeComplexity detects gradients and absolute children", () => {
  const node = {
    figmaType: "FRAME",
    children: [
      {
        id: "c1",
        raw: { layout: { layoutPositioning: "ABSOLUTE" } },
        bounds: { x: 0, y: 0, width: 100, height: 100 },
      },
      {
        id: "c2",
        raw: { layout: { layoutPositioning: "AUTO" } },
        bounds: { x: 50, y: 50, width: 100, height: 100 },
      },
    ],
    raw: {
      paint: {
        fills: [{ type: "GRADIENT_LINEAR", visible: true }],
        effects: [{ type: "DROP_SHADOW", visible: true }],
      },
    },
  };
  const c = scoreNodeComplexity(node);
  assert.equal(c.hasGradient, true);
  assert.equal(c.hasEffects, true);
  assert.equal(c.hasAbsoluteChildren, true);
  assert.equal(c.hasOverlap, true);
  assert.ok(c.score > 0.3);
});

test("buildConversionPlan for simple heading uses editable_elementor", () => {
  const payload = readJson("../fixtures/simple-heading-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  const plan = buildConversionPlan({
    plannerMode: "hybrid",
    selection,
    ir,
    confidence: { bandCounts: { high: 1, medium: 0, low: 0 } },
    responsiveDiagnostics: { mode: "single" },
  });

  assert.equal(plan.version, "1.0");
  assert.equal(plan.mode, "hybrid");
  assert.equal(plan.sections.length, 1);
  assert.equal(plan.sections[0].strategy, "editable_elementor");
  assert.ok(plan.sections[0].confidence >= 0.75);
  assert.equal(plan.pageType, "single_section");
  assert.ok(plan.sections[0].layoutPlan);
  assert.ok(plan.sections[0].responsivePlan);
  const validation = validateConversionPlan(plan);
  assert.equal(validation.errors.length, 0);
});

test("buildConversionPlan for hero split supports editable or hybrid", () => {
  const payload = readJson("../fixtures/hero-media-text-split-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  const plan = buildConversionPlan({
    plannerMode: "hybrid",
    selection,
    ir,
    confidence: {},
    responsiveDiagnostics: { mode: "single" },
  });

  assert.equal(plan.sections.length, 1);
  assert.ok(["editable_elementor", "hybrid"].includes(plan.sections[0].strategy));
  assert.equal(plan.sections[0].sectionType, "media_text_split");
});

test("perfect_match mode prefers fallback on complex paint", () => {
  const irNode = {
    id: "root",
    confidence: { band: "high", score: 0.9, fallback: undefined },
    pattern: { kind: "generic" },
    supportedV1: [],
  };
  const figmaNode = {
    id: "root",
    name: "Complex",
    role: "section",
    children: [],
    raw: {
      paint: {
        fills: [{ type: "GRADIENT_LINEAR", visible: true }],
        effects: [
          { type: "DROP_SHADOW", visible: true },
          { type: "LAYER_BLUR", visible: true },
        ],
      },
    },
  };
  const complexity = scoreNodeComplexity(figmaNode);
  const decision = decideStrategy({
    mode: "perfect_match",
    irNode,
    figmaNode,
    complexity,
    responsiveDiagnostics: {},
  });
  assert.ok(["png_fallback", "svg_fallback", "hybrid"].includes(decision.strategy));
});

test("raster slice fixture plans hybrid or png and convert attaches conversionPlan", () => {
  const payload = readJson("../fixtures/raster-slice-candidate-input.json");
  const result = convertSelectionToElementor(payload);
  const plan = result.diagnostics.conversionPlan;

  assert.ok(plan);
  assert.equal(plan.version, "1.0");
  assert.ok(plan.sections.length >= 1);
  assert.ok(
    plan.summary.pngFallbackCount + plan.summary.hybridCount + plan.summary.manualReviewCount >= 1,
  );
  assert.ok(result.elementorDocument.figmaImport.conversionPlan);
  assert.ok(
    result.diagnostics.warnings.some((w) => String(w).includes("Conversion plan")),
  );
});

test("normalizeConversionPlan fills summary counts", () => {
  const plan = normalizeConversionPlan({
    mode: "editable",
    sections: [
      { sourceNodeId: "a", strategy: "editable_elementor", confidence: 0.9, complexity: {} },
      { sourceNodeId: "b", strategy: "manual_review", confidence: 0.4, complexity: {} },
    ],
  });
  assert.equal(plan.summary.editableCount, 1);
  assert.equal(plan.summary.manualReviewCount, 1);
});
