/**
 * Strict validation for LLM planner JSON (hand-rolled, no extra deps).
 */

const { STRATEGIES } = require("../../planner/conversionPlanSchema");

const VALID_STRATEGIES = new Set(STRATEGIES);

const VALID_SECTION_TYPES = new Set([
  "header",
  "nav_bar",
  "hero",
  "hero_split",
  "hero_bg",
  "text_section",
  "image_text_split",
  "feature_grid",
  "service_cards",
  "icon_cards",
  "logo_strip",
  "stats",
  "testimonial",
  "testimonial_carousel",
  "pricing",
  "faq",
  "form",
  "cta",
  "gallery",
  "video_section",
  "team",
  "blog_cards",
  "footer",
  "footer_links",
  "legal",
  "generic",
]);

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

/**
 * @param {unknown} raw
 * @returns {{ ok: true, value: object } | { ok: false, errors: string[] }}
 */
function parseStrategyResponse(raw) {
  const errors = [];
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return { ok: false, errors: [`invalid JSON: ${e.message}`] };
    }
  }
  if (!data || typeof data !== "object") {
    return { ok: false, errors: ["response must be an object"] };
  }

  const strategy = String(data.strategy || "").trim();
  if (!VALID_STRATEGIES.has(strategy)) {
    errors.push(`strategy must be one of: ${[...VALID_STRATEGIES].join(", ")}`);
  }

  const confidence = clamp01(data.confidence);
  if (confidence < 0.5) {
    errors.push("confidence must be >= 0.5 for a usable planner hint");
  }

  const rationale = String(data.rationale || data.reason || "").trim().slice(0, 500);

  if (errors.length) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      strategy,
      confidence,
      rationale: rationale || "llm strategy suggestion",
    },
  };
}

/**
 * @param {unknown} raw
 * @returns {{ ok: true, value: object } | { ok: false, errors: string[] }}
 */
function parseSectionTypeResponse(raw) {
  const errors = [];
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return { ok: false, errors: [`invalid JSON: ${e.message}`] };
    }
  }
  if (!data || typeof data !== "object") {
    return { ok: false, errors: ["response must be an object"] };
  }

  const sectionType = String(data.sectionType || data.section_type || "").trim();
  if (!VALID_SECTION_TYPES.has(sectionType)) {
    errors.push(`sectionType not in allowed taxonomy`);
  }

  const confidence = clamp01(data.confidence);
  const rationale = String(data.rationale || data.reason || "").trim().slice(0, 500);

  if (errors.length) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: { sectionType, confidence, rationale: rationale || "llm section type" },
  };
}

module.exports = {
  VALID_STRATEGIES,
  VALID_SECTION_TYPES,
  parseStrategyResponse,
  parseSectionTypeResponse,
  clamp01,
};
