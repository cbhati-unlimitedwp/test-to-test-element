/**
 * Apply Phase 3 `layoutPlan` / `responsivePlan` fields to Elementor container settings.
 */

/**
 * @param {object} settings
 * @param {object | null | undefined} layoutPlan
 * @param {{ skipAlignment?: boolean }} [options]
 * @returns {object}
 */
function applyLayoutPlanToSettings(settings, layoutPlan, options = {}) {
  if (!layoutPlan || typeof layoutPlan !== "object") {
    return settings;
  }

  const out = { ...settings };
  const skipAlignment = Boolean(options.skipAlignment);

  if (layoutPlan.direction === "row" || layoutPlan.direction === "column") {
    out.flex_direction = layoutPlan.direction;
  }

  if (!skipAlignment) {
    if (layoutPlan.justifyContent) {
      out.justify_content = layoutPlan.justifyContent;
    }
    if (layoutPlan.alignItems) {
      out.align_items = layoutPlan.alignItems;
    }
  }

  if (Number.isFinite(Number(layoutPlan.gap))) {
    out.gap = String(layoutPlan.gap);
  }

  if (layoutPlan.padding && typeof layoutPlan.padding === "object") {
    out.padding = {
      unit: "px",
      top: String(layoutPlan.padding.top ?? ""),
      right: String(layoutPlan.padding.right ?? ""),
      bottom: String(layoutPlan.padding.bottom ?? ""),
      left: String(layoutPlan.padding.left ?? ""),
      isLinked: false,
    };
  }

  if (layoutPlan.flexWrap === "wrap") {
    out.flex_wrap = "wrap";
  }

  if (layoutPlan.containerWidth === "boxed" && layoutPlan.maxWidth != null) {
    out.content_width = "boxed";
    out.width = { unit: "px", size: layoutPlan.maxWidth, sizes: [] };
  } else if (layoutPlan.containerWidth === "full") {
    out.content_width = "full";
  }

  if (layoutPlan.minHeight != null && layoutPlan.minHeight > 0) {
    out.min_height = layoutPlan.minHeight;
  }

  if (layoutPlan.contentMaxWidth != null && layoutPlan.contentMaxWidth > 0) {
    out.width = { unit: "px", size: layoutPlan.contentMaxWidth, sizes: [] };
    if (!out.content_width) {
      out.content_width = "boxed";
    }
  }

  return out;
}

/**
 * @param {object} settings
 * @param {object | null | undefined} responsivePlan
 * @returns {object}
 */
function applyResponsivePlanToSettings(settings, responsivePlan) {
  if (!responsivePlan || typeof responsivePlan !== "object") {
    return settings;
  }

  const out = { ...settings };
  const tablet = responsivePlan.tablet && typeof responsivePlan.tablet === "object" ? responsivePlan.tablet : {};
  const mobile = responsivePlan.mobile && typeof responsivePlan.mobile === "object" ? responsivePlan.mobile : {};
  const desktop = responsivePlan.desktop && typeof responsivePlan.desktop === "object" ? responsivePlan.desktop : {};

  if (desktop.flexWrap === "wrap") {
    out.flex_wrap = "wrap";
  }
  if (tablet.flexWrap === "wrap") {
    out.flex_wrap = "wrap";
  }

  if (tablet.direction === "column") {
    out.flex_direction_tablet = "column";
  }
  if (mobile.direction === "column") {
    out.flex_direction_mobile = "column";
  }

  return out;
}

/**
 * @param {object[]} elements
 * @param {object} node Figma node (row parent)
 * @param {Array<{ childIndex: number, flexBasisPercent: number }>} columnRatios
 * @param {function} withContainerPercentWidth
 * @param {function} withImagePercentWidth
 * @param {function} isAbsoluteLayoutChild
 * @returns {object[] | null}
 */
function applyColumnRatiosFromPlan(
  elements,
  node,
  columnRatios,
  withContainerPercentWidth,
  withImagePercentWidth,
  isAbsoluteLayoutChild,
) {
  if (!Array.isArray(columnRatios) || columnRatios.length !== elements.length) {
    return null;
  }

  const children = Array.isArray(node?.children) ? node.children : [];
  if (children.length !== elements.length) {
    return null;
  }

  return elements.map((element, index) => {
    const child = children[index];
    if (isAbsoluteLayoutChild(child)) {
      return element;
    }
    const ratioEntry =
      columnRatios.find((r) => r.childIndex === index) ||
      columnRatios.find((r) => String(r.childSourceNodeId || "") === String(child?.id || "")) ||
      columnRatios[index];
    const pct = Number(ratioEntry?.flexBasisPercent || 0);
    if (pct <= 0) {
      return element;
    }

    if (element.elType === "container") {
      return withContainerPercentWidth(element, pct);
    }
    if (element.elType === "widget" && (element.widgetType === "image" || element.widgetType === "video")) {
      return withImagePercentWidth(element, pct, child);
    }
    return element;
  });
}

module.exports = {
  applyLayoutPlanToSettings,
  applyResponsivePlanToSettings,
  applyColumnRatiosFromPlan,
};
