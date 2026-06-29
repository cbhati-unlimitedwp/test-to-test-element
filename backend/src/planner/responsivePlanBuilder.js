/**
 * Phase 3 — responsive behavior plan per section.
 *
 * Combines geometry heuristics (`resolveResponsiveFlexSettings`) with
 * page-level section type (Phase 2) so the mapper can stack rows on mobile,
 * treat headers as hamburger candidates, etc.
 */

const { parseLayout } = require("../utils/layout");
const { resolveResponsiveFlexSettings } = require("../utils/responsiveLayout");
const { SECTION_TYPES } = require("./sectionTypeTaxonomy");

const STACK_ON_MOBILE_TYPES = new Set([
  SECTION_TYPES.HERO_SPLIT,
  SECTION_TYPES.IMAGE_TEXT_SPLIT,
  SECTION_TYPES.PRICING,
  SECTION_TYPES.FEATURE_GRID,
  SECTION_TYPES.SERVICE_CARDS,
  SECTION_TYPES.ICON_CARDS,
  SECTION_TYPES.STATS,
  SECTION_TYPES.TEAM,
  SECTION_TYPES.BLOG_CARDS,
  SECTION_TYPES.TESTIMONIAL,
  SECTION_TYPES.TESTIMONIAL_CAROUSEL,
  SECTION_TYPES.FORM,
]);

/**
 * @param {object | null | undefined} figmaNode
 * @param {{ pageSectionType?: string, pageContext?: object, responsiveDiagnostics?: object }} [options]
 * @returns {{ desktop: object, tablet: object, mobile: object }}
 */
function buildResponsivePlan(figmaNode, options = {}) {
  const pageSectionType = String(options.pageSectionType || SECTION_TYPES.GENERIC);
  const pageContext = options.pageContext && typeof options.pageContext === "object" ? options.pageContext : {};
  const responsiveDiagnostics = options.responsiveDiagnostics || {};

  const desktop = {};
  const tablet = {};
  const mobile = {};

  if (!figmaNode || typeof figmaNode !== "object") {
    return { desktop, tablet, mobile };
  }

  const layout = parseLayout(figmaNode);
  const flexHints = resolveResponsiveFlexSettings(figmaNode, layout);

  if (flexHints.flex_wrap) {
    desktop.flexWrap = "wrap";
  }
  if (flexHints.flex_direction_tablet) {
    tablet.direction = "column";
  }
  if (flexHints.flex_direction_mobile) {
    mobile.direction = "column";
  }

  if (pageSectionType === SECTION_TYPES.HEADER || pageSectionType === SECTION_TYPES.NAV_BAR) {
    mobile.menuBehavior = "hamburger";
    mobile.direction = "column";
    tablet.direction = tablet.direction || "column";
  }

  if (STACK_ON_MOBILE_TYPES.has(pageSectionType) && layout.direction === "row") {
    mobile.direction = "column";
    if (!tablet.direction) {
      const childCount = Array.isArray(figmaNode.children) ? figmaNode.children.length : 0;
      if (childCount >= 3) {
        tablet.direction = "column";
      }
    }
  }

  if (pageSectionType === SECTION_TYPES.LOGO_STRIP && layout.direction === "row") {
    mobile.direction = "column";
    tablet.flexWrap = "wrap";
  }

  if (pageSectionType === SECTION_TYPES.GALLERY) {
    mobile.direction = "column";
    tablet.flexWrap = "wrap";
  }

  if (responsiveDiagnostics.mode === "multi_frame_v1") {
    desktop.multiFrameMode = true;
  }

  if (pageContext.isFooter) {
    mobile.direction = mobile.direction || "column";
  }

  return { desktop, tablet, mobile };
}

/**
 * @param {unknown} raw
 * @returns {{ desktop: object, tablet: object, mobile: object }}
 */
function normalizeResponsivePlan(raw) {
  const rp = raw && typeof raw === "object" ? raw : {};
  const pick = (key) => (rp[key] && typeof rp[key] === "object" ? { ...rp[key] } : {});

  return {
    desktop: pick("desktop"),
    tablet: pick("tablet"),
    mobile: pick("mobile"),
  };
}

module.exports = {
  buildResponsivePlan,
  normalizeResponsivePlan,
};
