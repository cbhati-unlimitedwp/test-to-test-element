function readRawLayoutWrap(node) {
  const wrap = String(node?.raw?.layout?.layoutWrap || "").toUpperCase();
  return wrap === "WRAP" ? "wrap" : null;
}

function parseLayout(node) {
  const layoutMode = node.layout || "none";
  const primaryAxisAlign = String(node.styles?.primaryAxisAlignItems || "").toUpperCase();
  const counterAxisAlign = String(node.styles?.counterAxisAlignItems || "").toUpperCase();
  const padding = node.styles?.padding || {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  };
  const flexWrap = readRawLayoutWrap(node);

  if (layoutMode === "horizontal") {
    return {
      display: "flex",
      direction: "row",
      gap: node.styles?.itemSpacing || 0,
      padding,
      justifyContent: mapPrimaryAxisAlign(primaryAxisAlign, "flex-start"),
      alignItems: mapCounterAxisAlign(counterAxisAlign, "center"),
      flexWrap,
    };
  }

  if (layoutMode === "vertical") {
    return {
      display: "flex",
      direction: "column",
      gap: node.styles?.itemSpacing || 0,
      padding,
      justifyContent: mapPrimaryAxisAlign(primaryAxisAlign, "flex-start"),
      alignItems: mapCounterAxisAlign(counterAxisAlign, "flex-start"),
      flexWrap,
    };
  }

  const inferredDirection = inferDirectionFromChildren(node.children || []);
  if (inferredDirection) {
    return {
      display: "flex",
      direction: inferredDirection,
      gap: inferGap(node.children || [], inferredDirection),
      padding,
      justifyContent: "flex-start",
      alignItems: inferredDirection === "row" ? "stretch" : "flex-start",
      flexWrap,
    };
  }

  return {
    display: "block",
    direction: "column",
    gap: 0,
    padding,
    justifyContent: "flex-start",
    alignItems: "stretch",
    flexWrap,
  };
}

function mapPrimaryAxisAlign(value, fallback) {
  if (value === "CENTER") {
    return "center";
  }
  if (value === "MAX") {
    return "flex-end";
  }
  if (value === "SPACE_BETWEEN") {
    return "space-between";
  }
  if (value === "MIN") {
    return "flex-start";
  }

  return fallback;
}

function mapCounterAxisAlign(value, fallback) {
  if (value === "CENTER") {
    return "center";
  }
  if (value === "MAX") {
    return "flex-end";
  }
  if (value === "MIN") {
    return "flex-start";
  }

  return fallback;
}

function inferDirectionFromChildren(children) {
  if (!Array.isArray(children) || children.length < 2) {
    return null;
  }

  const visibleChildren = children.filter((child) => child.bounds);
  if (visibleChildren.length < 2) {
    return null;
  }

  const xs = visibleChildren.map((child) => child.bounds.x);
  const ys = visibleChildren.map((child) => child.bounds.y);
  const widths = visibleChildren.map((child) => child.bounds.width);
  const heights = visibleChildren.map((child) => child.bounds.height);
  const horizontalSpread = Math.max(...xs) - Math.min(...xs);
  const verticalSpread = Math.max(...ys) - Math.min(...ys);
  const avgWidth = widths.reduce((sum, value) => sum + value, 0) / widths.length;
  const avgHeight = heights.reduce((sum, value) => sum + value, 0) / heights.length;

  if (horizontalSpread > avgWidth * 0.5 && verticalSpread < avgHeight * 0.7) {
    return "row";
  }

  if (verticalSpread > avgHeight * 0.5) {
    return "column";
  }

  return null;
}

function inferGap(children, direction) {
  if (!Array.isArray(children) || children.length < 2) {
    return 0;
  }

  const ordered = [...children]
    .filter((child) => child.bounds)
    .sort((left, right) => direction === "row" ? left.bounds.x - right.bounds.x : left.bounds.y - right.bounds.y);

  let gap = Number.POSITIVE_INFINITY;

  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    const nextGap = direction === "row"
      ? current.bounds.x - (previous.bounds.x + previous.bounds.width)
      : current.bounds.y - (previous.bounds.y + previous.bounds.height);

    if (nextGap >= 0) {
      gap = Math.min(gap, nextGap);
    }
  }

  return Number.isFinite(gap) ? gap : 0;
}

module.exports = {
  parseLayout,
};
