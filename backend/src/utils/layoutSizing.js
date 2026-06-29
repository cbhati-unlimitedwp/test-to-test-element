/**
 * Maps Figma auto-layout sizing / positioning hints to Elementor container & widget settings.
 * Relies on plugin-exported raw.layout.* (see figma-plugin exporter).
 */

const { resolveRecipeForPattern, recipeSkipsFlexItemHeuristics } = require("../ir/patternRecipes");

function isAbsoluteLayoutChild(child) {
  return String(child?.raw?.layout?.layoutPositioning || "").toUpperCase() === "ABSOLUTE";
}

function mergeElementSettings(element, patch) {
  if (!patch || typeof patch !== "object") {
    return element;
  }

  const nextSettings = { ...element.settings };
  Object.entries(patch).forEach(([key, value]) => {
    if (value === undefined) {
      delete nextSettings[key];
    } else {
      nextSettings[key] = value;
    }
  });

  return {
    ...element,
    settings: nextSettings,
  };
}

function readFigmaZIndex(node) {
  const z = Number(node?.raw?.geometry?.zIndex);
  if (!Number.isFinite(z) || z < 0 || z > 999999) {
    return undefined;
  }
  return Math.round(z);
}

function buildAbsolutePositionSettings(child) {
  const x = Math.round(Number(child.bounds?.x || 0));
  const y = Math.round(Number(child.bounds?.y || 0));
  const w = Math.round(Number(child.bounds?.width || child.styles?.width || 0));
  const h = Math.round(Number(child.bounds?.height || child.styles?.height || 0));

  const settings = {
    position: "absolute",
    _offset_orientation_h: "start",
    _offset_orientation_v: "start",
    _offset_x: { unit: "px", size: x, sizes: [] },
    _offset_y: { unit: "px", size: y, sizes: [] },
  };

  if (w > 0) {
    settings.width = { unit: "px", size: w, sizes: [] };
  }

  if (h > 0) {
    settings.min_height = h;
  }

  const zIndex = readFigmaZIndex(child);
  if (zIndex !== undefined) {
    settings.z_index = zIndex;
  }

  return settings;
}

function shouldSkipSizingHeuristics(pattern) {
  return recipeSkipsFlexItemHeuristics(resolveRecipeForPattern(pattern));
}

/**
 * Elementor flex item group is registered as `_flex` on containers/widgets.
 * @see elementor/includes/controls/groups/flex-item.php
 */
function resolveFlexItemSizingForChild(child, parentLayout, pattern) {
  const raw = child?.raw?.layout || {};
  if (String(raw.layoutPositioning || "").toUpperCase() === "ABSOLUTE") {
    return buildAbsolutePositionSettings(child);
  }

  if (!parentLayout || parentLayout.display !== "flex") {
    return {};
  }

  if (shouldSkipSizingHeuristics(pattern)) {
    return {};
  }

  const dir = parentLayout.direction;
  const lzH = String(raw.layoutSizingHorizontal || "").toUpperCase();
  const lzV = String(raw.layoutSizingVertical || "").toUpperCase();
  const layoutAlign = String(raw.layoutAlign || "").toUpperCase();
  const layoutGrow = Number(raw.layoutGrow || 0);

  const out = {};

  if (layoutAlign === "STRETCH") {
    out._flex_align_self = "stretch";
  } else if (layoutAlign === "CENTER") {
    out._flex_align_self = "center";
  } else if (layoutAlign === "MIN") {
    out._flex_align_self = "flex-start";
  } else if (layoutAlign === "MAX") {
    out._flex_align_self = "flex-end";
  }

  if (dir === "row") {
    if (lzH === "FILL") {
      // Do NOT clobber width/max_width — recipes such as
      // `withContainerPercentWidth`/`withImagePercentWidth` may have already
      // set the design's actual column proportion (e.g. 40/60). Removing them
      // here is what caused the two-column row to collapse to a single 100%
      // content column with the image pushed off-screen.
      if (layoutGrow > 0) {
        // Custom flex basis: prefer any `_inline_size` already set by the
        // recipe; just declare custom + grow. We intentionally do NOT set
        // `_flex_shrink: 0` because that forces a FILL sibling to refuse
        // to give up space, which collapses the other column to 0%.
        out._flex_size = "custom";
        out._flex_grow = layoutGrow;
      } else {
        out._flex_size = "grow";
      }
    } else if (lzH === "HUG") {
      out.width = undefined;
      out.max_width = undefined;
      out._flex_size = "none";
      const w = Math.round(Number(child.bounds?.width || child.styles?.width || 0));
      if (w > 0) {
        out.width = { unit: "px", size: w, sizes: [] };
      }
    }
  }

  if (dir === "column") {
    if (lzV === "FILL") {
      out._flex_size = layoutGrow > 0 ? "custom" : "grow";
      if (layoutGrow > 0) {
        out._flex_grow = layoutGrow;
        out._flex_shrink = 0;
      }
    } else if (lzV === "HUG") {
      out._flex_size = "none";
      const h = Math.round(Number(child.bounds?.height || child.styles?.height || 0));
      if (h > 0) {
        out.min_height = h;
      }
    }
  }

  return out;
}

function applyLayoutSizingToChildren(elements, parentNode, layout, pattern) {
  if (!Array.isArray(elements) || !Array.isArray(parentNode?.children)) {
    return elements;
  }

  if (elements.length !== parentNode.children.length) {
    return elements;
  }

  return elements.map((element, index) => {
    const child = parentNode.children[index];
    const patch = resolveFlexItemSizingForChild(child, layout, pattern);
    if (!patch || Object.keys(patch).length === 0) {
      return element;
    }
    return mergeElementSettings(element, patch);
  });
}

module.exports = {
  applyLayoutSizingToChildren,
  isAbsoluteLayoutChild,
  mergeElementSettings,
  buildAbsolutePositionSettings,
  resolveFlexItemSizingForChild,
  readFigmaZIndex,
  shouldSkipSizingHeuristics,
};
