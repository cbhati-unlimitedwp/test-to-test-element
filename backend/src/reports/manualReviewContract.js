/**
 * Phase 9 — formal manual-review response contract for plugin UI.
 */

const { flattenPlanSections } = require("../planner/conversionPlanSchema");

/**
 * @param {object} section
 * @returns {object}
 */
function toSectionReviewRow(section) {
  return {
    sourceNodeId: String(section.sourceNodeId || ""),
    elementorElementId: String(section.elementorElementId || ""),
    name: String(section.name || ""),
    pageSectionType: String(section.pageSectionType || "generic"),
    strategy: String(section.strategy || ""),
    support: String(section.support || "hybrid"),
    supportReason: String(section.supportReason || ""),
    confidence: Number(section.confidence || 0),
    visualScore:
      section.visualQa && Number.isFinite(section.visualQa.visualScore)
        ? Number(section.visualQa.visualScore)
        : null,
    primaryWidget: section.widgetPlan?.primaryWidget || section.elementorWidget || null,
    effectiveWidget: section.widgetPlan?.effectiveWidget || section.elementorWidgetEffective || null,
    requiresPro: Boolean(section.widgetPlan?.requiresPro || section.elementorWidgetRequiresPro),
    componentCoverage: section.componentCapability?.coverage || null,
    reason: String(section.reason || ""),
    fallbackAssetRef: section.fallbackAssetRef || null,
  };
}

/**
 * @param {object | null} conversionPlan
 * @param {object} [extras]
 * @returns {object}
 */
function buildManualReviewContract(conversionPlan, extras = {}) {
  const flat = conversionPlan ? flattenPlanSections(conversionPlan.sections || []) : [];
  const rows = flat.map(toSectionReviewRow);

  const lowConfidenceSections = rows.filter((r) => r.confidence < 0.55);
  const fallbackHeavySections = rows.filter((r) =>
    ["png_fallback", "svg_fallback"].includes(r.strategy),
  );
  const hybridSections = rows.filter((r) => r.support === "hybrid");
  const manualAdjustmentSections = rows.filter(
    (r) => r.support === "manual_review" || r.strategy === "manual_review",
  );
  const unsupportedSections = rows.filter((r) => r.support === "unsupported");
  const supportedSections = rows.filter((r) => r.support === "supported");

  const requiresAttention =
    manualAdjustmentSections.length +
    unsupportedSections.length +
    lowConfidenceSections.length +
    fallbackHeavySections.length;

  return {
    version: "1.0",
    generatedAt: new Date().toISOString(),
    plannerMode: String(conversionPlan?.mode || extras.plannerMode || ""),
    requiresAttention,
    counts: {
      total: rows.length,
      supported: supportedSections.length,
      hybrid: hybridSections.length,
      manual_review: manualAdjustmentSections.length,
      unsupported: unsupportedSections.length,
      lowConfidence: lowConfidenceSections.length,
      fallbackHeavy: fallbackHeavySections.length,
    },
    supportSummary: conversionPlan?.supportSummary || null,
    lowConfidenceSections,
    fallbackHeavySections,
    hybridSections,
    manualAdjustmentSections,
    unsupportedSections,
    supportedSections,
    sections: rows,
    exportReadiness: extras.exportReadiness || null,
    accessibility: extras.accessibility || null,
  };
}

module.exports = {
  buildManualReviewContract,
  toSectionReviewRow,
};
