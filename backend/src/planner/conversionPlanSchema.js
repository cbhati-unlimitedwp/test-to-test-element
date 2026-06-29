/**
 * Conversion plan schema v1.0 (Phase 8a).
 */

const { normalizeLayoutPlan } = require("./layoutPlanBuilder");
const { normalizeResponsivePlan } = require("./responsivePlanBuilder");
const { normalizeWidgetPlan } = require("./widgetSelector");
const { normalizeGlobalFlags } = require("./globalFlagsBuilder");
const { SUPPORT_LEVELS } = require("./sectionSupportLevel");

const PLAN_VERSION = "1.0";

const PLANNER_MODES = ["editable", "perfect_match", "hybrid"];

const STRATEGIES = [
  "editable_elementor",
  "svg_fallback",
  "png_fallback",
  "hybrid",
  "manual_review",
];

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * @param {unknown} raw
 * @returns {object}
 */
function normalizeComplexity(raw) {
  const c = raw && typeof raw === "object" ? raw : {};
  const messinessScore = Number(c.messinessScore);
  return {
    hasVectors: Boolean(c.hasVectors),
    hasGradient: Boolean(c.hasGradient),
    hasEffects: Boolean(c.hasEffects),
    hasOverlap: Boolean(c.hasOverlap),
    hasMask: Boolean(c.hasMask),
    hasAbsoluteChildren: Boolean(c.hasAbsoluteChildren),
    hasRotation: Boolean(c.hasRotation),
    hasBlur: Boolean(c.hasBlur),
    messinessScore: Number.isFinite(messinessScore) ? Math.max(0, Math.min(1, messinessScore)) : 0,
  };
}

/**
 * @param {unknown} raw
 * @returns {object}
 */
function normalizeSection(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const strategy = STRATEGIES.includes(String(s.strategy || "")) ? String(s.strategy) : "manual_review";
  return {
    sourceNodeId: String(s.sourceNodeId || ""),
    elementorElementId: String(s.elementorElementId || ""),
    name: String(s.name || ""),
    sectionType: String(s.sectionType || "generic"),
    // Phase 1: rich page-level semantic type (header / hero_split / faq / …).
    // Optional — defaults to "generic" so plans saved before Phase 1 still load.
    pageSectionType: s.pageSectionType != null ? String(s.pageSectionType) : "generic",
    pageSectionConfidence: clamp01(Number(s.pageSectionConfidence || 0)),
    pageSectionAlternates: Array.isArray(s.pageSectionAlternates)
      ? s.pageSectionAlternates
          .filter((a) => a && typeof a === "object")
          .map((a) => ({
            sectionType: String(a.sectionType || "generic"),
            confidence: clamp01(Number(a.confidence || 0)),
          }))
      : [],
    pageSectionRetrievalBoost:
      s.pageSectionRetrievalBoost && typeof s.pageSectionRetrievalBoost === "object"
        ? { ...s.pageSectionRetrievalBoost }
        : null,
    llmPlanner:
      s.llmPlanner && typeof s.llmPlanner === "object" ? { ...s.llmPlanner } : null,
    strategy,
    confidence: clamp01(Number(s.confidence || 0)),
    complexity: normalizeComplexity(s.complexity),
    fallbackAssetRef: s.fallbackAssetRef != null ? String(s.fallbackAssetRef) : null,
    fallbackBgAssetRef: s.fallbackBgAssetRef != null ? String(s.fallbackBgAssetRef) : null,
    fallbackSvgAssetRef: s.fallbackSvgAssetRef != null ? String(s.fallbackSvgAssetRef) : null,
    fallbackFormat: s.fallbackFormat != null ? String(s.fallbackFormat) : null,
    preserveEditableChildIds: Array.isArray(s.preserveEditableChildIds)
      ? s.preserveEditableChildIds.map((id) => String(id))
      : [],
    reason: String(s.reason || ""),
    classifier:
      s.classifier && typeof s.classifier === "object"
        ? {
            strategy: STRATEGIES.includes(String(s.classifier.strategy || ""))
              ? String(s.classifier.strategy)
              : "manual_review",
            confidence: clamp01(Number(s.classifier.confidence || 0)),
          }
        : null,
    // Phase 2: per-section page context (position, hero zone, footer flag, …).
    pageContext:
      s.pageContext && typeof s.pageContext === "object"
        ? {
            sectionIndex: Number(s.pageContext.sectionIndex ?? 0),
            totalSections: Number(s.pageContext.totalSections ?? 1),
            position: String(s.pageContext.position || "unknown"),
            pageType: String(s.pageContext.pageType || "unknown"),
            isHeroZone: Boolean(s.pageContext.isHeroZone),
            isFirstContent: Boolean(s.pageContext.isFirstContent),
            isHeader: Boolean(s.pageContext.isHeader),
            isFooter: Boolean(s.pageContext.isFooter),
            pageWidth: Number(s.pageContext.pageWidth || 0),
          }
        : null,
    // Phase 3: flexible layout derived from Figma geometry (null on legacy plans).
    layoutPlan: s.layoutPlan != null ? normalizeLayoutPlan(s.layoutPlan) : null,
    responsivePlan: s.responsivePlan != null ? normalizeResponsivePlan(s.responsivePlan) : null,
    elementorWidget: s.elementorWidget != null ? String(s.elementorWidget) : null,
    elementorWidgetEffective:
      s.elementorWidgetEffective != null ? String(s.elementorWidgetEffective) : null,
    elementorWidgetRequiresPro: Boolean(s.elementorWidgetRequiresPro),
    widgetPlan: s.widgetPlan != null ? normalizeWidgetPlan(s.widgetPlan) : null,
    support: SUPPORT_LEVELS.includes(String(s.support || "")) ? String(s.support) : "hybrid",
    supportReason: s.supportReason != null ? String(s.supportReason) : "",
    componentCapability:
      s.componentCapability && typeof s.componentCapability === "object"
        ? {
            coverage: String(s.componentCapability.coverage || "hybrid"),
            notes: String(s.componentCapability.notes || ""),
          }
        : null,
    visualQa:
      s.visualQa && typeof s.visualQa === "object"
        ? {
            visualScore: clamp01(Number(s.visualQa.visualScore || 0)),
            colorScore: clamp01(Number(s.visualQa.colorScore || 0)),
            structuralScore: clamp01(Number(s.visualQa.structuralScore || 0)),
            passedThreshold: Boolean(s.visualQa.passedThreshold),
            needsReview: Boolean(s.visualQa.needsReview),
          }
        : null,
    // Phase B: read-only RAG telemetry (does not drive planner decisions yet).
    retrieval: normalizeSectionRetrieval(s.retrieval),
    children: Array.isArray(s.children) ? s.children.map((c) => normalizeSection(c)) : [],
  };
}

/**
 * @param {unknown} raw
 * @returns {object|null}
 */
function normalizeRetrievalMatch(raw) {
  const m = raw && typeof raw === "object" ? raw : {};
  return {
    recordId: String(m.recordId || ""),
    datasetSlug: String(m.datasetSlug || ""),
    sectionNodeId: String(m.sectionNodeId || ""),
    sectionType: String(m.sectionType || "generic"),
    strategy: String(m.strategy || "editable_elementor"),
    visualScore:
      m.visualScore != null && Number.isFinite(Number(m.visualScore)) ? Number(m.visualScore) : null,
    success: String(m.success || "unknown"),
    sparseScore: clamp01(Number(m.sparseScore || 0)),
    matchedTerms: Array.isArray(m.matchedTerms) ? m.matchedTerms.map((t) => String(t)) : [],
  };
}

/**
 * @param {unknown} raw
 * @returns {object|null}
 */
function normalizeSectionRetrieval(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const r = raw;
  const summary =
    r.summary && typeof r.summary === "object"
      ? {
          dominantSectionType:
            r.summary.dominantSectionType != null ? String(r.summary.dominantSectionType) : null,
          dominantStrategy: r.summary.dominantStrategy != null ? String(r.summary.dominantStrategy) : null,
          passCount: Number(r.summary.passCount || 0),
        }
      : null;
  return {
    topMatches: Array.isArray(r.topMatches) ? r.topMatches.map((m) => normalizeRetrievalMatch(m)) : [],
    queryTerms: Array.isArray(r.queryTerms) ? r.queryTerms.map((t) => String(t)) : [],
    matchedTerms: Array.isArray(r.matchedTerms) ? r.matchedTerms.map((t) => String(t)) : [],
    storeRecordCount: Number(r.storeRecordCount || 0),
    storePath: r.storePath != null ? String(r.storePath) : undefined,
    summary,
    reason: r.reason != null ? String(r.reason) : undefined,
  };
}

function clamp01(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

/**
 * @param {unknown} raw
 * @returns {{ plan: object, errors: string[] }}
 */
function validateConversionPlan(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object") {
    return { plan: null, errors: ["conversion plan must be an object"] };
  }

  const mode = String(raw.mode || "hybrid");
  if (!PLANNER_MODES.includes(mode)) {
    errors.push(`invalid planner mode: ${mode}`);
  }

  const sections = Array.isArray(raw.sections) ? raw.sections : [];
  if (sections.length === 0) {
    errors.push("conversion plan must include at least one section");
  }

  function validateSectionList(sectionList, pathPrefix) {
    if (!Array.isArray(sectionList)) {
      return;
    }
    for (let i = 0; i < sectionList.length; i += 1) {
      const section = sectionList[i];
      const path = `${pathPrefix}[${i}]`;
      if (!section || typeof section !== "object") {
        errors.push(`${path} must be an object`);
        continue;
      }
      if (!isNonEmptyString(section.sourceNodeId)) {
        errors.push(`${path}.sourceNodeId is required`);
      }
      if (!STRATEGIES.includes(String(section.strategy || ""))) {
        errors.push(`${path}.strategy is invalid`);
      }
      validateSectionList(section.children, `${path}.children`);
    }
  }

  validateSectionList(sections, "sections");

  const plan = normalizeConversionPlan(raw);
  return { plan, errors };
}

/**
 * @param {unknown} raw
 * @returns {object}
 */
function normalizeConversionPlan(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const mode = PLANNER_MODES.includes(String(input.mode || "")) ? String(input.mode) : "hybrid";
  const sections = Array.isArray(input.sections) ? input.sections.map((s) => normalizeSection(s)) : [];
  const summary = summarizePlanSections(sections);

  const pageContext =
    input.pageContext && typeof input.pageContext === "object"
      ? {
          sectionCount: Number(input.pageContext.sectionCount ?? sections.length),
          pageWidth: Number(input.pageContext.pageWidth || 0),
          hasHeader: Boolean(input.pageContext.hasHeader),
          hasFooter: Boolean(input.pageContext.hasFooter),
          heroSectionIndex:
            input.pageContext.heroSectionIndex != null ? Number(input.pageContext.heroSectionIndex) : null,
          firstContentSectionIndex:
            input.pageContext.firstContentSectionIndex != null
              ? Number(input.pageContext.firstContentSectionIndex)
              : null,
          pricingCount: Number(input.pageContext.pricingCount || 0),
          faqCount: Number(input.pageContext.faqCount || 0),
          formCount: Number(input.pageContext.formCount || 0),
          cardGridCount: Number(input.pageContext.cardGridCount || 0),
          ctaCount: Number(input.pageContext.ctaCount || 0),
          sectionSummaries: Array.isArray(input.pageContext.sectionSummaries)
            ? input.pageContext.sectionSummaries
            : [],
        }
      : null;

  return {
    version: PLAN_VERSION,
    mode,
    pageId: String(input.pageId || "figma_export"),
    pageType: input.pageType != null ? String(input.pageType) : "unknown",
    pageContext,
    elementorProEnabled: Boolean(input.elementorProEnabled),
    globalFlags: input.globalFlags != null ? normalizeGlobalFlags(input.globalFlags) : null,
    visualQa: input.visualQa && typeof input.visualQa === "object" ? input.visualQa : null,
    supportSummary:
      input.supportSummary && typeof input.supportSummary === "object"
        ? { ...input.supportSummary }
        : null,
    summary,
    sections,
    warnings: Array.isArray(input.warnings) ? input.warnings.map((w) => String(w)) : [],
    retrieval:
      input.retrieval && typeof input.retrieval === "object"
        ? {
            enabled: Boolean(input.retrieval.enabled),
            store: String(input.retrieval.store || "json"),
            readOnly: input.retrieval.readOnly !== false,
            sectionsProcessed: Number(input.retrieval.sectionsProcessed || 0),
            sectionsWithMatches: Number(input.retrieval.sectionsWithMatches || 0),
            storeRecordCount: Number(input.retrieval.storeRecordCount || 0),
          }
        : null,
    llmPlanner:
      input.llmPlanner && typeof input.llmPlanner === "object" ? { ...input.llmPlanner } : null,
    globalTemplates:
      input.globalTemplates && typeof input.globalTemplates === "object"
        ? normalizeGlobalTemplatesBlock(input.globalTemplates)
        : null,
  };
}

function normalizeGlobalTemplatesBlock(raw) {
  const g = raw && typeof raw === "object" ? raw : {};
  return {
    enabled: Boolean(g.enabled),
    mode: g.mode != null ? String(g.mode) : "",
    exportType: g.exportType != null ? String(g.exportType) : "",
    headerFound: Boolean(g.headerFound),
    footerFound: Boolean(g.footerFound),
    navItemCount: Number(g.navItemCount || 0),
    headerSourceNodeId: g.headerSourceNodeId != null ? String(g.headerSourceNodeId) : null,
    footerSourceNodeId: g.footerSourceNodeId != null ? String(g.footerSourceNodeId) : null,
    headerTemplateKey: g.headerTemplateKey != null ? String(g.headerTemplateKey) : null,
    footerTemplateKey: g.footerTemplateKey != null ? String(g.footerTemplateKey) : null,
    templateKey: g.templateKey != null ? String(g.templateKey) : null,
    projectSlug: g.projectSlug != null ? String(g.projectSlug) : null,
    designSlug: g.designSlug != null ? String(g.designSlug) : null,
    pageSlug: g.pageSlug != null ? String(g.pageSlug) : null,
    headerFooterMode: g.headerFooterMode != null ? String(g.headerFooterMode) : null,
    applyTemplatesGlobally: Boolean(g.applyTemplatesGlobally),
    globalScope: g.globalScope != null ? String(g.globalScope) : null,
    importRunId: g.importRunId != null ? String(g.importRunId) : null,
    reasons: Array.isArray(g.reasons) ? g.reasons.map((r) => String(r)) : [],
  };
}

/**
 * @param {object[]} sections
 * @param {object[]} [out]
 * @returns {object[]}
 */
function flattenPlanSections(sections, out = []) {
  for (const s of sections || []) {
    out.push(s);
    if (Array.isArray(s?.children) && s.children.length > 0) {
      flattenPlanSections(s.children, out);
    }
  }
  return out;
}

/**
 * @param {object[]} sections
 */
function summarizePlanSections(sections) {
  const summary = {
    editableCount: 0,
    svgFallbackCount: 0,
    pngFallbackCount: 0,
    hybridCount: 0,
    manualReviewCount: 0,
  };

  for (const section of flattenPlanSections(sections)) {
    const key = String(section.strategy || "");
    if (key === "editable_elementor") {
      summary.editableCount += 1;
    } else if (key === "svg_fallback") {
      summary.svgFallbackCount += 1;
    } else if (key === "png_fallback") {
      summary.pngFallbackCount += 1;
    } else if (key === "hybrid") {
      summary.hybridCount += 1;
    } else if (key === "manual_review") {
      summary.manualReviewCount += 1;
    }
  }

  return summary;
}

/**
 * @param {object} plan
 * @returns {object}
 */
function compactConversionPlanForMeta(plan) {
  if (!plan || typeof plan !== "object") {
    return null;
  }
  const flat = flattenPlanSections(Array.isArray(plan.sections) ? plan.sections : []);
  return {
    version: plan.version || PLAN_VERSION,
    mode: plan.mode || "hybrid",
    pageType: plan.pageType != null ? String(plan.pageType) : "unknown",
    summary: { ...(plan.summary || summarizePlanSections(plan.sections || [])) },
    sectionCount: flat.length,
    strategies: flat.slice(0, 80).map((s) => ({
      sourceNodeId: s.sourceNodeId,
      strategy: s.strategy,
      confidence: s.confidence,
      sectionType: s.sectionType,
    })),
    warningCount: Array.isArray(plan.warnings) ? plan.warnings.length : 0,
  };
}

/**
 * @param {object} plan
 * @returns {Map<string, object>}
 */
function buildPlanIndexBySourceNodeId(plan) {
  const map = new Map();
  if (!plan || !Array.isArray(plan.sections)) {
    return map;
  }

  function walk(section) {
    if (!section || typeof section !== "object") {
      return;
    }
    const id = String(section.sourceNodeId || "");
    if (id) {
      map.set(id, section);
    }
    for (const child of section.children || []) {
      walk(child);
    }
  }

  for (const section of plan.sections) {
    walk(section);
  }
  return map;
}

module.exports = {
  PLAN_VERSION,
  PLANNER_MODES,
  STRATEGIES,
  normalizeConversionPlan,
  validateConversionPlan,
  summarizePlanSections,
  flattenPlanSections,
  compactConversionPlanForMeta,
  buildPlanIndexBySourceNodeId,
};
