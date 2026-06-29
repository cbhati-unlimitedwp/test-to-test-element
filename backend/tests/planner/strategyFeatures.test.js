const test = require("node:test");
const assert = require("node:assert/strict");
const {
  FEATURE_NAMES,
  extractStrategyFeatureVector,
} = require("../../src/planner/strategyFeatures");

test("FEATURE_NAMES includes Phase 6 enrichment fields", () => {
  assert.ok(FEATURE_NAMES.includes("pageSectionTypeNorm"));
  assert.ok(FEATURE_NAMES.includes("sectionVisualFailed"));
  assert.equal(FEATURE_NAMES.length, 27);
});

test("extractStrategyFeatureVector encodes widget plan and section visual QA", () => {
  const vector = extractStrategyFeatureVector({
    irNode: { confidence: { score: 0.8, band: "high" }, supportedV1: [], pattern: { kind: "generic" } },
    complexity: { score: 0.2 },
    sectionType: "generic",
    pageSectionType: "header",
    pageSectionConfidence: 0.9,
    widgetPlan: {
      primaryWidget: "nav-menu",
      requiresPro: true,
      renderMode: "pro_widget",
    },
    visualQa: { visualScore: 0.42, passedThreshold: false },
    editableChildCount: 1,
  });

  assert.equal(vector.length, FEATURE_NAMES.length);
  const requiresProIdx = FEATURE_NAMES.indexOf("widgetRequiresPro");
  const failedIdx = FEATURE_NAMES.indexOf("sectionVisualFailed");
  assert.equal(vector[requiresProIdx], 1);
  assert.equal(vector[failedIdx], 1);
});
