/**
 * Phase 7: multi-frame export convention (Desktop / Tablet / Mobile).
 * When multiple tagged roots are selected, only the primary breakpoint is mapped to Elementor.
 */

const BREAKPOINT_PRIORITY = ["desktop", "tablet", "mobile"];

/**
 * @param {string} name
 * @returns {"desktop"|"tablet"|"mobile"|null}
 */
function inferBreakpointFromFrameName(name) {
  const normalized = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");

  if (!normalized) {
    return null;
  }
  if (/\bdesktop\b/.test(normalized) || normalized === "dt" || normalized === "web" || normalized === "lg") {
    return "desktop";
  }
  if (/\btablet\b/.test(normalized) || normalized === "tab" || normalized === "ipad" || normalized === "md") {
    return "tablet";
  }
  if (/\bmobile\b/.test(normalized) || /\bphone\b/.test(normalized) || normalized === "mobi" || normalized === "sm") {
    return "mobile";
  }
  return null;
}

/**
 * @param {object} node
 * @returns {"desktop"|"tablet"|"mobile"|null}
 */
function readNodeBreakpoint(node) {
  const fromField = node?.breakpoint != null ? String(node.breakpoint).toLowerCase() : "";
  if (fromField === "desktop" || fromField === "tablet" || fromField === "mobile") {
    return fromField;
  }
  return inferBreakpointFromFrameName(node?.name);
}

/**
 * @param {unknown[]} selection
 * @returns {{ primary: object[], responsive: object }}
 */
function partitionSelectionForResponsiveMapping(selection) {
  const roots = Array.isArray(selection) ? selection : [];
  const frames = roots.map((node) => ({
    id: String(node?.id || ""),
    name: String(node?.name || ""),
    breakpoint: readNodeBreakpoint(node),
    width: Number(node?.bounds?.width || node?.styles?.width || 0),
  }));

  const tagged = frames.filter((f) => f.breakpoint);
  const uniqueBreakpoints = [...new Set(tagged.map((f) => f.breakpoint))];

  if (tagged.length < 2 || uniqueBreakpoints.length < 2) {
    return {
      primary: roots,
      responsive: {
        mode: "single",
        frameCount: roots.length,
        frames,
      },
    };
  }

  let primaryBreakpoint = null;
  for (const bp of BREAKPOINT_PRIORITY) {
    if (uniqueBreakpoints.includes(bp)) {
      primaryBreakpoint = bp;
      break;
    }
  }

  const primaryIds = new Set(
    tagged.filter((f) => f.breakpoint === primaryBreakpoint).map((f) => f.id),
  );
  const primary = roots.filter((node) => primaryIds.has(String(node?.id || "")));
  const omitted = uniqueBreakpoints.filter((bp) => bp !== primaryBreakpoint);

  return {
    primary: primary.length > 0 ? primary : roots,
    responsive: {
      mode: "multi_frame_v1",
      frameCount: roots.length,
      primaryBreakpoint,
      omittedBreakpoints: omitted,
      frames,
    },
  };
}

/**
 * @param {object} responsive
 * @returns {string[]}
 */
function buildResponsiveFrameWarnings(responsive) {
  if (!responsive || responsive.mode !== "multi_frame_v1") {
    return [];
  }
  const merged = Number(responsive.mergedResponsiveContainerCount || 0);
  const gapMerged = Number(responsive.mergedGapOverrideCount || 0);
  const flexMerged = Number(responsive.mergedFlexDirectionOverrideCount || 0);
  const widthMerged = Number(responsive.mergedWidthOverrideCount || 0);
  const hideMerged = Number(responsive.mergedHideOverrideCount || 0);
  const injected = Number(responsive.alternateOnlyInjectedCount || 0);
  const omitted = Array.isArray(responsive.omittedBreakpoints) ? responsive.omittedBreakpoints : [];
  const warnings = [];
  if (merged > 0) {
    const parts = [];
    if (flexMerged > 0) {
      parts.push(`flex_direction on ${flexMerged} container(s) (row→column vs siblings)`);
    }
    if (gapMerged > 0) {
      parts.push(`gap on ${gapMerged} container(s)`);
    }
    if (widthMerged > 0) {
      parts.push(`width % on ${widthMerged} child container(s)/widgets`);
    }
    if (hideMerged > 0) {
      parts.push(`hide on ${hideMerged} layer(s) per breakpoint`);
    }
    if (injected > 0) {
      parts.push(`${injected} mobile/tablet-only layer(s) injected`);
    }
    warnings.push(
      `Multi-frame export: applied responsive ${parts.join("; ")} from tablet/mobile frames (matched by layer name).`,
    );
  }
  if (omitted.length === 0) {
    return warnings;
  }
  const primary = String(responsive.primaryBreakpoint || "desktop");
  const labels = omitted.join(", ");
  if (merged === 0) {
    warnings.push(
      `Multi-frame export: Elementor layout uses the ${primary} frame only; ${labels} frame(s) had no matching row→column pairs — review responsive layout manually.`,
    );
  } else {
    warnings.push(
      `Multi-frame export: desktop frame drives structure; ${labels} frame(s) contributed partial responsive flex overrides only.`,
    );
  }
  return warnings;
}

function compactResponsiveDiagnostics(responsive) {
  if (!responsive || typeof responsive !== "object") {
    return { mode: "single", frameCount: 0 };
  }
  return {
    mode: String(responsive.mode || "single"),
    frameCount: Number(responsive.frameCount || 0),
    primaryBreakpoint: responsive.primaryBreakpoint != null ? String(responsive.primaryBreakpoint) : undefined,
    mergedResponsiveContainerCount:
      responsive.mergedResponsiveContainerCount != null
        ? Number(responsive.mergedResponsiveContainerCount)
        : undefined,
    mergedGapOverrideCount:
      responsive.mergedGapOverrideCount != null ? Number(responsive.mergedGapOverrideCount) : undefined,
    mergedFlexDirectionOverrideCount:
      responsive.mergedFlexDirectionOverrideCount != null
        ? Number(responsive.mergedFlexDirectionOverrideCount)
        : undefined,
    mergedWidthOverrideCount:
      responsive.mergedWidthOverrideCount != null ? Number(responsive.mergedWidthOverrideCount) : undefined,
    mergedHideOverrideCount:
      responsive.mergedHideOverrideCount != null ? Number(responsive.mergedHideOverrideCount) : undefined,
    alternateOnlyInjectedCount:
      responsive.alternateOnlyInjectedCount != null ? Number(responsive.alternateOnlyInjectedCount) : undefined,
    omittedBreakpoints: Array.isArray(responsive.omittedBreakpoints) ? [...responsive.omittedBreakpoints] : undefined,
    frames: Array.isArray(responsive.frames)
      ? responsive.frames.map((f) => ({
          id: f.id,
          name: f.name,
          breakpoint: f.breakpoint,
        }))
      : undefined,
  };
}

module.exports = {
  BREAKPOINT_PRIORITY,
  inferBreakpointFromFrameName,
  readNodeBreakpoint,
  partitionSelectionForResponsiveMapping,
  buildResponsiveFrameWarnings,
  compactResponsiveDiagnostics,
};
