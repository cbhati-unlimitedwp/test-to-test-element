/**
 * Phase 2+3 — attach page analysis, layout plans, and responsive plans to
 * every section in a conversion plan tree.
 */

const { analyzePage, deriveSectionPosition } = require("./pageAnalyzer");
const { buildLayoutPlan, normalizeLayoutPlan } = require("./layoutPlanBuilder");
const { buildResponsivePlan, normalizeResponsivePlan } = require("./responsivePlanBuilder");
const { selectWidgetPlan } = require("./widgetSelector");
const { buildGlobalFlags } = require("./globalFlagsBuilder");
const { enrichPlanSupportLevels } = require("./sectionSupportLevel");

/**
 * @param {object[]} selection
 * @param {string} nodeId
 * @returns {object | null}
 */
function findNodeById(selection, nodeId) {
  const target = String(nodeId || "");
  if (!target) return null;
  function walk(node) {
    if (!node || typeof node !== "object") return null;
    if (String(node.id || "") === target) return node;
    for (const child of Array.isArray(node.children) ? node.children : []) {
      const hit = walk(child);
      if (hit) return hit;
    }
    return null;
  }
  for (const root of Array.isArray(selection) ? selection : []) {
    const hit = walk(root);
    if (hit) return hit;
  }
  return null;
}

/**
 * Resolve whether Elementor Pro widgets may be selected.
 *
 * @param {object} [payload]
 * @param {object} [options]
 * @returns {boolean}
 */
/**
 * @param {object} [payload]
 * @returns {boolean}
 */
function resolveUseClassifier(payload) {
  if (payload?.useClassifier === true) {
    return true;
  }
  if (payload?.useClassifier === false) {
    return false;
  }
  return process.env.FIGMA_USE_STRATEGY_CLASSIFIER === "1";
}

function resolveElementorProEnabled(payload, options = {}) {
  if (options.elementorProEnabled === true || payload?.elementorProEnabled === true) {
    return true;
  }
  if (payload?.wordpress?.elementorProEnabled === true) {
    return true;
  }
  const caps = Array.isArray(payload?.capabilities) ? payload.capabilities : [];
  if (caps.some((c) => String(c).toLowerCase().includes("elementor-pro"))) {
    return true;
  }
  return process.env.FIGMA_ELEMENTOR_PRO_ENABLED === "1";
}

/**
 * @param {object} section
 * @param {number} sectionIndex
 * @param {object} pageAnalysis
 * @param {object[]} selection
 * @param {object} responsiveDiagnostics
 * @param {boolean} elementorProEnabled
 */
function enrichSectionTree(section, sectionIndex, pageAnalysis, selection, responsiveDiagnostics, elementorProEnabled) {
  if (!section || typeof section !== "object") {
    return;
  }

  const figmaNode = findNodeById(selection, section.sourceNodeId);
  const position = deriveSectionPosition(sectionIndex, pageAnalysis.pageContext);

  section.pageContext = {
    sectionIndex,
    totalSections: pageAnalysis.pageContext.sectionCount,
    position,
    pageType: pageAnalysis.pageType,
    isHeroZone: pageAnalysis.pageContext.heroSectionIndex === sectionIndex,
    isFirstContent: pageAnalysis.pageContext.firstContentSectionIndex === sectionIndex,
    isHeader: section.pageSectionType === "header" || section.pageSectionType === "nav_bar",
    isFooter: ["footer", "footer_links", "legal"].includes(String(section.pageSectionType || "")),
    pageWidth: pageAnalysis.pageContext.pageWidth,
  };

  if (figmaNode) {
    section.layoutPlan = buildLayoutPlan(figmaNode, {
      pageSectionType: section.pageSectionType,
      pageContext: pageAnalysis.pageContext,
    });
    section.responsivePlan = buildResponsivePlan(figmaNode, {
      pageSectionType: section.pageSectionType,
      pageContext: section.pageContext,
      responsiveDiagnostics,
    });
  } else {
    section.layoutPlan = normalizeLayoutPlan(null);
    section.responsivePlan = normalizeResponsivePlan(null);
  }

  section.widgetPlan = selectWidgetPlan(section, figmaNode, { elementorProEnabled });
  section.elementorWidget = section.widgetPlan.primaryWidget;
  section.elementorWidgetEffective = section.widgetPlan.effectiveWidget;
  section.elementorWidgetRequiresPro = section.widgetPlan.requiresPro;

  for (const child of section.children || []) {
    enrichSectionTree(child, sectionIndex, pageAnalysis, selection, responsiveDiagnostics, elementorProEnabled);
  }
}

/**
 * @param {object} plan Draft plan with `sections` populated.
 * @param {object[]} selection Reconstructed Figma selection.
 * @param {object} [options]
 * @param {object} [options.responsiveDiagnostics]
 * @param {boolean} [options.elementorProEnabled]
 * @returns {object} Same plan reference, mutated.
 */
function enrichConversionPlan(plan, selection, options = {}) {
  if (!plan || typeof plan !== "object") {
    return plan;
  }

  const responsiveDiagnostics = options.responsiveDiagnostics || {};
  const elementorProEnabled = Boolean(options.elementorProEnabled);

  const pageAnalysis = analyzePage({
    sections: plan.sections || [],
    selection: Array.isArray(selection) ? selection : [],
  });

  plan.pageType = pageAnalysis.pageType;
  plan.pageContext = pageAnalysis.pageContext;
  plan.elementorProEnabled = elementorProEnabled;

  const sections = Array.isArray(plan.sections) ? plan.sections : [];
  for (let i = 0; i < sections.length; i += 1) {
    enrichSectionTree(sections[i], i, pageAnalysis, selection, responsiveDiagnostics, elementorProEnabled);
  }

  plan.globalFlags = buildGlobalFlags(plan, selection);
  enrichPlanSupportLevels(plan);

  if (plan.globalFlags.elementorProRecommended && Array.isArray(plan.warnings)) {
    plan.warnings.push(
      "Some sections recommend Elementor Pro widgets; enable elementorProEnabled on import for richer output.",
    );
  } else if (plan.globalFlags.elementorProRecommended) {
    plan.warnings = [
      "Some sections recommend Elementor Pro widgets; enable elementorProEnabled on import for richer output.",
    ];
  }

  return plan;
}

module.exports = {
  enrichConversionPlan,
  resolveElementorProEnabled,
  resolveUseClassifier,
};
