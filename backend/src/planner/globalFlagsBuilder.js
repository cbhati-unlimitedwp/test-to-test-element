/**
 * Phase 4 — page-level global flags (sticky header, full-width hero, etc.)
 */

const { SECTION_TYPES } = require("./sectionTypeTaxonomy");
const { isWideShortBar } = require("./sectionSignals");

/**
 * @param {object} plan Conversion plan with sections + pageContext
 * @param {object[]} selection
 * @returns {object}
 */
function buildGlobalFlags(plan, selection) {
  const sections = Array.isArray(plan?.sections) ? plan.sections : [];
  const pageContext = plan?.pageContext && typeof plan.pageContext === "object" ? plan.pageContext : {};

  let stickyHeaderSectionId = null;
  let heroFullBleed = false;
  let hasFooter = Boolean(pageContext.hasFooter);

  for (let i = 0; i < sections.length; i += 1) {
    const s = sections[i];
    const type = String(s.pageSectionType || "");
    if ((type === SECTION_TYPES.HEADER || type === SECTION_TYPES.NAV_BAR) && i === 0) {
      stickyHeaderSectionId = String(s.sourceNodeId || "");
    }
    if (HERO_TYPES.has(type) && i <= 1) {
      const lp = s.layoutPlan;
      if (!lp || lp.containerWidth === "full" || lp.maxWidth == null) {
        heroFullBleed = true;
      }
    }
    if (FOOTER_TYPES.has(type)) {
      hasFooter = true;
    }
  }

  const headerSection = sections.find(
    (s) => s.pageSectionType === SECTION_TYPES.HEADER || s.pageSectionType === SECTION_TYPES.NAV_BAR,
  );
  const headerNode = headerSection
    ? findRootNode(selection, headerSection.sourceNodeId)
    : null;
  const stickyHeader =
    Boolean(stickyHeaderSectionId) &&
    (isWideShortBar(headerNode) || String(headerSection?.layoutPlan?.direction || "") === "row");

  const ctaNearBottom = sections.some(
    (s, idx) =>
      s.pageSectionType === SECTION_TYPES.CTA &&
      (idx >= sections.length - 2 || pageContext.sectionCount - idx <= 2),
  );

  // Phase F1: when a header exists AND global templates are explicitly enabled
  // for this run (via env), the WP importer will create the `figma-primary`
  // nav menu. The mapper uses this slug to emit a real Elementor nav-menu
  // widget instead of fallback text. Default off so existing snapshots / tests
  // stay stable; turn on with FIGMA_WORDPRESS_NAV_MENU_SLUG=figma-primary or
  // FIGMA_GLOBAL_TEMPLATES=1.
  const envSlug = String(process.env.FIGMA_WORDPRESS_NAV_MENU_SLUG || "").trim();
  const globalsEnabled = process.env.FIGMA_GLOBAL_TEMPLATES === "1";
  const wordpressMenuSlug =
    headerSection && (envSlug || globalsEnabled)
      ? envSlug || "figma-primary"
      : null;

  const result = {
    version: "1.0",
    stickyHeader,
    stickyHeaderSectionId: stickyHeader ? stickyHeaderSectionId : null,
    fullWidthHero: heroFullBleed,
    hasFooter,
    prominentFooterCta: ctaNearBottom,
    elementorProRecommended: sections.some((s) => s.widgetPlan?.requiresPro && !plan.elementorProEnabled),
    menuBehavior:
      headerSection?.responsivePlan?.mobile?.menuBehavior === "hamburger" ? "hamburger" : "inline",
  };
  if (wordpressMenuSlug) {
    result.wordpressMenuSlug = wordpressMenuSlug;
  }
  return result;
}

const HERO_TYPES = new Set([SECTION_TYPES.HERO, SECTION_TYPES.HERO_SPLIT, SECTION_TYPES.HERO_BG]);
const FOOTER_TYPES = new Set([SECTION_TYPES.FOOTER, SECTION_TYPES.FOOTER_LINKS, SECTION_TYPES.LEGAL]);

/**
 * @param {object[]} selection
 * @param {string} nodeId
 */
function findRootNode(selection, nodeId) {
  const target = String(nodeId || "");
  for (const root of Array.isArray(selection) ? selection : []) {
    if (String(root.id || "") === target) return root;
    function walk(n) {
      if (!n) return null;
      if (String(n.id || "") === target) return n;
      for (const c of n.children || []) {
        const h = walk(c);
        if (h) return h;
      }
      return null;
    }
    const hit = walk(root);
    if (hit) return hit;
  }
  return null;
}

/**
 * @param {unknown} raw
 */
function normalizeGlobalFlags(raw) {
  const g = raw && typeof raw === "object" ? raw : {};
  const result = {
    version: "1.0",
    stickyHeader: Boolean(g.stickyHeader),
    stickyHeaderSectionId: g.stickyHeaderSectionId != null ? String(g.stickyHeaderSectionId) : null,
    fullWidthHero: Boolean(g.fullWidthHero),
    hasFooter: Boolean(g.hasFooter),
    prominentFooterCta: Boolean(g.prominentFooterCta),
    elementorProRecommended: Boolean(g.elementorProRecommended),
    menuBehavior: g.menuBehavior === "hamburger" ? "hamburger" : "inline",
  };
  if (g.wordpressMenuSlug != null && String(g.wordpressMenuSlug).trim() !== "") {
    result.wordpressMenuSlug = String(g.wordpressMenuSlug);
  }
  return result;
}

module.exports = {
  buildGlobalFlags,
  normalizeGlobalFlags,
};
