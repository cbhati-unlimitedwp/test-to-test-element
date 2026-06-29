/**
 * Post-pass LLM enrichment on an existing conversion plan (async).
 *
 * Keeps `buildConversionPlan` synchronous for tests; when INTELLIGENCE_LLM=true
 * the convert controller runs this pass before Elementor render.
 */

const { flattenPlanSections } = require("../../planner/conversionPlanSchema");
const { scoreNodeComplexity } = require("../../planner/complexityScoring");
const {
  resetExportLlmBudget,
  decideStrategyWithLlm,
  isLlmPlannerEnabled,
} = require("./llmPlanner");

/**
 * @param {object} ir
 * @param {string} nodeId
 */
function findIrNode(ir, nodeId) {
  const target = String(nodeId || "");
  function walk(node) {
    if (!node) return null;
    if (String(node.id) === target) return node;
    for (const c of node.children || []) {
      const hit = walk(c);
      if (hit) return hit;
    }
    return null;
  }
  for (const root of ir?.roots || []) {
    const hit = walk(root);
    if (hit) return hit;
  }
  return null;
}

/**
 * @param {object[]} selection
 * @param {string} nodeId
 */
function findNodeById(selection, nodeId) {
  const target = String(nodeId || "");
  function walk(node) {
    if (!node) return null;
    if (String(node.id) === target) return node;
    for (const c of node.children || []) {
      const hit = walk(c);
      if (hit) return hit;
    }
    return null;
  }
  for (const root of selection || []) {
    const hit = walk(root);
    if (hit) return hit;
  }
  return null;
}

/**
 * @param {object} plan
 * @param {object[]} selection
 * @param {object} ir
 * @param {object} ctx
 * @returns {Promise<{ consulted: number, applied: number }>}
 */
async function enrichConversionPlanWithLlm(plan, selection, ir, ctx = {}) {
  if (!isLlmPlannerEnabled() || !plan) {
    return { consulted: 0, applied: 0 };
  }

  resetExportLlmBudget();
  const flat = flattenPlanSections(plan.sections || []);
  let consulted = 0;
  let applied = 0;

  for (const section of flat) {
    const sourceNodeId = String(section.sourceNodeId || "");
    const figmaNode = findNodeById(selection, sourceNodeId);
    const irNode = findIrNode(ir, sourceNodeId);
    if (!figmaNode || !irNode) continue;

    const ruleDecision = {
      strategy: section.strategy,
      reason: section.reason,
      preserveEditableChildIds: section.preserveEditableChildIds || [],
    };

    const merged = await decideStrategyWithLlm(ruleDecision, {
      mode: plan.mode || ctx.mode,
      irNode,
      figmaNode,
      complexity: section.complexity || scoreNodeComplexity(figmaNode),
      responsiveDiagnostics: ctx.responsiveDiagnostics,
      pageSectionType: section.pageSectionType,
      pageSectionConfidence: section.pageSectionConfidence,
      pageSectionRetrievalBoost: section.pageSectionRetrievalBoost,
      ruleDecision,
      visualQa: section.visualQa,
    });

    if (merged.llmPlanner?.consulted) {
      consulted += 1;
      if (merged.llmPlanner.applied) {
        applied += 1;
        section.strategy = merged.strategy;
        section.reason = merged.reason;
        if (merged.preserveEditableChildIds) {
          section.preserveEditableChildIds = merged.preserveEditableChildIds;
        }
      }
      section.llmPlanner = merged.llmPlanner;
    }
  }

  plan.llmPlanner = {
    enabled: true,
    consulted,
    applied,
    provider: process.env.LLM_PROVIDER || "ollama",
  };

  return { consulted, applied };
}

module.exports = {
  enrichConversionPlanWithLlm,
  findIrNode,
};
