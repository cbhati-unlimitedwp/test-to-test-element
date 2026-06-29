/**
 * Phase 3 — flexible layout plan per section.
 *
 * Computes Elementor-oriented layout from Figma geometry (bounds, auto-layout,
 * padding, gaps) — never from hardcoded client dimensions. The mapper applies
 * these plans when present; otherwise it keeps its existing heuristics.
 */

const { parseLayout } = require("../utils/layout");
const { FULL_WIDTH_THRESHOLD, BOXED_MIN_WIDTH } = require("../utils/rootContainerLayout");
const { SECTION_TYPES } = require("./sectionTypeTaxonomy");
const { isNodeRenderable } = require("./sectionSignals");

const HERO_OR_HEADER = new Set([
  SECTION_TYPES.HEADER,
  SECTION_TYPES.NAV_BAR,
  SECTION_TYPES.HERO,
  SECTION_TYPES.HERO_SPLIT,
  SECTION_TYPES.HERO_BG,
]);

const TEXT_READABILITY_TYPES = new Set([
  SECTION_TYPES.TEXT_SECTION,
  SECTION_TYPES.FAQ,
  SECTION_TYPES.FORM,
  SECTION_TYPES.CTA,
]);

/**
 * @param {number} value
 * @returns {number}
 */
function roundPx(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n);
}

/**
 * @param {object | null | undefined} styles
 * @returns {{ top: number, right: number, bottom: number, left: number }}
 */
function extractPadding(styles) {
  const p = styles?.padding || {};
  return {
    top: roundPx(p.top || 0),
    right: roundPx(p.right || 0),
    bottom: roundPx(p.bottom || 0),
    left: roundPx(p.left || 0),
  };
}

/**
 * @param {object} figmaNode
 * @returns {number}
 */
function readNodeWidth(figmaNode) {
  return roundPx(Number(figmaNode?.styles?.width || figmaNode?.bounds?.width || 0));
}

/**
 * @param {object} figmaNode
 * @param {string} pageSectionType
 * @param {object} [pageContext]
 * @returns {{ containerWidth: "full"|"boxed", maxWidth: number|null }}
 */
function inferContainerWidth(figmaNode, pageSectionType, pageContext) {
  const w = readNodeWidth(figmaNode);
  const pageW = Number(pageContext?.pageWidth || 0);

  if (HERO_OR_HEADER.has(pageSectionType)) {
    if (w >= FULL_WIDTH_THRESHOLD) {
      return { containerWidth: "full", maxWidth: null };
    }
  }

  if (w >= FULL_WIDTH_THRESHOLD) {
    return { containerWidth: "full", maxWidth: null };
  }

  if (w >= BOXED_MIN_WIDTH) {
    return { containerWidth: "boxed", maxWidth: w };
  }

  if (pageW >= BOXED_MIN_WIDTH && w > 0 && w < pageW * 0.92) {
    return { containerWidth: "boxed", maxWidth: w };
  }

  return { containerWidth: "full", maxWidth: null };
}

/**
 * Widest text-bearing child width (for max-width on copy blocks).
 *
 * @param {object} figmaNode
 * @returns {number}
 */
function inferInnerContentMaxWidth(figmaNode) {
  let maxW = 0;
  function walk(n) {
    if (!isNodeRenderable(n)) return;
    const role = String(n.role || n.type || "").toLowerCase();
    if (role === "text" || role === "heading") {
      const w = Number(n?.bounds?.width || 0);
      if (w > maxW) maxW = w;
    }
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
  }
  walk(figmaNode);
  return roundPx(maxW);
}

/**
 * Row column flex-basis percentages from child bounds (not hardcoded 50/50).
 *
 * @param {object} figmaNode
 * @returns {Array<{ childSourceNodeId: string, childIndex: number, flexBasisPercent: number }>}
 */
function computeColumnRatios(figmaNode) {
  const layoutMode = String(figmaNode?.layout || "").toLowerCase();
  if (layoutMode !== "horizontal") {
    const parsed = parseLayout(figmaNode);
    if (parsed.direction !== "row") {
      return [];
    }
  }

  const kids = (Array.isArray(figmaNode?.children) ? figmaNode.children : []).filter(isNodeRenderable);
  if (kids.length < 2) {
    return [];
  }

  const totalW = kids.reduce((sum, child) => sum + Number(child?.bounds?.width || 0), 0);
  if (totalW <= 0) {
    return [];
  }

  return kids.map((child, childIndex) => {
    const w = Number(child?.bounds?.width || 0);
    const flexBasisPercent = Math.round((w / totalW) * 1000) / 10;
    return {
      childSourceNodeId: String(child.id || ""),
      childIndex,
      flexBasisPercent: flexBasisPercent > 0 ? flexBasisPercent : 0,
    };
  });
}

/**
 * Header / nav / multi-column footer rows often use space-between in Figma.
 *
 * @param {string} pageSectionType
 * @param {object} layout Parsed layout from `parseLayout`
 * @param {object} figmaNode
 * @returns {string | null}
 */
function refineJustifyForSectionType(pageSectionType, layout, figmaNode) {
  if (layout.direction !== "row") {
    return null;
  }

  if (pageSectionType === SECTION_TYPES.HEADER || pageSectionType === SECTION_TYPES.NAV_BAR) {
    const primary = String(layout.justifyContent || "");
    if (primary === "flex-start" || !primary) {
      return "space-between";
    }
  }

  if (pageSectionType === SECTION_TYPES.FOOTER || pageSectionType === SECTION_TYPES.FOOTER_LINKS) {
    const kids = (Array.isArray(figmaNode?.children) ? figmaNode.children : []).filter(isNodeRenderable);
    if (kids.length >= 3) {
      return "space-between";
    }
  }

  return null;
}

/**
 * @param {object | null | undefined} figmaNode
 * @param {{ pageSectionType?: string, pageContext?: object }} [options]
 * @returns {object}
 */
function buildLayoutPlan(figmaNode, options = {}) {
  if (!figmaNode || typeof figmaNode !== "object") {
    return emptyLayoutPlan();
  }

  const pageSectionType = String(options.pageSectionType || SECTION_TYPES.GENERIC);
  const pageContext = options.pageContext && typeof options.pageContext === "object" ? options.pageContext : {};
  const parsed = parseLayout(figmaNode);
  const widthMeta = inferContainerWidth(figmaNode, pageSectionType, pageContext);

  let minHeight = null;
  const h = roundPx(Number(figmaNode?.bounds?.height || figmaNode?.styles?.height || 0));
  if (HERO_OR_HEADER.has(pageSectionType) && h >= 400) {
    minHeight = h;
  } else if (pageSectionType === SECTION_TYPES.CTA && h >= 120 && h <= 800) {
    minHeight = h;
  }

  let contentMaxWidth = null;
  if (TEXT_READABILITY_TYPES.has(pageSectionType)) {
    const inner = inferInnerContentMaxWidth(figmaNode);
    if (inner >= 280 && inner <= 960) {
      contentMaxWidth = inner;
    }
  }

  const justifyOverride = refineJustifyForSectionType(pageSectionType, parsed, figmaNode);

  return {
    containerWidth: widthMeta.containerWidth,
    maxWidth: widthMeta.maxWidth,
    contentMaxWidth,
    direction: parsed.direction,
    justifyContent: justifyOverride || parsed.justifyContent,
    alignItems: parsed.alignItems,
    gap: roundPx(Number(parsed.gap || 0)),
    padding: extractPadding(figmaNode.styles),
    minHeight,
    flexWrap: parsed.flexWrap || null,
    columnRatios: computeColumnRatios(figmaNode),
  };
}

function emptyLayoutPlan() {
  return {
    containerWidth: "full",
    maxWidth: null,
    contentMaxWidth: null,
    direction: "column",
    justifyContent: "flex-start",
    alignItems: "stretch",
    gap: 0,
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
    minHeight: null,
    flexWrap: null,
    columnRatios: [],
  };
}

/**
 * @param {unknown} raw
 * @returns {object}
 */
function normalizeLayoutPlan(raw) {
  const lp = raw && typeof raw === "object" ? raw : {};
  const padding = lp.padding && typeof lp.padding === "object" ? lp.padding : {};
  const columnRatios = Array.isArray(lp.columnRatios)
    ? lp.columnRatios
        .filter((r) => r && typeof r === "object")
        .map((r, childIndex) => ({
          childSourceNodeId: String(r.childSourceNodeId || ""),
          childIndex: Number.isFinite(Number(r.childIndex)) ? Number(r.childIndex) : childIndex,
          flexBasisPercent: Math.max(0, Math.min(100, Number(r.flexBasisPercent || 0))),
        }))
    : [];

  const containerWidth = lp.containerWidth === "boxed" ? "boxed" : "full";

  return {
    containerWidth,
    maxWidth: lp.maxWidth != null && Number.isFinite(Number(lp.maxWidth)) ? roundPx(lp.maxWidth) : null,
    contentMaxWidth:
      lp.contentMaxWidth != null && Number.isFinite(Number(lp.contentMaxWidth))
        ? roundPx(lp.contentMaxWidth)
        : null,
    direction: lp.direction === "row" ? "row" : "column",
    justifyContent: String(lp.justifyContent || "flex-start"),
    alignItems: String(lp.alignItems || "stretch"),
    gap: roundPx(Number(lp.gap || 0)),
    padding: {
      top: roundPx(padding.top || 0),
      right: roundPx(padding.right || 0),
      bottom: roundPx(padding.bottom || 0),
      left: roundPx(padding.left || 0),
    },
    minHeight: lp.minHeight != null && Number.isFinite(Number(lp.minHeight)) ? roundPx(lp.minHeight) : null,
    flexWrap: lp.flexWrap === "wrap" ? "wrap" : null,
    columnRatios,
  };
}

module.exports = {
  buildLayoutPlan,
  normalizeLayoutPlan,
  computeColumnRatios,
  emptyLayoutPlan,
};
