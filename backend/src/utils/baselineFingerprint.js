/**
 * Compact, stable projection for Phase 0 synthetic baseline regression.
 */

function countElementorTree(elements, acc) {
  if (!Array.isArray(elements)) {
    return acc;
  }
  for (const el of elements) {
    if (el.elType === "widget" && el.widgetType) {
      acc.widgetTypes[el.widgetType] = (acc.widgetTypes[el.widgetType] || 0) + 1;
    } else if (el.elType === "container") {
      acc.containerCount += 1;
    }
    const settings = el.settings || {};
    if (settings.hide_mobile === "hidden") {
      acc.hideMobileCount += 1;
    }
    if (settings.hide_desktop === "hidden") {
      acc.hideDesktopCount += 1;
    }
    if (settings.flex_direction_mobile === "column") {
      acc.flexDirectionMobileColumnCount += 1;
    }
    countElementorTree(el.elements, acc);
  }
  return acc;
}

/**
 * @param {ReturnType<import('../services/figmaTransformService').convertSelectionToElementor>} result
 */
function buildSyntheticBaselineFingerprint(result) {
  const ir = result.diagnostics?.ir || {};
  const roots = Array.isArray(ir.roots) ? ir.roots : [];
  const root = roots[0] || {};
  const responsive = result.diagnostics?.responsive || {};
  const confidence = result.diagnostics?.confidence || {};
  const plan = result.diagnostics?.conversionPlan || {};
  const planSummary = plan.summary && typeof plan.summary === "object" ? plan.summary : {};
  const tree = countElementorTree(result.elementorDocument?.content, {
    widgetTypes: {},
    containerCount: 0,
    hideMobileCount: 0,
    hideDesktopCount: 0,
    flexDirectionMobileColumnCount: 0,
  });

  const fingerprint = {
    sourceItemCount: Number(result.source?.itemCount || 0),
    documentNodeCount: Number(result.diagnostics?.documentSanity?.stats?.nodeCount || 0),
    documentMaxDepth: Number(result.diagnostics?.documentSanity?.stats?.maxDepth || 0),
    responsiveMode: String(responsive.mode || "single"),
    rootPatternKind: root.pattern && typeof root.pattern === "object" ? String(root.pattern.kind || "") : null,
    rootRecipe: root.recipe != null ? String(root.recipe) : null,
    supportedV1: Boolean(root.supportedV1),
    widgetTypes: tree.widgetTypes,
    containerCount: tree.containerCount,
    hideMobileCount: tree.hideMobileCount,
    hideDesktopCount: tree.hideDesktopCount,
    flexDirectionMobileColumnCount: tree.flexDirectionMobileColumnCount,
    warningCount: Array.isArray(result.diagnostics?.warnings) ? result.diagnostics.warnings.length : 0,
    plannerMode: String(plan.mode || "hybrid"),
    planSectionCount: Array.isArray(plan.sections) ? plan.sections.length : Number(plan.sectionCount || 0),
    planEditableCount: Number(planSummary.editableCount || 0),
    planHybridCount: Number(planSummary.hybridCount || 0),
    planPngFallbackCount: Number(planSummary.pngFallbackCount || 0),
    planManualReviewCount: Number(planSummary.manualReviewCount || 0),
  };

  if (responsive.mode === "multi_frame_v1") {
    fingerprint.mergedGapOverrideCount = Number(responsive.mergedGapOverrideCount || 0);
    fingerprint.mergedFlexDirectionOverrideCount = Number(responsive.mergedFlexDirectionOverrideCount || 0);
    fingerprint.mergedWidthOverrideCount = Number(responsive.mergedWidthOverrideCount || 0);
    fingerprint.mergedHideOverrideCount = Number(responsive.mergedHideOverrideCount || 0);
    fingerprint.alternateOnlyInjectedCount = Number(responsive.alternateOnlyInjectedCount || 0);
  }

  if (confidence.bandCounts) {
    fingerprint.confidenceBandCounts = { ...confidence.bandCounts };
  }

  return fingerprint;
}

module.exports = {
  buildSyntheticBaselineFingerprint,
  countElementorTree,
};
