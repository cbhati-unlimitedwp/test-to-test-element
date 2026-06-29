const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const {
  trainStrategyClassifier,
  predictStrategy,
  saveStrategyClassifierModel,
  loadStrategyClassifierModel,
  mergeClassifierWithRules,
} = require("../../src/planner/strategyClassifier");
const { extractStrategyFeatureVector } = require("../../src/planner/strategyFeatures");
const { decideStrategyRules, decideStrategy } = require("../../src/planner/decisionPlanner");
const { trainAndSaveStrategyClassifier } = require("../../src/planner/trainStrategyClassifier");

function example(strategy, overrides = {}) {
  const base = extractStrategyFeatureVector({
    irNode: {
      confidence: { score: 0.9, band: "high" },
      supportedV1: ["hero_split"],
      pattern: { kind: "hero_split" },
    },
    complexity: {
      score: 0.1,
      hasVectors: false,
      hasGradient: false,
      hasEffects: false,
      hasOverlap: false,
      hasMask: false,
      hasAbsoluteChildren: false,
    },
    responsiveDiagnostics: { mode: "single" },
    sectionType: "hero_split",
    editableChildCount: 2,
  });
  return { features: base, strategy, ...overrides };
}

test("trainStrategyClassifier and predictStrategy agree on identical training row", () => {
  const rows = [
    example("editable_elementor"),
    example("editable_elementor"),
    example("hybrid", {
      features: extractStrategyFeatureVector({
        irNode: { confidence: { score: 0.65, band: "medium" } },
        complexity: { score: 0.5, hasVectors: true, hasGradient: true },
        sectionType: "generic",
        editableChildCount: 2,
      }),
    }),
    example("hybrid", {
      features: extractStrategyFeatureVector({
        irNode: { confidence: { score: 0.62, band: "medium" } },
        complexity: { score: 0.52, hasVectors: true, hasGradient: true },
        sectionType: "generic",
        editableChildCount: 1,
      }),
    }),
    example("png_fallback", {
      features: extractStrategyFeatureVector({
        irNode: { confidence: { score: 0.55, band: "medium" } },
        complexity: { score: 0.8, hasGradient: true, hasEffects: true, hasBlur: true },
        sectionType: "generic",
        editableChildCount: 0,
      }),
    }),
  ];

  const model = trainStrategyClassifier(rows, { k: 3 });
  const prediction = predictStrategy(model, rows[0].features);
  assert.ok(prediction);
  assert.equal(prediction.strategy, "editable_elementor");
  assert.ok(prediction.confidence >= 0.5);
});

test("mergeClassifierWithRules overrides manual_review when classifier is confident", () => {
  const merged = mergeClassifierWithRules(
    {
      strategy: "manual_review",
      reason: "Low confidence.",
      preserveEditableChildIds: ["1:2"],
    },
    { strategy: "hybrid", confidence: 0.78, k: 3 },
  );
  assert.equal(merged.strategy, "hybrid");
});

test("trainAndSaveStrategyClassifier writes model file from fixtures", () => {
  const tempModel = path.join(os.tmpdir(), `classifier-model-${Date.now()}.json`);
  const result = trainAndSaveStrategyClassifier({
    includeFixtures: true,
    modelPath: tempModel,
  });
  assert.ok(result.exampleCount >= 5);
  assert.ok(fs.existsSync(tempModel));
  const loaded = loadStrategyClassifierModel(tempModel);
  assert.ok(loaded);
  assert.equal(loaded.exampleCount, result.exampleCount);
  fs.unlinkSync(tempModel);
});

test("decideStrategy uses classifier when useClassifier is true", () => {
  const tempModel = path.join(os.tmpdir(), `classifier-model-${Date.now()}.json`);
  trainAndSaveStrategyClassifier({ includeFixtures: true, modelPath: tempModel });
  const model = loadStrategyClassifierModel(tempModel);

  const irNode = {
    id: "1:1",
    confidence: { score: 0.9, band: "high" },
    supportedV1: ["hero_split"],
    pattern: { kind: "hero_split" },
  };
  const figmaNode = {
    id: "1:1",
    role: "section",
    children: [{ id: "1:2", role: "heading", type: "heading" }],
  };
  const complexity = {
    score: 0.1,
    hasVectors: false,
    hasGradient: false,
    hasEffects: false,
    hasOverlap: false,
    hasMask: false,
    hasAbsoluteChildren: false,
  };

  const rulesOnly = decideStrategyRules({
    mode: "hybrid",
    irNode,
    figmaNode,
    complexity,
    responsiveDiagnostics: { mode: "single" },
  });
  const withClassifier = decideStrategy({
    mode: "hybrid",
    irNode,
    figmaNode,
    complexity,
    responsiveDiagnostics: { mode: "single" },
    useClassifier: true,
    classifierModel: model,
  });

  assert.ok(rulesOnly.strategy);
  assert.ok(withClassifier.strategy);
  fs.unlinkSync(tempModel);
});
