/**
 * Phase 5 v2: suggest raster-slice fallback for subtrees that should not pretend to be high-fidelity flex.
 */

const RASTER_TRIGGER_FLAGS = new Set([
  "unsupported_pattern",
  "absolute_positioning",
  "absolute_children",
  "unknown_layout_mode",
]);

/**
 * @param {object} node
 */
function nodeHasComplexPaint(node) {
  const paint = node?.raw?.paint;
  if (!paint || typeof paint !== "object") {
    return false;
  }
  const fills = Array.isArray(paint.fills) ? paint.fills : [];
  const effects = Array.isArray(paint.effects) ? paint.effects : [];
  const hasGradient = fills.some((f) => f && String(f.type || "").toUpperCase().includes("GRADIENT"));
  const hasHeavyEffects = effects.filter((e) => e && e.visible !== false).length >= 2;
  const blend = String(node?.raw?.appearance?.blendMode || "").toUpperCase();
  const exoticBlend = blend && blend !== "NORMAL" && blend !== "PASS_THROUGH";
  return Boolean(hasGradient || hasHeavyEffects || exoticBlend);
}

/**
 * @param {"high"|"medium"|"low"} band
 * @param {string[]} flags
 * @param {object} node
 * @param {object} partialIr
 * @returns {"needs_manual"|"raster_slice_candidate"|undefined}
 */
function resolveLowConfidenceFallback(band, flags, node, partialIr) {
  if (band !== "low") {
    return undefined;
  }

  const flagList = Array.isArray(flags) ? flags : [];
  const patternKind =
    partialIr?.pattern && typeof partialIr.pattern === "object" ? String(partialIr.pattern.kind || "") : "generic";
  const childCount = Array.isArray(node?.children) ? node.children.length : 0;

  const structuralRisk =
    flagList.some((f) => RASTER_TRIGGER_FLAGS.has(f)) ||
    nodeHasComplexPaint(node) ||
    (patternKind === "generic" && childCount >= 4 && flagList.includes("inferred_layout"));

  if (structuralRisk) {
    return "raster_slice_candidate";
  }
  return "needs_manual";
}

/**
 * @param {{ roots?: object[] }} ir
 */
function collectRasterSliceFallbackFromIr(ir) {
  const nodeIds = [];
  const rootIds = [];

  function walk(node, isRoot) {
    if (!node || typeof node !== "object") {
      return;
    }
    const fallback = node?.confidence?.fallback;
    if (fallback === "raster_slice_candidate") {
      const id = String(node.id || "");
      if (id) {
        nodeIds.push(id);
        if (isRoot) {
          rootIds.push(id);
        }
      }
    }
    const kids = Array.isArray(node.children) ? node.children : [];
    for (const child of kids) {
      walk(child, false);
    }
  }

  const roots = Array.isArray(ir?.roots) ? ir.roots : [];
  for (const root of roots) {
    walk(root, true);
  }

  return {
    rasterSliceCandidateCount: nodeIds.length,
    rasterSliceCandidateRootCount: rootIds.length,
    rasterSliceCandidateNodeIds: nodeIds,
    rasterSliceCandidateRootIds: rootIds,
  };
}

module.exports = {
  resolveLowConfidenceFallback,
  collectRasterSliceFallbackFromIr,
  nodeHasComplexPaint,
};
