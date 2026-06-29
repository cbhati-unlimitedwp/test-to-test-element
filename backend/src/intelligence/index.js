/**
 * Intelligence facade.
 *
 * Public, stable entry point for the deterministic engine to talk to the
 * (optional) retrieval / planner-assistant layer. The facade itself is
 * always safe to call: if intelligence is disabled or fails for any reason,
 * each method returns a deterministic no-op result and the converter keeps
 * working exactly as before.
 *
 * Hard rules (see ./README.md):
 *   - No paid third-party APIs from anywhere under this folder.
 *   - No network calls without an env opt-in flag AND a local fallback.
 *   - Never throw out of these methods; always degrade.
 */

const { indexConversionRun: realIndex } = require("./memory/indexer");
const { scoreQuality: realScoreQuality } = require("./feedback/qualityScorer");
const { attachRetrievalToPlan: realAttachRetrieval } = require("./retrieval/planRetrieval");

const FLAG_DISABLE = process.env.INTELLIGENCE_DISABLE === "true";
const FLAG_RETRIEVAL_OFF = process.env.INTELLIGENCE_RETRIEVAL === "false";

function safeCall(label, fn, fallback) {
  if (FLAG_DISABLE) return fallback;
  try {
    return fn();
  } catch (error) {
    // Surface the reason once per process; never propagate.
    if (!safeCall._warned) safeCall._warned = new Set();
    if (!safeCall._warned.has(label)) {
      safeCall._warned.add(label);
      // eslint-disable-next-line no-console
      console.warn(`[intelligence] ${label} failed: ${error?.message || error}`);
    }
    return fallback;
  }
}

/**
 * Compute a deterministic pass/fail/unknown label for a saved dataset run.
 * Always safe to call.
 *
 * @param {object} runSummary
 * @returns {{ success: "pass" | "fail" | "unknown", reasons: string[] }}
 */
function scoreQuality(runSummary) {
  return safeCall("scoreQuality", () => realScoreQuality(runSummary), {
    success: "unknown",
    reasons: ["intelligence-disabled"],
  });
}

/**
 * Best-effort index of a completed conversion into the local memory store.
 * Never throws; never blocks the caller.
 *
 * @param {object} saved
 * @returns {{ indexed: boolean, recordId: string | null, reason?: string }}
 */
function indexConversionRun(saved) {
  return safeCall("indexConversionRun", () => realIndex(saved), {
    indexed: false,
    recordId: null,
    reason: "intelligence-disabled",
  });
}

/**
 * Phase B: attach read-only retrieval matches to each plan section.
 * Never changes strategy or Elementor output.
 *
 * @param {object} plan
 * @param {object} elementorDocument
 * @param {object} [opts]
 * @returns {{ attached: boolean, sectionsWithMatches: number, storeRecordCount: number, reason?: string }}
 */
function attachRetrievalToPlan(plan, elementorDocument, opts = {}) {
  if (FLAG_DISABLE || FLAG_RETRIEVAL_OFF) {
    return {
      attached: false,
      sectionsWithMatches: 0,
      storeRecordCount: 0,
      reason: "retrieval-disabled",
    };
  }
  return safeCall(
    "attachRetrievalToPlan",
    () => {
      const stats = realAttachRetrieval(plan, elementorDocument, opts);
      return {
        attached: true,
        sectionsWithMatches: stats.sectionsWithMatches,
        storeRecordCount: stats.storeRecordCount,
        sectionsProcessed: stats.sectionsProcessed,
      };
    },
    {
      attached: false,
      sectionsWithMatches: 0,
      storeRecordCount: 0,
      reason: "retrieval-failed",
    },
  );
}

function isRetrievalEnabled() {
  return !FLAG_DISABLE && !FLAG_RETRIEVAL_OFF;
}

function isLlmEnabled() {
  if (FLAG_DISABLE) return false;
  return process.env.INTELLIGENCE_LLM === "true";
}

module.exports = {
  scoreQuality,
  indexConversionRun,
  attachRetrievalToPlan,
  isEnabled() {
    return !FLAG_DISABLE;
  },
  isRetrievalEnabled,
  isLlmEnabled,
};
