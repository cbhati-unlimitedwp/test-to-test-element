/**
 * Deterministic pass / fail / unknown labelling for a saved dataset run.
 *
 * Inputs come from the existing dataset (`quality-score.json` +
 * `human-notes.json` + `conversion-plan.json`). No LLM, no network.
 *
 * Rules (mirrors §8 of docs/SMART_CONVERSION_ARCHITECTURE.md):
 *   pass    if visualScore >= 0.7  AND structuralScore >= 0.6 AND humanNotes != "fail"
 *   fail    if visualScore <  0.4  OR  humanNotes == "fail"
 *   unknown otherwise
 *
 * The thresholds are tunable per project via env vars, but defaults are picked
 * so a 1920x1080 page with the WP theme chrome stripped lands in `pass`.
 */

const PASS_VISUAL_MIN = numEnv("QA_PASS_VISUAL_MIN", 0.7);
const PASS_STRUCT_MIN = numEnv("QA_PASS_STRUCT_MIN", 0.6);
const FAIL_VISUAL_MAX = numEnv("QA_FAIL_VISUAL_MAX", 0.4);

function numEnv(key, fallback) {
  const raw = process.env[key];
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function readNumber(value) {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * @param {object} input
 * @param {object} [input.qualityScore]
 * @param {object} [input.humanNotes]
 * @returns {{ success: "pass" | "fail" | "unknown", reasons: string[], visualScore: number | null }}
 */
function scoreQuality(input = {}) {
  const reasons = [];
  const qs = input.qualityScore || {};
  const human = input.humanNotes || {};

  const visualScore = readNumber(qs.visualScore ?? qs.details?.visualScore);
  const structuralScore = readNumber(qs.details?.structuralScore ?? qs.structuralScore);
  const humanLabel = String(human.acceptanceStatus || human.label || "").toLowerCase();

  if (humanLabel === "fail" || humanLabel === "reject" || humanLabel === "rejected") {
    reasons.push("human-rejected");
    return { success: "fail", reasons, visualScore };
  }

  if (visualScore == null) {
    reasons.push("no-visual-score");
    return { success: "unknown", reasons, visualScore };
  }

  if (visualScore < FAIL_VISUAL_MAX) {
    reasons.push(`visualScore ${visualScore} < ${FAIL_VISUAL_MAX}`);
    return { success: "fail", reasons, visualScore };
  }

  if (visualScore >= PASS_VISUAL_MIN) {
    if (structuralScore != null && structuralScore < PASS_STRUCT_MIN) {
      reasons.push(`structuralScore ${structuralScore} < ${PASS_STRUCT_MIN}`);
      return { success: "unknown", reasons, visualScore };
    }
    reasons.push(`visualScore ${visualScore} >= ${PASS_VISUAL_MIN}`);
    return { success: "pass", reasons, visualScore };
  }

  reasons.push(`visualScore ${visualScore} in [${FAIL_VISUAL_MAX}, ${PASS_VISUAL_MIN})`);
  return { success: "unknown", reasons, visualScore };
}

module.exports = {
  scoreQuality,
  PASS_VISUAL_MIN,
  PASS_STRUCT_MIN,
  FAIL_VISUAL_MAX,
};
