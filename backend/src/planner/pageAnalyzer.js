/**
 * Phase 2 — page-level analyzer.
 *
 * Inspects all top-level plan sections (after Phase 1 classification) and
 * returns a page type plus cross-section context the layout planner and
 * downstream QA/training layers consume.
 *
 * Does not hardcode client names or fixed pixel layouts — it only reads
 * section-type labels, counts, and coarse geometry from the selection.
 */

const { SECTION_TYPES } = require("./sectionTypeTaxonomy");
const { isNodeRenderable } = require("./sectionSignals");

const PAGE_TYPES = Object.freeze({
  LANDING_PAGE: "landing_page",
  MARKETING_PAGE: "marketing_page",
  SERVICES_PAGE: "services_page",
  CONTENT_PAGE: "content_page",
  SINGLE_SECTION: "single_section",
  UNKNOWN: "unknown",
});

const HERO_TYPES = new Set([
  SECTION_TYPES.HERO,
  SECTION_TYPES.HERO_SPLIT,
  SECTION_TYPES.HERO_BG,
]);

const HEADER_TYPES = new Set([SECTION_TYPES.HEADER, SECTION_TYPES.NAV_BAR]);

const FOOTER_TYPES = new Set([SECTION_TYPES.FOOTER, SECTION_TYPES.FOOTER_LINKS, SECTION_TYPES.LEGAL]);

const CARD_GRID_TYPES = new Set([
  SECTION_TYPES.FEATURE_GRID,
  SECTION_TYPES.SERVICE_CARDS,
  SECTION_TYPES.ICON_CARDS,
  SECTION_TYPES.BLOG_CARDS,
  SECTION_TYPES.PRICING,
  SECTION_TYPES.TEAM,
]);

/**
 * @param {object[]} selection
 * @returns {number}
 */
function computePageWidth(selection) {
  let maxW = 0;
  for (const root of Array.isArray(selection) ? selection : []) {
    if (!isNodeRenderable(root)) continue;
    const w = Number(root?.bounds?.width || root?.styles?.width || 0);
    if (w > maxW) maxW = w;
  }
  return Math.round(maxW);
}

/**
 * @param {string[]} types
 * @param {boolean} hasHeader
 * @returns {number | null}
 */
function findFirstContentSectionIndex(types, hasHeader) {
  const start = hasHeader ? 1 : 0;
  for (let i = start; i < types.length; i += 1) {
    const t = types[i];
    if (HERO_TYPES.has(t)) return i;
    if (!HEADER_TYPES.has(t) && !FOOTER_TYPES.has(t) && t !== SECTION_TYPES.LEGAL) {
      return i;
    }
  }
  return types.length > 0 ? 0 : null;
}

/**
 * @param {object[]} sections Top-level plan sections (pre-enrichment ok).
 * @param {object[]} [selection] Reconstructed Figma selection roots.
 * @returns {{ pageType: string, pageContext: object }}
 */
function analyzePage({ sections, selection }) {
  const tops = Array.isArray(sections) ? sections : [];
  const summaries = tops.map((s, index) => ({
    index,
    sourceNodeId: String(s?.sourceNodeId || ""),
    name: String(s?.name || ""),
    pageSectionType: String(s?.pageSectionType || SECTION_TYPES.GENERIC),
    pageSectionConfidence: Number(s?.pageSectionConfidence || 0),
    strategy: String(s?.strategy || ""),
  }));

  const types = summaries.map((s) => s.pageSectionType);
  const sectionCount = summaries.length;

  const hasHeader = types.some((t) => HEADER_TYPES.has(t));
  const hasFooter = types.some((t) => FOOTER_TYPES.has(t));
  const heroSectionIndex = types.findIndex((t) => HERO_TYPES.has(t));
  const pricingCount = types.filter((t) => t === SECTION_TYPES.PRICING).length;
  const faqCount = types.filter((t) => t === SECTION_TYPES.FAQ).length;
  const formCount = types.filter((t) => t === SECTION_TYPES.FORM).length;
  const cardGridCount = types.filter((t) => CARD_GRID_TYPES.has(t)).length;
  const ctaCount = types.filter((t) => t === SECTION_TYPES.CTA).length;

  let pageType = PAGE_TYPES.UNKNOWN;

  if (sectionCount <= 1) {
    pageType = PAGE_TYPES.SINGLE_SECTION;
  } else if (
    (pricingCount >= 1 && (faqCount >= 1 || formCount >= 1)) ||
    (heroSectionIndex >= 0 && cardGridCount >= 2 && ctaCount >= 1 && sectionCount >= 6)
  ) {
    pageType = PAGE_TYPES.LANDING_PAGE;
  } else if (
    sectionCount <= 4 &&
    types.some((t) => t === SECTION_TYPES.SERVICE_CARDS || t === SECTION_TYPES.IMAGE_TEXT_SPLIT) &&
    !types.some((t) => CARD_GRID_TYPES.has(t) && t !== SECTION_TYPES.SERVICE_CARDS)
  ) {
    pageType = PAGE_TYPES.SERVICES_PAGE;
  } else if (sectionCount >= 6) {
    pageType = PAGE_TYPES.MARKETING_PAGE;
  } else if (sectionCount >= 2) {
    pageType = PAGE_TYPES.CONTENT_PAGE;
  }

  const pageWidth = computePageWidth(selection);
  const firstContentSectionIndex = findFirstContentSectionIndex(types, hasHeader);

  const pageContext = {
    sectionCount,
    pageWidth,
    hasHeader,
    hasFooter,
    heroSectionIndex: heroSectionIndex >= 0 ? heroSectionIndex : null,
    firstContentSectionIndex,
    pricingCount,
    faqCount,
    formCount,
    cardGridCount,
    ctaCount,
    sectionSummaries: summaries,
  };

  return { pageType, pageContext };
}

/**
 * Derive per-section position label used by classifiers and responsive rules.
 *
 * @param {number} sectionIndex
 * @param {object} pageContext
 * @returns {"top"|"near-top"|"middle"|"near-bottom"|"bottom"|"unknown"}
 */
function deriveSectionPosition(sectionIndex, pageContext) {
  const total = Number(pageContext?.sectionCount || 0);
  const idx = Number(sectionIndex);
  if (!Number.isFinite(idx) || total <= 0) return "unknown";
  if (idx === 0) return "top";
  const ratio = idx / Math.max(1, total - 1);
  if (ratio < 0.2) return "near-top";
  if (idx === total - 1) return "bottom";
  if (ratio > 0.8) return "near-bottom";
  return "middle";
}

module.exports = {
  PAGE_TYPES,
  analyzePage,
  deriveSectionPosition,
  computePageWidth,
};
