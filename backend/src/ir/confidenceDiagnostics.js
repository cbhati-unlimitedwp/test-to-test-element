/**
 * Aggregate IR confidence for diagnostics and import meta (Phase 5).
 */

const LOW_CONFIDENCE_ROOT_CAP = 32;
const { collectRasterSliceFallbackFromIr } = require("./rasterSliceFallback");

function walkIrConfidence(node, visitor) {
  if (!node || typeof node !== "object") {
    return;
  }
  visitor(node);
  const kids = Array.isArray(node.children) ? node.children : [];
  for (const c of kids) {
    walkIrConfidence(c, visitor);
  }
}

/**
 * @param {{ roots?: object[] }} ir
 */
function collectConfidenceDiagnostics(ir) {
  const bandCounts = { high: 0, medium: 0, low: 0 };
  const lowConfidenceNodes = [];
  let manual = 0;
  const roots = Array.isArray(ir?.roots) ? ir.roots : [];

  for (const root of roots) {
    walkIrConfidence(root, (node) => {
      const band = node?.confidence && typeof node.confidence === "object" ? String(node.confidence.band || "") : "";
      if (band === "high" || band === "medium" || band === "low") {
        bandCounts[band] += 1;
      }
      if (band === "low") {
        manual += 1;
        if (lowConfidenceNodes.length < LOW_CONFIDENCE_ROOT_CAP) {
          lowConfidenceNodes.push({
            id: String(node.id || ""),
            kind: String(node.kind || ""),
            score: Number(node.confidence?.score || 0),
            flags: Array.isArray(node.confidence?.flags) ? [...node.confidence.flags] : [],
            patternKind: node.pattern && typeof node.pattern === "object" ? String(node.pattern.kind || "") : "generic",
          });
        }
      }
    });
  }

  const lowConfidenceRoots = roots
    .filter((r) => r?.confidence?.band === "low")
    .map((r) => ({
      id: String(r.id || ""),
      score: Number(r.confidence?.score || 0),
      flags: Array.isArray(r.confidence?.flags) ? [...r.confidence.flags] : [],
    }));

  const raster = collectRasterSliceFallbackFromIr(ir);

  return {
    bandCounts,
    needsManualCount: manual,
    lowConfidenceRootCount: lowConfidenceRoots.length,
    lowConfidenceRoots,
    lowConfidenceNodes,
    rasterSliceCandidateCount: raster.rasterSliceCandidateCount,
    rasterSliceCandidateRootCount: raster.rasterSliceCandidateRootCount,
    rasterSliceCandidateRootIds: raster.rasterSliceCandidateRootIds,
  };
}

function compactConfidenceDiagnostics(diagnostics) {
  if (!diagnostics || typeof diagnostics !== "object") {
    return {
      bandCounts: { high: 0, medium: 0, low: 0 },
      needsManualCount: 0,
      lowConfidenceRootCount: 0,
    };
  }
  return {
    bandCounts: { ...(diagnostics.bandCounts || { high: 0, medium: 0, low: 0 }) },
    needsManualCount: Number(diagnostics.needsManualCount || 0),
    lowConfidenceRootCount: Number(diagnostics.lowConfidenceRootCount || 0),
    lowConfidenceRoots: Array.isArray(diagnostics.lowConfidenceRoots)
      ? diagnostics.lowConfidenceRoots.map((r) => ({ id: r.id, score: r.score }))
      : [],
    rasterSliceCandidateCount: Number(diagnostics.rasterSliceCandidateCount || 0),
    rasterSliceCandidateRootCount: Number(diagnostics.rasterSliceCandidateRootCount || 0),
  };
}

function buildConfidenceWarnings(diagnostics) {
  if (!diagnostics) {
    return [];
  }
  const warnings = [];
  const lowRoots = Number(diagnostics.lowConfidenceRootCount || 0);
  const manual = Number(diagnostics.needsManualCount || 0);

  if (lowRoots > 0) {
    warnings.push(
      `${lowRoots} top-level section(s) have low layout confidence — review structure in Elementor before publishing.`,
    );
  }
  if (manual > lowRoots) {
    warnings.push(
      `${manual} subtree(s) flagged needs_manual (low confidence); nested regions may not match Figma flex intent.`,
    );
  }
  const rasterRoots = Number(diagnostics.rasterSliceCandidateRootCount || 0);
  if (rasterRoots > 0) {
    warnings.push(
      `${rasterRoots} section(s) flagged raster_slice_candidate — consider replacing with a raster export or manual rebuild instead of flex mapping.`,
    );
  }
  return warnings;
}

/**
 * @param {object} elementorDocument
 * @param {{ irVersion?: string }} ir
 * @param {ReturnType<typeof collectConfidenceDiagnostics>} confidence
 */
const { compactDesignTokensForMeta } = require("../utils/designTokens");

const { PLANNER_MODES } = require("../planner/conversionPlanSchema");

function attachFigmaImportMeta(
  elementorDocument,
  ir,
  confidence,
  responsive,
  designTokens,
  kitGlobals,
  conversionPlan,
  extras,
) {
  const ext = extras && typeof extras === "object" ? extras : {};
  if (!elementorDocument || typeof elementorDocument !== "object") {
    return elementorDocument;
  }
  const meta = {
    irVersion: ir?.irVersion || "1.0",
    confidence: compactConfidenceDiagnostics(confidence),
  };
  const compactTokens = compactDesignTokensForMeta(designTokens);
  if (compactTokens) {
    meta.designTokens = compactTokens;
  }

  if (kitGlobals && typeof kitGlobals === "object") {
    const summary =
      kitGlobals.summary && typeof kitGlobals.summary === "object" ? kitGlobals.summary : kitGlobals;
    if (summary && (Number(summary.colorCount || 0) > 0 || Number(summary.typographyCount || 0) > 0)) {
      meta.kitGlobals = {
        colorCount: Number(summary.colorCount || 0),
        typographyCount: Number(summary.typographyCount || 0),
      };
    }
    if (kitGlobals.patch && typeof kitGlobals.patch === "object") {
      meta.kitGlobalsPatch = kitGlobals.patch;
    }
  }

  if (confidence && Number(confidence.rasterSliceCandidateRootCount || 0) > 0) {
    meta.fallback = {
      rasterSliceCandidateRootCount: Number(confidence.rasterSliceCandidateRootCount || 0),
      rasterSliceCandidateCount: Number(confidence.rasterSliceCandidateCount || 0),
    };
  }

  if (responsive && typeof responsive === "object" && responsive.mode === "multi_frame_v1") {
    meta.responsive = {
      mode: responsive.mode,
      primaryBreakpoint: responsive.primaryBreakpoint,
      omittedBreakpoints: Array.isArray(responsive.omittedBreakpoints) ? [...responsive.omittedBreakpoints] : [],
      frameCount: Number(responsive.frameCount || 0),
      mergedResponsiveContainerCount: Number(responsive.mergedResponsiveContainerCount || 0),
      mergedGapOverrideCount: Number(responsive.mergedGapOverrideCount || 0),
      mergedFlexDirectionOverrideCount: Number(responsive.mergedFlexDirectionOverrideCount || 0),
      mergedWidthOverrideCount: Number(responsive.mergedWidthOverrideCount || 0),
      mergedHideOverrideCount: Number(responsive.mergedHideOverrideCount || 0),
      alternateOnlyInjectedCount: Number(responsive.alternateOnlyInjectedCount || 0),
    };
  }

  if (conversionPlan && typeof conversionPlan === "object") {
    const { compactConversionPlanForMeta } = require("../planner/conversionPlanSchema");
    const compactPlan = compactConversionPlanForMeta(conversionPlan);
    if (compactPlan) {
      meta.conversionPlan = compactPlan;
    }
  }

  const rawMode = String(ext.plannerMode || conversionPlan?.mode || "hybrid");
  meta.plannerMode = PLANNER_MODES.includes(rawMode) ? rawMode : "hybrid";

  elementorDocument.figmaImport = meta;
  return elementorDocument;
}

module.exports = {
  collectConfidenceDiagnostics,
  compactConfidenceDiagnostics,
  buildConfidenceWarnings,
  attachFigmaImportMeta,
};
