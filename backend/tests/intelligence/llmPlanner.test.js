const test = require("node:test");
const assert = require("node:assert/strict");

const { parseStrategyResponse } = require("../../src/intelligence/planner/responseSchema");
const {
  mergeLlmStrategyDecision,
  retrievalSupportForStrategy,
  DET_CONFIDENCE_MAX,
  LLM_CONFIDENCE_MIN,
} = require("../../src/intelligence/planner/llmPlanner");

test("parseStrategyResponse accepts valid strategy JSON", () => {
  const parsed = parseStrategyResponse(
    JSON.stringify({
      strategy: "hybrid",
      confidence: 0.9,
      rationale: "vectors with editable copy",
    }),
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.strategy, "hybrid");
});

test("parseStrategyResponse rejects unknown strategy", () => {
  const parsed = parseStrategyResponse(JSON.stringify({ strategy: "magic", confidence: 0.9 }));
  assert.equal(parsed.ok, false);
});

test("mergeLlmStrategyDecision applies override when gates pass", () => {
  const rule = {
    strategy: "manual_review",
    reason: "low confidence",
    preserveEditableChildIds: ["a"],
  };
  const llmResult = {
    skipped: false,
    detConfidence: 0.4,
    provider: "ollama",
    suggestion: { strategy: "hybrid", confidence: 0.92, rationale: "prior hybrid wins" },
  };
  const params = {
    pageSectionRetrievalBoost: {
      weights: { hybrid: 0.85 },
      topMatches: [{ strategy: "hybrid", sparseScore: 0.8, success: "pass" }],
    },
  };
  const merged = mergeLlmStrategyDecision(rule, llmResult, params);
  assert.equal(merged.strategy, "hybrid");
  assert.equal(merged.llmPlanner.applied, true);
});

test("mergeLlmStrategyDecision does not apply when retrieval support is weak", () => {
  const rule = { strategy: "manual_review", reason: "x", preserveEditableChildIds: [] };
  const llmResult = {
    skipped: false,
    detConfidence: 0.4,
    suggestion: { strategy: "hybrid", confidence: 0.95, rationale: "test" },
  };
  const merged = mergeLlmStrategyDecision(rule, llmResult, { pageSectionRetrievalBoost: { weights: {} } });
  assert.equal(merged.strategy, "manual_review");
  assert.equal(merged.llmPlanner.applied, false);
});

test("retrievalSupportForStrategy reads weights and matches", () => {
  const support = retrievalSupportForStrategy("editable_elementor", {
    pageSectionRetrievalBoost: {
      weights: { editable_elementor: 0.75 },
      topMatches: [{ strategy: "hybrid", sparseScore: 0.5 }],
    },
  });
  assert.equal(support, 0.75);
});

test("merge gate constants match architecture doc", () => {
  assert.equal(DET_CONFIDENCE_MAX, 0.6);
  assert.equal(LLM_CONFIDENCE_MIN, 0.85);
});
