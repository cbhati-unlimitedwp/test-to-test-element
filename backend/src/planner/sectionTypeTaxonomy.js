/**
 * Page-level section type taxonomy (Phase 1 of the AI planning system).
 *
 * This file is the single source of truth for the rich, semantic section
 * types the planner can emit. The mapper and the Elementor widget selector
 * (Phase 4) read this list to decide which widgets to use.
 *
 * Design principles:
 *   - Each type captures a *recognisable* design pattern, not a hardcoded
 *     dimension. The classifier decides based on geometry / content / context,
 *     not on width × height numbers for a specific client.
 *   - Types are stable strings. New types may be added; existing ones must not
 *     change name without a migration in `conversionPlanSchema.js`.
 *   - The list is intentionally larger than the current planner uses today.
 *     Phase 1 wires in classification; later phases consume more types.
 *   - "generic" stays as the always-safe fallback so the planner never crashes
 *     on an unrecognised section.
 */

/**
 * @typedef {(
 *   | "header"
 *   | "nav_bar"
 *   | "hero"
 *   | "hero_split"
 *   | "hero_bg"
 *   | "text_section"
 *   | "image_text_split"
 *   | "feature_grid"
 *   | "service_cards"
 *   | "icon_cards"
 *   | "logo_strip"
 *   | "stats"
 *   | "testimonial"
 *   | "testimonial_carousel"
 *   | "pricing"
 *   | "faq"
 *   | "form"
 *   | "cta"
 *   | "gallery"
 *   | "video_section"
 *   | "team"
 *   | "blog_cards"
 *   | "footer"
 *   | "footer_links"
 *   | "legal"
 *   | "generic"
 * )} SectionType
 */

const SECTION_TYPES = Object.freeze({
  HEADER: "header",
  NAV_BAR: "nav_bar",
  HERO: "hero",
  HERO_SPLIT: "hero_split",
  HERO_BG: "hero_bg",
  TEXT_SECTION: "text_section",
  IMAGE_TEXT_SPLIT: "image_text_split",
  FEATURE_GRID: "feature_grid",
  SERVICE_CARDS: "service_cards",
  ICON_CARDS: "icon_cards",
  LOGO_STRIP: "logo_strip",
  STATS: "stats",
  TESTIMONIAL: "testimonial",
  TESTIMONIAL_CAROUSEL: "testimonial_carousel",
  PRICING: "pricing",
  FAQ: "faq",
  FORM: "form",
  CTA: "cta",
  GALLERY: "gallery",
  VIDEO_SECTION: "video_section",
  TEAM: "team",
  BLOG_CARDS: "blog_cards",
  FOOTER: "footer",
  FOOTER_LINKS: "footer_links",
  LEGAL: "legal",
  GENERIC: "generic",
});

const ALL_SECTION_TYPES = Object.freeze(Object.values(SECTION_TYPES));

/**
 * Descriptors that downstream phases use to render the right Elementor / Pro
 * widget for each type. `requiresPro` is informational — Phase 4 will use it
 * to gate Pro-only choices when `elementorProEnabled === false`.
 *
 * Keys are sectionType strings. Values:
 *   - `freeWidgets`: Elementor Free widgets that can render the type acceptably.
 *   - `proCandidates`: Pro widgets considered only when `proWidgetEvidence` qualifies.
 *   - `proWidgets`: Legacy alias — same as proCandidates when set; empty when free-first.
 *   - `fallback`:    Last-resort strategy if both free and pro routing fail.
 */
const SECTION_TYPE_HINTS = Object.freeze({
  header: {
    freeWidgets: ["container", "image", "button", "heading", "text-editor"],
    proCandidates: ["nav-menu", "mega-menu"],
    proWidgets: [],
    fallback: "manual_review",
  },
  nav_bar: {
    freeWidgets: ["container", "button", "heading", "text-editor"],
    proCandidates: ["nav-menu", "mega-menu"],
    proWidgets: [],
    fallback: "manual_review",
  },
  hero: {
    freeWidgets: ["container", "heading", "text-editor", "button", "image"],
    proCandidates: ["slides", "animated-headline"],
    proWidgets: [],
    fallback: "hybrid",
  },
  hero_split: {
    freeWidgets: ["container", "heading", "text-editor", "button", "image"],
    proCandidates: ["animated-headline"],
    proWidgets: [],
    fallback: "hybrid",
  },
  hero_bg: {
    freeWidgets: ["container", "heading", "text-editor", "button", "image"],
    proCandidates: ["slides", "lottie"],
    proWidgets: [],
    fallback: "hybrid",
  },
  text_section: {
    freeWidgets: ["container", "heading", "text-editor"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  image_text_split: {
    freeWidgets: ["container", "heading", "text-editor", "image", "button"],
    proWidgets: [],
    fallback: "hybrid",
  },
  feature_grid: {
    freeWidgets: ["container", "icon", "heading", "text-editor"],
    proCandidates: ["icon-box", "flip-box"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  service_cards: {
    freeWidgets: ["container", "image", "heading", "text-editor", "button"],
    proCandidates: ["flip-box"],
    proWidgets: [],
    fallback: "hybrid",
  },
  icon_cards: {
    freeWidgets: ["container", "icon", "heading", "text-editor"],
    proCandidates: ["icon-box"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  logo_strip: {
    freeWidgets: ["container", "image"],
    proCandidates: ["media-carousel"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  stats: {
    freeWidgets: ["container", "heading", "text-editor"],
    proCandidates: ["counter"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  testimonial: {
    freeWidgets: ["container", "heading", "text-editor", "image"],
    proCandidates: ["testimonial", "reviews"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  testimonial_carousel: {
    freeWidgets: ["container", "heading", "text-editor", "image"],
    proCandidates: ["testimonial-carousel", "reviews"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  pricing: {
    freeWidgets: ["container", "heading", "text-editor", "button"],
    proCandidates: ["price-table", "price-list"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  faq: {
    freeWidgets: ["container", "heading", "text-editor"],
    proCandidates: ["accordion", "toggle", "icon-list"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  form: {
    freeWidgets: ["html", "shortcode"],
    proCandidates: ["form", "login"],
    proWidgets: [],
    fallback: "manual_review",
  },
  cta: {
    freeWidgets: ["container", "heading", "text-editor", "button"],
    proCandidates: ["call-to-action"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  gallery: {
    freeWidgets: ["container", "image"],
    proCandidates: ["gallery", "media-carousel"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  video_section: {
    freeWidgets: ["container", "video", "heading", "text-editor"],
    proCandidates: ["lottie"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  team: {
    freeWidgets: ["container", "image", "heading", "text-editor"],
    proCandidates: ["testimonial"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  blog_cards: {
    freeWidgets: ["container", "image", "heading", "text-editor", "button"],
    proCandidates: ["posts", "loop-grid"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  footer: {
    freeWidgets: ["container", "heading", "text-editor", "icon-list", "image", "button"],
    proCandidates: ["nav-menu", "social-icons"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  footer_links: {
    freeWidgets: ["container", "icon-list", "text-editor"],
    proCandidates: ["nav-menu"],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  legal: {
    freeWidgets: ["container", "text-editor"],
    proCandidates: [],
    proWidgets: [],
    fallback: "editable_elementor",
  },
  generic: {
    freeWidgets: ["container", "heading", "text-editor", "image", "button"],
    proCandidates: [],
    proWidgets: [],
    fallback: "editable_elementor",
  },
});

/**
 * @param {string} sectionType
 * @returns {boolean}
 */
function isKnownSectionType(sectionType) {
  return Object.prototype.hasOwnProperty.call(SECTION_TYPE_HINTS, String(sectionType || ""));
}

/**
 * @param {string} sectionType
 * @returns {{ freeWidgets: string[], proCandidates: string[], proWidgets: string[], fallback: string }}
 */
function hintsForSectionType(sectionType) {
  const key = String(sectionType || "");
  const raw = SECTION_TYPE_HINTS[key] || SECTION_TYPE_HINTS.generic;
  const proCandidates = Array.isArray(raw.proCandidates)
    ? raw.proCandidates
    : Array.isArray(raw.proWidgets)
      ? raw.proWidgets
      : [];
  const proWidgets = Array.isArray(raw.proWidgets) && raw.proWidgets.length > 0 ? raw.proWidgets : proCandidates;
  return {
    ...raw,
    proCandidates,
    proWidgets,
  };
}

/**
 * @param {string} sectionType
 * @returns {string[]}
 */
function proCandidatesForSectionType(sectionType) {
  return hintsForSectionType(sectionType).proCandidates;
}

module.exports = {
  SECTION_TYPES,
  ALL_SECTION_TYPES,
  SECTION_TYPE_HINTS,
  isKnownSectionType,
  hintsForSectionType,
  proCandidatesForSectionType,
};
