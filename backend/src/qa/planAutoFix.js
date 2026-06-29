/**
 * Phase 5 — deterministic auto-fix rules that adjust the conversion plan
 * (not Elementor JSON directly) when per-section visual QA fails.
 */

const { flattenPlanSections } = require("../planner/conversionPlanSchema");
const { buildLayoutPlan } = require("../planner/layoutPlanBuilder");
const { findNodeById } = require("./sectionVisualQa");

const SPLIT_TYPES = new Set(["hero_split", "image_text_split"]);
const ROW_STACK_TYPES = new Set([
  "hero_split",
  "image_text_split",
  "pricing",
  "feature_grid",
  "service_cards",
  "icon_cards",
  "stats",
  "team",
  "blog_cards",
  "logo_strip",
]);

/**
 * @param {object} section
 * @param {object} qa
 * @param {object | null} figmaNode
 * @returns {Array<{ action: string, reason: string }>}
 */
function fixesForSection(section, qa, figmaNode) {
  const fixes = [];
  const score = Number(qa?.visualScore ?? 1);
  const structural = Number(qa?.structuralScore ?? 1);
  const color = Number(qa?.colorScore ?? 1);
  const type = String(section.pageSectionType || "generic");
  const strategy = String(section.strategy || "");

  if (score >= 0.8) {
    return fixes;
  }

  if (SPLIT_TYPES.has(type) && figmaNode) {
    const refreshed = buildLayoutPlan(figmaNode, {
      pageSectionType: type,
      pageContext: section.pageContext || {},
    });
    if (refreshed.columnRatios?.length >= 2) {
      section.layoutPlan = { ...(section.layoutPlan || {}), columnRatios: refreshed.columnRatios };
      fixes.push({ action: "refresh_column_ratios", reason: `section score ${score} — re-sync flex basis from Figma bounds` });
    }
    section.responsivePlan = section.responsivePlan || { desktop: {}, tablet: {}, mobile: {} };
    section.responsivePlan.tablet = { ...section.responsivePlan.tablet, direction: "column" };
    section.responsivePlan.mobile = { ...section.responsivePlan.mobile, direction: "column" };
    fixes.push({ action: "stack_split_on_mobile", reason: "split section mismatch — force column on tablet/mobile" });
  }

  if (ROW_STACK_TYPES.has(type) && (section.layoutPlan?.direction === "row" || !section.layoutPlan)) {
    section.responsivePlan = section.responsivePlan || { desktop: {}, tablet: {}, mobile: {} };
    if (!section.responsivePlan.mobile?.direction) {
      section.responsivePlan.mobile = { ...section.responsivePlan.mobile, direction: "column" };
      fixes.push({ action: "stack_row_on_mobile", reason: `row section score ${score}` });
    }
  }

  if (structural < color - 0.2 && score < 0.75) {
    fixes.push({ action: "layout_mismatch", reason: `structural ${structural} vs color ${color} — layout drift` });
  }

  if (score < 0.3 && strategy === "editable_elementor") {
    section.strategy = "hybrid";
    section.fallbackBgAssetRef =
      section.fallbackBgAssetRef || `fallback_bg_${String(section.sourceNodeId || "").replace(/:/g, "-")}`;
    fixes.push({ action: "upgrade_to_hybrid", reason: `critical visual score ${score} — hybrid PNG safety net` });
  } else if (
    score < 0.55 &&
    strategy === "editable_elementor" &&
    Number(section.complexity?.messinessScore || 0) >= 0.4
  ) {
    section.strategy = "hybrid";
    section.fallbackBgAssetRef =
      section.fallbackBgAssetRef || `fallback_bg_${String(section.sourceNodeId || "").replace(/:/g, "-")}`;
    fixes.push({ action: "upgrade_to_hybrid", reason: `low visual score ${score} on messy section` });
  }

  if (score < 0.45 && strategy !== "png_fallback" && strategy !== "svg_fallback") {
    if (Number(section.pageSectionConfidence || 0) < 0.55) {
      section.strategy = "hybrid";
      fixes.push({ action: "low_confidence_hybrid", reason: `very low score ${score} and weak classification` });
    }
  }

  if (score < 0.5 && !section.reason.includes("visual-qa-fix")) {
    section.reason = `${section.reason || ""} | visual-qa-fix`.trim();
  }

  return fixes;
}

/**
 * @param {object} plan
 * @param {object} sectionQaResult
 * @param {object[]} selection
 * @returns {{ plan: object, fixesApplied: object[], sectionsTouched: number }}
 */
function applyAutoFixesToPlan(plan, sectionQaResult, selection) {
  if (!plan || !sectionQaResult) {
    return { plan, fixesApplied: [], sectionsTouched: 0 };
  }

  const qaById = new Map(
    (sectionQaResult.sectionScores || []).map((s) => [String(s.sourceNodeId), s]),
  );
  const fixesApplied = [];
  let sectionsTouched = 0;

  const flat = flattenPlanSections(plan.sections || []);
  for (const section of flat) {
    const qa = qaById.get(String(section.sourceNodeId || ""));
    if (!qa || !qa.needsReview) {
      continue;
    }
    const figmaNode = findNodeById(selection, section.sourceNodeId);
    const fixes = fixesForSection(section, qa, figmaNode);
    if (fixes.length > 0) {
      sectionsTouched += 1;
      for (const fix of fixes) {
        fixesApplied.push({
          sourceNodeId: section.sourceNodeId,
          name: section.name,
          pageSectionType: section.pageSectionType,
          visualScore: qa.visualScore,
          ...fix,
        });
      }
    }
  }

  if (!plan.visualQa) {
    plan.visualQa = {};
  }
  plan.visualQa.autoFix = {
    version: "1.0",
    sectionsTouched,
    fixCount: fixesApplied.length,
    fixes: fixesApplied.slice(0, 40),
  };

  return { plan, fixesApplied, sectionsTouched };
}

module.exports = {
  applyAutoFixesToPlan,
  fixesForSection,
};
