const {
  partitionSelectionForResponsiveMapping,
  buildResponsiveFrameWarnings,
} = require("../utils/responsiveFrames");
const { walkPlanSections } = require("./planWalk");

/**
 * @param {object} payload
 * @param {object} [diagnostics] convert result diagnostics
 * @param {object} [conversionPlan]
 * @returns {{ ok: boolean, errors: string[], warnings: string[], responsive: object, checklist: string[] }}
 */
function validateResponsiveExportReadiness(payload, diagnostics = null, conversionPlan = null) {
  const errors = [];
  const warnings = [];
  const checklist = [];

  const selection = Array.isArray(payload?.selection) ? payload.selection : [];
  const { primary, responsive } = partitionSelectionForResponsiveMapping(selection);

  const responsiveFromDiag = diagnostics?.responsive || responsive;
  const frameWarnings = buildResponsiveFrameWarnings(responsiveFromDiag);
  const diagWarnings = Array.isArray(diagnostics?.warnings) ? diagnostics.warnings : [];
  const responsiveDiagWarnings = diagWarnings.filter((w) => /multi-frame|responsive|tablet|mobile/i.test(String(w)));

  if (responsive.mode === "single") {
    return {
      ok: true,
      errors,
      warnings: ["Single-frame export — responsive merge not applicable."],
      responsive: responsiveFromDiag,
      checklist: ["N/A — only one breakpoint frame in selection."],
      primaryFrameCount: primary.length,
    };
  }

  checklist.push(`Mode: ${responsiveFromDiag.mode}`);
  checklist.push(`Primary breakpoint: ${responsiveFromDiag.primaryBreakpoint || "?"}`);
  checklist.push(`Frames: ${(responsiveFromDiag.frames || []).map((f) => `${f.name}(${f.breakpoint})`).join(", ")}`);

  const merged = Number(responsiveFromDiag.mergedResponsiveContainerCount || 0);
  if (merged > 0) {
    checklist.push(`Merged responsive overrides on ${merged} container(s).`);
  } else {
    warnings.push(
      "Multi-frame export detected but no responsive overrides merged — review tablet/mobile manually in Elementor."
    );
    checklist.push("WARN: no merged responsive overrides.");
  }

  const manualSections = walkPlanSections(conversionPlan || diagnostics?.conversionPlan || {}).filter(
    (s) => s.strategy === "manual_review" && /responsive|frame|breakpoint/i.test(String(s.reason || ""))
  );
  if (manualSections.length > 0) {
    warnings.push(
      `${manualSections.length} section(s) flagged manual_review due to responsive/frame issues — see manual-review.md.`
    );
    checklist.push(`manual_review (responsive): ${manualSections.length} section(s).`);
  }

  for (const w of [...frameWarnings, ...responsiveDiagWarnings]) {
    warnings.push(String(w));
  }

  const omitted = Array.isArray(responsiveFromDiag.omittedBreakpoints) ? responsiveFromDiag.omittedBreakpoints : [];
  if (omitted.length > 0 && merged === 0) {
    errors.push(`Omitted breakpoints [${omitted.join(", ")}] with zero merge — high risk of layout drift.`);
  }

  checklist.push("Open Elementor preview: Desktop, Tablet, Mobile.");
  checklist.push("Compare gap, column direction, and hide rules vs Figma frames.");

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    responsive: responsiveFromDiag,
    checklist,
    primaryFrameCount: primary.length,
  };
}

module.exports = { validateResponsiveExportReadiness };
