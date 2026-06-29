/**
 * Feature vector for strategy classifier (Phase 8f + Phase 6 enrichment).
 */

const { hintsForSectionType } = require("./sectionTypeTaxonomy");

const FEATURE_NAMES = [
  "confidenceScore",
  "complexityScore",
  "hasVectors",
  "hasGradient",
  "hasEffects",
  "hasOverlap",
  "hasMask",
  "hasAbsoluteChildren",
  "hasRotation",
  "hasBlur",
  "bandHigh",
  "bandMedium",
  "bandLow",
  "fallbackNeedsManual",
  "fallbackRasterSlice",
  "multiFrameExport",
  "supportedV1Norm",
  "patternGeneric",
  "visualScore",
  "editableChildNorm",
  // Phase 6 — page taxonomy, widget plan, per-section visual QA
  "pageSectionTypeNorm",
  "pageSectionConfidence",
  "widgetRequiresPro",
  "widgetProRootNorm",
  "renderModePro",
  "sectionVisualScore",
  "sectionVisualFailed",
];

/**
 * @param {string} sectionType
 */
function hashSectionType(sectionType) {
  const value = String(sectionType || "generic");
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return (hash % 1000) / 1000;
}

/**
 * @param {string} pageSectionType
 */
function pageSectionTypeHasProWidgets(pageSectionType) {
  const hints = hintsForSectionType(pageSectionType);
  return Array.isArray(hints.proWidgets) && hints.proWidgets.length > 0;
}

/**
 * @param {object} input
 * @returns {number[]}
 */
function extractStrategyFeatureVector(input) {
  const irNode = input?.irNode && typeof input.irNode === "object" ? input.irNode : {};
  const complexity = input?.complexity && typeof input.complexity === "object" ? input.complexity : {};
  const responsiveDiagnostics =
    input?.responsiveDiagnostics && typeof input.responsiveDiagnostics === "object"
      ? input.responsiveDiagnostics
      : {};
  const sectionType = String(input?.sectionType || "generic");
  const pageSectionType = String(input?.pageSectionType || sectionType);
  const pageSectionConfidence = Number.isFinite(input?.pageSectionConfidence)
    ? Number(input.pageSectionConfidence)
    : -1;
  const visualScore = Number.isFinite(input?.visualScore) ? Number(input.visualScore) : -1;
  const editableCount = Number(input?.editableChildCount || 0);
  const widgetPlan = input?.widgetPlan && typeof input.widgetPlan === "object" ? input.widgetPlan : null;
  const visualQa = input?.visualQa && typeof input.visualQa === "object" ? input.visualQa : null;
  const sectionVisualScore = Number.isFinite(visualQa?.visualScore)
    ? Number(visualQa.visualScore)
    : Number.isFinite(input?.sectionVisualScore)
      ? Number(input.sectionVisualScore)
      : -1;

  const band = String(irNode?.confidence?.band || "medium");
  const fallback = String(irNode?.confidence?.fallback || "");
  const score = Number(irNode?.confidence?.score || 0);
  const supportedCount = Array.isArray(irNode?.supportedV1) ? irNode.supportedV1.length : 0;
  const patternKind =
    irNode?.pattern && typeof irNode.pattern === "object" ? String(irNode.pattern.kind || "generic") : "generic";

  const bool = (value) => (value ? 1 : 0);

  return [
    Math.max(0, Math.min(1, score)),
    Math.max(0, Math.min(1, Number(complexity.score || 0))),
    bool(complexity.hasVectors),
    bool(complexity.hasGradient),
    bool(complexity.hasEffects),
    bool(complexity.hasOverlap),
    bool(complexity.hasMask),
    bool(complexity.hasAbsoluteChildren),
    bool(complexity.hasRotation),
    bool(complexity.hasBlur),
    band === "high" ? 1 : 0,
    band === "medium" ? 1 : 0,
    band === "low" ? 1 : 0,
    fallback === "needs_manual" ? 1 : 0,
    fallback === "raster_slice_candidate" ? 1 : 0,
    responsiveDiagnostics.mode === "multi_frame_v1" ? 1 : 0,
    Math.min(supportedCount / 3, 1),
    patternKind === "generic" ? 1 : 0,
    visualScore >= 0 ? Math.max(0, Math.min(1, visualScore)) : hashSectionType(sectionType),
    Math.min(editableCount / 6, 1),
    hashSectionType(pageSectionType),
    pageSectionConfidence >= 0
      ? Math.max(0, Math.min(1, pageSectionConfidence))
      : hashSectionType(`${pageSectionType}_conf`),
    widgetPlan?.requiresPro
      ? 1
      : pageSectionTypeHasProWidgets(pageSectionType)
        ? 0.35
        : 0,
    hashSectionType(widgetPlan?.primaryWidget || "container"),
    widgetPlan?.renderMode === "pro_widget" ? 1 : 0,
    sectionVisualScore >= 0
      ? Math.max(0, Math.min(1, sectionVisualScore))
      : hashSectionType(`${pageSectionType}_vs`),
    visualQa?.passedThreshold === false || input?.sectionVisualFailed === true ? 1 : 0,
  ];
}

/**
 * @param {object} planSection
 * @returns {number[]}
 */
function extractStrategyFeatureVectorFromPlanSection(planSection) {
  const complexity = planSection?.complexity || {};
  const band =
    Number(planSection?.confidence || 0) >= 0.75
      ? "high"
      : Number(planSection?.confidence || 0) < 0.5
        ? "low"
        : "medium";

  const visualQa = planSection?.visualQa || planSection?.sectionVisualQa || null;

  return extractStrategyFeatureVector({
    irNode: {
      confidence: { score: Number(planSection?.confidence || 0), band },
      supportedV1: [],
      pattern: { kind: planSection?.sectionType === "generic" ? "generic" : planSection?.sectionType },
    },
    complexity: {
      ...complexity,
      score: scoreComplexityFromFlags(complexity),
      hasRotation: Boolean(complexity.hasRotation),
      hasBlur: Boolean(complexity.hasBlur),
    },
    sectionType: planSection?.sectionType,
    pageSectionType: planSection?.pageSectionType,
    pageSectionConfidence: planSection?.pageSectionConfidence,
    widgetPlan: planSection?.widgetPlan,
    visualQa,
    editableChildCount: Array.isArray(planSection?.preserveEditableChildIds)
      ? planSection.preserveEditableChildIds.length
      : 0,
    visualScore: planSection?.visualScore,
  });
}

/**
 * @param {object} complexity
 */
function scoreComplexityFromFlags(complexity) {
  let score = 0;
  if (complexity.hasVectors) score += 0.22;
  if (complexity.hasGradient) score += 0.2;
  if (complexity.hasEffects) score += 0.12;
  if (complexity.hasBlur) score += 0.18;
  if (complexity.hasMask) score += 0.1;
  if (complexity.hasOverlap) score += 0.14;
  if (complexity.hasAbsoluteChildren) score += 0.16;
  if (complexity.hasRotation) score += 0.08;
  return Math.min(1, Math.round(score * 100) / 100);
}

module.exports = {
  FEATURE_NAMES,
  extractStrategyFeatureVector,
  extractStrategyFeatureVectorFromPlanSection,
};
