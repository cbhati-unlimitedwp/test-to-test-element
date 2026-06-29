const { validateExportReadiness } = require("./exportReadiness");
const { validateSvgFallbackReadiness } = require("./svgFallbackReadiness");
const { validateResponsiveExportReadiness } = require("./responsiveExportReadiness");
const { validateAccessibility } = require("./accessibilityValidator");
const { buildManualReviewReport } = require("../reports/manualReviewReport");

/**
 * Build a combined acceptance report for a convert + dataset save.
 * @param {object} input
 * @returns {object}
 */
function buildAcceptanceReport(input) {
  const payload = input?.payload || {};
  const diagnostics = input?.diagnostics || {};
  const conversionPlan = input?.conversionPlan || diagnostics?.conversionPlan || null;
  const qualityScore = input?.qualityScore || null;
  const sectionVisualQa = input?.sectionVisualQa || diagnostics?.sectionVisualQa || null;
  const slug = String(input?.slug || "");

  const exportCheck = validateExportReadiness(payload);
  const svgCheck = validateSvgFallbackReadiness(conversionPlan, payload.assets, input?.elementorDocument);
  const responsiveCheck = validateResponsiveExportReadiness(payload, diagnostics, conversionPlan);
  const accessibilityCheck = validateAccessibility({
    elementorDocument: input?.elementorDocument,
    selection: payload?.selection,
  });
  const manualReview = buildManualReviewReport(conversionPlan);

  const blockers = [];
  if (!exportCheck.ok) blockers.push(...exportCheck.errors);
  if (!svgCheck.ok) blockers.push(...svgCheck.errors);
  if (!responsiveCheck.ok) blockers.push(...responsiveCheck.errors);
  if (!accessibilityCheck.ok) {
    blockers.push(
      `Accessibility: ${accessibilityCheck.summary.errors} error(s) — first: ${accessibilityCheck.issues[0]?.message || "see issues"}.`,
    );
  }
  if (qualityScore?.placeholderScreenshot) {
    blockers.push("Visual QA used placeholder screenshots.");
  }
  if (qualityScore && qualityScore.trustworthyVisualScore === false) {
    blockers.push("Visual QA score is not trustworthy (tiny screenshots).");
  }
  if (qualityScore && qualityScore.passedThreshold === false && qualityScore.trustworthyVisualScore) {
    blockers.push(`Visual score ${qualityScore.visualScore} below threshold ${qualityScore.threshold}.`);
  }
  if (sectionVisualQa?.failedSectionCount > 0 && sectionVisualQa.trustworthy !== false) {
    const worst = sectionVisualQa.worstSection;
    const worstLabel = worst ? `"${worst.name}" (${worst.visualScore})` : "unknown";
    blockers.push(
      `${sectionVisualQa.failedSectionCount} section(s) below visual threshold; worst: ${worstLabel}.`,
    );
  }

  const widgetUsage = summarizeWidgetUsage(conversionPlan);

  return {
    version: "1.1",
    slug,
    generatedAt: new Date().toISOString(),
    readyForClientAcceptance: blockers.length === 0,
    blockers,
    export: exportCheck,
    svgFallback: svgCheck,
    responsive: responsiveCheck,
    accessibility: {
      ok: accessibilityCheck.ok,
      summary: accessibilityCheck.summary,
      issues: accessibilityCheck.issues.slice(0, 12),
    },
    widgetPlan: widgetUsage,
    elementorProEnabled: Boolean(conversionPlan?.elementorProEnabled),
    elementorProRecommended: Boolean(conversionPlan?.globalFlags?.elementorProRecommended),
    manualReview: {
      mode: manualReview.mode,
      total: manualReview.total,
      summary: manualReview.summary,
    },
    qualityScore: qualityScore
      ? {
          visualScore: qualityScore.visualScore,
          passedThreshold: qualityScore.passedThreshold,
          trustworthyVisualScore: qualityScore.trustworthyVisualScore,
          placeholderScreenshot: qualityScore.placeholderScreenshot,
          figmaSize: qualityScore.details?.figmaSize,
          wordpressSize: qualityScore.details?.wordpressSize,
        }
      : null,
    sectionVisualQa: sectionVisualQa
      ? {
          pageVisualScore: sectionVisualQa.pageVisualScore,
          failedSectionCount: sectionVisualQa.failedSectionCount,
          sectionCount: sectionVisualQa.sectionCount,
          worstSection: sectionVisualQa.worstSection,
          autoFixIterations: conversionPlan?.visualQa?.autoFixLoop?.iterationsRun ?? 0,
        }
      : null,
  };
}

/**
 * @param {object | null} plan
 * @returns {object}
 */
function summarizeWidgetUsage(plan) {
  const summary = {
    sectionCount: 0,
    primaryWidgets: {},
    renderModes: {},
    proRequiredCount: 0,
    proRootRenderedCount: 0,
  };
  if (!plan || !Array.isArray(plan.sections)) {
    return summary;
  }

  function walk(section) {
    if (!section || typeof section !== "object") return;
    summary.sectionCount += 1;
    const wp = section.widgetPlan;
    if (wp) {
      const primary = String(wp.primaryWidget || "container");
      summary.primaryWidgets[primary] = (summary.primaryWidgets[primary] || 0) + 1;
      const renderMode = String(wp.renderMode || "free_composite");
      summary.renderModes[renderMode] = (summary.renderModes[renderMode] || 0) + 1;
      if (wp.requiresPro) {
        summary.proRequiredCount += 1;
      }
      if (renderMode === "pro_widget") {
        summary.proRootRenderedCount += 1;
      }
    }
    for (const child of section.children || []) {
      walk(child);
    }
  }

  for (const section of plan.sections) {
    walk(section);
  }
  return summary;
}

module.exports = { buildAcceptanceReport, summarizeWidgetUsage };
