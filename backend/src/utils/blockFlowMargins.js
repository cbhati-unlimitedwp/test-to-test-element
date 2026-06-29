/**
 * Phase 3: infer vertical block-flow margins from absolute child geometry when auto-layout gap is missing.
 */

/**
 * @param {object[]} children Figma nodes with bounds
 * @returns {Map<string, { unit: string, top: number, right: string, bottom: string, left: string, isLinked: boolean }>}
 */
function computeVerticalBlockFlowMargins(children) {
  const margins = new Map();
  if (!Array.isArray(children) || children.length < 2) {
    return margins;
  }

  const withBounds = children.filter((c) => c?.bounds && Number.isFinite(c.bounds.y));
  if (withBounds.length < 2) {
    return margins;
  }

  withBounds.sort((a, b) => Number(a.bounds.y) - Number(b.bounds.y));

  for (let i = 1; i < withBounds.length; i += 1) {
    const prev = withBounds[i - 1];
    const curr = withBounds[i];
    const prevBottom = Number(prev.bounds.y) + Number(prev.bounds.height || 0);
    const gap = Number(curr.bounds.y) - prevBottom;
    if (gap > 1 && gap < 400) {
      const id = String(curr.id || "");
      if (id) {
        margins.set(id, {
          unit: "px",
          top: Math.round(gap),
          right: "",
          bottom: "",
          left: "",
          isLinked: false,
        });
      }
    }
  }

  return margins;
}

/**
 * @param {string} layout
 * @param {object} parentNode
 */
function shouldApplyBlockFlowMargins(layout, parentNode) {
  if (layout !== "vertical" && String(parentNode?.layout || "").toLowerCase() !== "vertical") {
    return false;
  }
  const rawMode = String(parentNode?.raw?.layout?.layoutMode || "").toUpperCase();
  if (rawMode === "VERTICAL" && Number(parentNode?.styles?.itemSpacing || 0) > 0) {
    return false;
  }
  const kids = Array.isArray(parentNode?.children) ? parentNode.children : [];
  const absoluteCount = kids.filter(
    (c) => String(c?.raw?.layout?.layoutPositioning || "").toUpperCase() === "ABSOLUTE",
  ).length;
  return absoluteCount >= Math.max(1, Math.floor(kids.length * 0.34));
}

/**
 * @param {object} element Elementor element (widget)
 * @param {Map<string, object>} marginByNodeId
 * @param {string} figmaNodeId
 */
function mergeBlockFlowMarginIntoSettings(element, marginByNodeId, figmaNodeId) {
  if (!element?.settings || element.elType !== "widget") {
    return element;
  }
  const margin = marginByNodeId.get(String(figmaNodeId || ""));
  if (!margin) {
    return element;
  }
  return {
    ...element,
    settings: {
      ...element.settings,
      margin,
    },
  };
}

module.exports = {
  computeVerticalBlockFlowMargins,
  shouldApplyBlockFlowMargins,
  mergeBlockFlowMarginIntoSettings,
};
