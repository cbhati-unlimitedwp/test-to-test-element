/**
 * Phase 9 — explicit per-section support classification for plugin / API consumers.
 *
 * Levels:
 *   supported       — editable Elementor mapping expected to work well
 *   hybrid          — mix of editable widgets + raster/SVG fallbacks
 *   manual_review   — human adjustment required before publish
 *   unsupported     — pattern not reliably convertible (maps, Lottie, etc.)
 */

const { SECTION_TYPES } = require("./sectionTypeTaxonomy");
const { mapperSupportsProWidgetRoot } = require("./elementorWidgetCatalogue");

const SUPPORT_LEVELS = Object.freeze(["supported", "hybrid", "manual_review", "unsupported"]);

const COMPONENT_CAPABILITY = Object.freeze({
  header: { coverage: "pro", notes: "Nav menu when Elementor Pro enabled" },
  nav_bar: { coverage: "pro", notes: "Nav menu when Elementor Pro enabled" },
  hero: { coverage: "hybrid", notes: "Editable copy; background may be raster" },
  hero_split: { coverage: "supported", notes: "Two-column hero" },
  hero_bg: { coverage: "hybrid", notes: "Background image + editable text" },
  text_section: { coverage: "supported", notes: "Heading + text-editor" },
  image_text_split: { coverage: "supported", notes: "Image + text columns" },
  feature_grid: { coverage: "hybrid", notes: "Icon cards; Pro icon-box optional" },
  service_cards: { coverage: "hybrid", notes: "Repeated card rows" },
  icon_cards: { coverage: "hybrid", notes: "Icon + text cards" },
  logo_strip: { coverage: "hybrid", notes: "Logo row; carousel needs Pro" },
  stats: { coverage: "pro", notes: "Counter widget when Pro enabled" },
  testimonial: { coverage: "pro", notes: "Testimonial widget" },
  testimonial_carousel: { coverage: "pro", notes: "Testimonial carousel" },
  pricing: { coverage: "pro", notes: "Price table / list" },
  faq: { coverage: "pro", notes: "Accordion / toggle / icon-list" },
  form: { coverage: "pro", notes: "Elementor form widget" },
  cta: { coverage: "hybrid", notes: "CTA block or Pro call-to-action" },
  gallery: { coverage: "pro", notes: "Gallery widget with uploaded images" },
  video_section: { coverage: "manual_review", notes: "Video embed; verify poster + URL" },
  team: { coverage: "hybrid", notes: "Team cards" },
  blog_cards: { coverage: "manual_review", notes: "Posts/loop grid not fully automated" },
  footer: { coverage: "supported", notes: "Footer links row" },
  footer_links: { coverage: "supported", notes: "Link columns" },
  legal: { coverage: "supported", notes: "Legal text block" },
  generic: { coverage: "hybrid", notes: "Generic container composite" },
});

/** Section types treated as unsupported without manual rebuild. */
const UNSUPPORTED_PAGE_TYPES = new Set([
  "video_section",
  "blog_cards",
]);

/**
 * @param {string} pageSectionType
 * @returns {object}
 */
function componentCapabilityFor(pageSectionType) {
  const key = String(pageSectionType || SECTION_TYPES.GENERIC);
  return COMPONENT_CAPABILITY[key] || COMPONENT_CAPABILITY.generic;
}

/**
 * @param {object} section Plan section (after strategy + widgetPlan set)
 * @returns {{ support: string, supportReason: string, componentCapability: object }}
 */
function classifySectionSupport(section) {
  const strategy = String(section?.strategy || "manual_review");
  const confidence = Number(section?.confidence || 0);
  const pageSectionType = String(section?.pageSectionType || SECTION_TYPES.GENERIC);
  const capability = componentCapabilityFor(pageSectionType);
  const wp = section?.widgetPlan;
  const proWidget = wp?.primaryWidget;
  const mapperReady = proWidget ? mapperSupportsProWidgetRoot(proWidget) : true;

  if (UNSUPPORTED_PAGE_TYPES.has(pageSectionType) && strategy === "manual_review") {
    return {
      support: "unsupported",
      supportReason: `${pageSectionType} is not fully automated; rebuild or simplify in Elementor.`,
      componentCapability: capability,
    };
  }

  if (strategy === "manual_review") {
    return {
      support: "manual_review",
      supportReason: section?.reason || "Low confidence or complex layout — verify in Elementor.",
      componentCapability: capability,
    };
  }

  if (strategy === "png_fallback" || strategy === "svg_fallback") {
    return {
      support: "hybrid",
      supportReason: `Section uses ${strategy} for visual parity; limited editability.`,
      componentCapability: capability,
    };
  }

  if (strategy === "hybrid") {
    return {
      support: "hybrid",
      supportReason: section?.reason || "Hybrid: editable copy with decorative raster/vector fallbacks.",
      componentCapability: capability,
    };
  }

  if (strategy === "editable_elementor") {
    if (confidence < 0.5) {
      return {
        support: "manual_review",
        supportReason: "Editable mapping with low IR confidence — spot-check layout.",
        componentCapability: capability,
      };
    }
    if (wp?.requiresPro && !wp?.proEnabled && wp?.effectiveWidget === "html") {
      return {
        support: "hybrid",
        supportReason: `Ideal widget "${proWidget}" needs Elementor Pro; HTML placeholder used.`,
        componentCapability: capability,
      };
    }
    if (wp?.requiresPro && !mapperReady) {
      return {
        support: "hybrid",
        supportReason: `Pro widget "${proWidget}" planned; mapper uses container composite.`,
        componentCapability: capability,
      };
    }
    return {
      support: "supported",
      supportReason: section?.reason || "Editable Elementor widgets mapped from Figma.",
      componentCapability: capability,
    };
  }

  return {
    support: "hybrid",
    supportReason: "Default hybrid classification.",
    componentCapability: capability,
  };
}

/**
 * Attach support fields to every section in the plan tree.
 *
 * @param {object} plan
 */
function enrichPlanSupportLevels(plan) {
  if (!plan || !Array.isArray(plan.sections)) {
    return plan;
  }

  const counts = { supported: 0, hybrid: 0, manual_review: 0, unsupported: 0 };

  function walk(section) {
    if (!section || typeof section !== "object") return;
    const classified = classifySectionSupport(section);
    section.support = classified.support;
    section.supportReason = classified.supportReason;
    section.componentCapability = classified.componentCapability;
    if (counts[classified.support] != null) {
      counts[classified.support] += 1;
    }
    for (const child of section.children || []) {
      walk(child);
    }
  }

  for (const section of plan.sections) {
    walk(section);
  }

  plan.supportSummary = {
    ...counts,
    total: Object.values(counts).reduce((sum, n) => sum + n, 0),
  };

  return plan;
}

module.exports = {
  SUPPORT_LEVELS,
  COMPONENT_CAPABILITY,
  classifySectionSupport,
  componentCapabilityFor,
  enrichPlanSupportLevels,
};
