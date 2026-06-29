/**
 * When the exported frame is already phone-sized, avoid stacking hints that
 * assume a desktop-width parent (nested mobile artboards).
 */
const MOBILE_FRAME_MAX_WIDTH = 479;

function readParentLayoutWidth(node) {
  const fromStyles = Number(node?.styles?.width);
  if (Number.isFinite(fromStyles) && fromStyles > 0) {
    return fromStyles;
  }
  return Number(node?.bounds?.width || 0);
}

function shouldSkipResponsiveBreakpoints(node) {
  const width = readParentLayoutWidth(node);
  return width > 0 && width <= MOBILE_FRAME_MAX_WIDTH;
}

function readHorizontalConstraint(child) {
  const constraints = child?.raw?.layout?.constraints;
  if (!constraints || typeof constraints !== "object") {
    return null;
  }
  const value = constraints.horizontal;
  return typeof value === "string" ? value.toUpperCase() : null;
}

/**
 * Two children pinned to opposite (or center vs edge) horizontal edges in a frame
 * behave like a split row in Figma; they should still stack on Elementor mobile
 * even when both boxes are narrow (geometry-only heuristics would skip them).
 * @param {unknown[]} children
 */
function isHorizontalSplitConstraintPair(children) {
  if (!Array.isArray(children) || children.length !== 2) {
    return false;
  }

  const h0 = readHorizontalConstraint(children[0]);
  const h1 = readHorizontalConstraint(children[1]);
  if (!h0 || !h1) {
    return false;
  }

  const orderA = `${h0}|${h1}`;
  const orderB = `${h1}|${h0}`;
  const pairs = new Set(["MIN|MAX", "MAX|MIN", "MIN|CENTER", "CENTER|MIN", "MAX|CENTER", "CENTER|MAX"]);
  return pairs.has(orderA) || pairs.has(orderB);
}

/**
 * Elementor extended flex: row → column on tablet/mobile for dense or narrow layouts.
 * @param {object} node
 * @param {{ direction: string }} layout
 */
function resolveResponsiveFlexSettings(node, layout) {
  if (layout.direction !== "row" || !Array.isArray(node.children) || node.children.length < 2) {
    return {};
  }

  if (shouldSkipResponsiveBreakpoints(node)) {
    return {};
  }

  const childCount = node.children.length;
  const totalWidth = node.children.reduce((sum, child) => sum + Number(child.bounds?.width || 0), 0);
  const widthPercentages = totalWidth > 0
    ? node.children.map((child) => (Number(child.bounds?.width || 0) / totalWidth) * 100)
    : [];

  const narrowColumns = widthPercentages.filter((value) => value > 0 && value <= 28).length;
  const veryDense = childCount >= 4 || narrowColumns >= 3;
  const shouldWrap = childCount >= 3;

  if (childCount >= 3) {
    return {
      flex_wrap: shouldWrap ? "wrap" : undefined,
      flex_direction_tablet: veryDense ? "column" : undefined,
      flex_direction_mobile: "column",
    };
  }

  const splitConstraintsSuggestMobileStack = isHorizontalSplitConstraintPair(node.children);
  const allChildrenNarrow = node.children.every((child) => Number(child.bounds?.width || 0) < 140);
  if (allChildrenNarrow && !splitConstraintsSuggestMobileStack) {
    return {};
  }

  return {
    flex_direction_tablet: veryDense ? "column" : undefined,
    flex_direction_mobile: "column",
  };
}

module.exports = {
  resolveResponsiveFlexSettings,
  shouldSkipResponsiveBreakpoints,
  readParentLayoutWidth,
  isHorizontalSplitConstraintPair,
};
