/**
 * Phase D — LLM planner consultant (optional, off by default).
 *
 * Consulted only for strategy when deterministic confidence is low.
 * Never writes Elementor JSON or geometry.
 */

const fs = require("fs");
const path = require("path");
const { completeJson, isLlmConfigured } = require("./llmClient");
const { parseStrategyResponse } = require("./responseSchema");
const { checkBudget } = require("./llmBudget");

const PROMPT_PATH = path.join(__dirname, "prompts", "selectStrategy.md");

const DET_CONFIDENCE_MAX = 0.6;
const LLM_CONFIDENCE_MIN = 0.85;
const RETRIEVAL_SUPPORT_MIN = 0.7;

/** Per-export call counter (in-process). */
let exportCallCount = 0;

function resetExportLlmBudget() {
  exportCallCount = 0;
}

function isLlmPlannerEnabled() {
  if (process.env.INTELLIGENCE_DISABLE === "true") return false;
  if (process.env.INTELLIGENCE_LLM !== "true") return false;
  return isLlmConfigured();
}

function loadPromptTemplate() {
  return fs.readFileSync(PROMPT_PATH, "utf8");
}

/**
 * Redacted structured context — no raw payload, no base64.
 *
 * @param {object} params
 */
function buildStrategyPrompt(params) {
  const template = loadPromptTemplate();
  const rb = params.pageSectionRetrievalBoost || {};
  const matches = Array.isArray(rb.topMatches)
    ? rb.topMatches
    : Array.isArray(params.retrievalMatches)
      ? params.retrievalMatches
      : [];

  const context = {
    pageSectionType: params.pageSectionType || "generic",
    pageSectionConfidence: params.pageSectionConfidence,
    irConfidence: params.irNode?.confidence || null,
    irPattern: params.irNode?.pattern?.kind || "generic",
    complexity: params.complexity || {},
    plannerMode: params.mode || "hybrid",
    ruleStrategy: params.ruleDecision?.strategy,
    ruleReason: params.ruleDecision?.reason,
    editableChildCount: params.ruleDecision?.preserveEditableChildIds?.length || 0,
    retrieval: {
      tied: rb.tied,
      applied: rb.applied,
      weights: rb.weights || null,
      topMatches: matches.slice(0, 3).map((m) => ({
        datasetSlug: m.datasetSlug,
        sectionType: m.sectionType,
        strategy: m.strategy,
        visualScore: m.visualScore,
        success: m.success,
        sparseScore: m.sparseScore,
      })),
    },
    visualQa: params.visualQa
      ? {
          visualScore: params.visualQa.visualScore,
          passedThreshold: params.visualQa.passedThreshold,
        }
      : null,
  };

  return `${template}\n${JSON.stringify(context, null, 2)}`;
}

/**
 * @param {string} strategy
 * @param {object} params
 * @returns {number}
 */
function retrievalSupportForStrategy(strategy, params) {
  const rb = params.pageSectionRetrievalBoost || {};
  const w = rb.weights && typeof rb.weights === "object" ? Number(rb.weights[strategy] || 0) : 0;
  if (w >= RETRIEVAL_SUPPORT_MIN) {
    return w;
  }
  const matches = Array.isArray(rb.topMatches) ? rb.topMatches : [];
  let best = 0;
  for (const m of matches) {
    if (m.strategy === strategy) {
      best = Math.max(best, Number(m.sparseScore || 0));
    }
    if (m.sectionType === strategy) {
      best = Math.max(best, Number(m.sparseScore || 0) * 0.9);
    }
  }
  return best;
}

/**
 * @param {object} ruleDecision
 * @param {object} params
 * @returns {number}
 */
function deterministicConfidence(params, ruleDecision) {
  const ir = Number(params.irNode?.confidence?.score);
  if (Number.isFinite(ir)) return ir;
  const page = Number(params.pageSectionConfidence);
  if (Number.isFinite(page)) return page;
  if (ruleDecision?.strategy === "editable_elementor") return 0.75;
  if (ruleDecision?.strategy === "manual_review") return 0.35;
  return 0.55;
}

/**
 * @param {object} params  decideStrategy params + ruleDecision
 * @returns {Promise<object|null>}
 */
async function consultStrategyLlm(params) {
  if (!isLlmPlannerEnabled()) {
    return null;
  }

  const detConfidence = deterministicConfidence(params, params.ruleDecision);
  if (detConfidence >= DET_CONFIDENCE_MAX) {
    return null;
  }

  const budget = checkBudget({ exportCallCount });
  if (!budget.allowed) {
    return { skipped: true, reason: budget.reason, detConfidence };
  }

  exportCallCount += 1;
  const prompt = buildStrategyPrompt(params);
  const completion = await completeJson(prompt, { promptName: "selectStrategy" });
  if (!completion.ok) {
    return { skipped: true, reason: completion.error, detConfidence };
  }

  const parsed = parseStrategyResponse(completion.text);
  if (!parsed.ok) {
    return { skipped: true, reason: `invalid-llm-json: ${parsed.errors.join("; ")}`, detConfidence };
  }

  return {
    skipped: false,
    detConfidence,
    provider: completion.provider,
    suggestion: parsed.value,
  };
}

/**
 * Merge LLM strategy suggestion into rule decision (Phase D gate).
 *
 * @param {object} ruleDecision
 * @param {object|null} llmResult
 * @param {object} params
 * @returns {object}
 */
function mergeLlmStrategyDecision(ruleDecision, llmResult, params) {
  if (!llmResult || llmResult.skipped || !llmResult.suggestion) {
    return ruleDecision;
  }

  const llm = llmResult.suggestion;
  const detConfidence = llmResult.detConfidence;
  const support = retrievalSupportForStrategy(llm.strategy, params);

  const canOverride =
    detConfidence < DET_CONFIDENCE_MAX &&
    llm.confidence >= LLM_CONFIDENCE_MIN &&
    support >= RETRIEVAL_SUPPORT_MIN;

  const llmMeta = {
    consulted: true,
    applied: canOverride,
    provider: llmResult.provider,
    suggestedStrategy: llm.strategy,
    suggestedConfidence: llm.confidence,
    rationale: llm.rationale,
    detConfidence,
    retrievalSupport: support,
  };

  if (!canOverride) {
    return {
      ...ruleDecision,
      reason: `${ruleDecision.reason} (LLM suggested ${llm.strategy} @${llm.confidence}; not applied)`,
      llmPlanner: llmMeta,
    };
  }

  return {
    ...ruleDecision,
    strategy: llm.strategy,
    reason: `LLM override: ${llm.rationale} (retrieval support ${support.toFixed(2)})`,
    llmPlanner: { ...llmMeta, applied: true },
  };
}

/**
 * Sync wrapper: returns rule decision when LLM disabled; async path for enabled.
 * decisionPlanner uses the async variant.
 */
async function decideStrategyWithLlm(ruleDecision, params) {
  const llmResult = await consultStrategyLlm({ ...params, ruleDecision });
  return mergeLlmStrategyDecision(ruleDecision, llmResult, params);
}

module.exports = {
  DET_CONFIDENCE_MAX,
  LLM_CONFIDENCE_MIN,
  RETRIEVAL_SUPPORT_MIN,
  isLlmPlannerEnabled,
  resetExportLlmBudget,
  buildStrategyPrompt,
  retrievalSupportForStrategy,
  consultStrategyLlm,
  mergeLlmStrategyDecision,
  decideStrategyWithLlm,
};
