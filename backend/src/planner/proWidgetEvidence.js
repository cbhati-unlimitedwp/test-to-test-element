/**
 * Evidence gates for Elementor Pro widget selection.
 * Pro widgets are only chosen when the Figma subtree provides clear signals.
 */

const { isNodeRenderable } = require("./sectionSignals");
const { collectRoleCounts, collectTextStats, detectRepeatedRow } = require("./sectionSignals");
const { SECTION_TYPES } = require("./sectionTypeTaxonomy");

const ANIMATED_HEADLINE_NAME = /\b(animat|rotat|typing|typewriter)\b/i;
const FAQ_CHEVRON_NAME = /\b(chevron|accordion|expand|collapse|plus|minus|faq)\b/i;

/**
 * @typedef {{ qualifies: boolean, confidence: number, reason: string }} EvidenceResult
 */

/**
 * @param {boolean} qualifies
 * @param {number} confidence
 * @param {string} reason
 * @returns {EvidenceResult}
 */
function result(qualifies, confidence, reason) {
  return {
    qualifies: Boolean(qualifies),
    confidence: Math.max(0, Math.min(1, Number(confidence) || 0)),
    reason: String(reason || ""),
  };
}

/**
 * @param {object | null | undefined} node
 * @returns {object[]}
 */
function renderableChildren(node) {
  return (Array.isArray(node?.children) ? node.children : []).filter(isNodeRenderable);
}

/**
 * @param {object | null | undefined} node
 * @param {(n: object) => boolean} [predicate]
 * @returns {object[]}
 */
function collectNodes(node, predicate) {
  const out = [];
  function walk(n) {
    if (!isNodeRenderable(n)) return;
    if (!predicate || predicate(n)) out.push(n);
    for (const c of renderableChildren(n)) walk(c);
  }
  walk(node);
  return out;
}

/**
 * @param {object} node
 * @returns {boolean}
 */
function nodeHasImageFill(node) {
  if (node?.image?.base64) return true;
  if (node?.semantic?.hasImageFill) return true;
  const fills = node?.styles?.fills;
  return Array.isArray(fills) && fills.some((f) => typeof f === "string" && f.length > 0);
}

/**
 * @param {object | null | undefined} node
 * @returns {EvidenceResult}
 */
function evidenceAnimatedHeadline(node) {
  if (!node) return result(false, 0, "no node");

  const named = collectNodes(node, (n) => ANIMATED_HEADLINE_NAME.test(String(n.name || "")));
  if (named.length > 0) {
    return result(true, 0.9, "layer name suggests animated headline");
  }

  const headings = collectNodes(node, (n) => {
    const role = String(n.role || n.semantic?.role || "").toLowerCase();
    const fs = Number(n.styles?.fontSize || 0);
    return role === "heading" || (role === "text" && fs >= 22);
  });

  for (const h of headings) {
    const runs = h?.raw?.text?.runs;
    if (Array.isArray(runs) && runs.length >= 2) {
      const colors = new Set(
        runs.map((r) => String(r?.fills?.[0] || r?.color || "").toLowerCase()).filter(Boolean),
      );
      if (colors.size >= 2) {
        return result(true, 0.85, "heading has multiple styled text runs");
      }
    }
    const children = renderableChildren(h);
    const textKids = children.filter((c) => typeof c.text === "string" && c.text.trim());
    if (textKids.length >= 2) {
      return result(true, 0.8, "heading composed of multiple text layers");
    }
  }

  return result(false, 0.2, "no animated headline evidence");
}

/**
 * @param {object | null | undefined} node
 * @returns {EvidenceResult}
 */
function evidenceSlides(node) {
  if (!node) return result(false, 0, "no node");

  const layout = String(node?.layout || "").toLowerCase();
  const row = layout === "horizontal" ? node : renderableChildren(node).find((c) => String(c.layout || "").toLowerCase() === "horizontal");
  if (!row) return result(false, 0.1, "no horizontal row for slides");

  const kids = renderableChildren(row);
  const imageKids = kids.filter((k) => nodeHasImageFill(k) || k?.image?.base64 || String(k.role || "").toLowerCase() === "image");
  if (imageKids.length < 2) return result(false, 0.2, "fewer than 2 slide images");

  const aspects = imageKids.map((k) => {
    const w = Number(k.bounds?.width || 1);
    const h = Number(k.bounds?.height || 1);
    return w / Math.max(1, h);
  });
  const base = aspects[0];
  const similar = aspects.filter((a) => Math.abs(a - base) / Math.max(0.01, base) <= 0.05);
  if (similar.length < 2) {
    return result(false, 0.35, "slide images lack similar aspect ratio");
  }

  const widths = imageKids.map((k) => Number(k.bounds?.width || 0));
  const mean = widths.reduce((s, v) => s + v, 0) / widths.length;
  const spread = Math.max(...widths) - Math.min(...widths);
  if (spread > mean * 0.15) {
    return result(false, 0.4, "slide widths not evenly spaced");
  }

  return result(true, 0.88, `${imageKids.length} similar-aspect images in a row`);
}

/**
 * @param {object | null | undefined} node
 * @param {object} [section]
 * @param {{ wordpressMenuSlug?: string }} [options]
 * @returns {EvidenceResult}
 */
function evidenceNavMenu(node, section, options = {}) {
  const type = String(section?.pageSectionType || "");
  if (type !== SECTION_TYPES.HEADER && type !== SECTION_TYPES.NAV_BAR && type !== SECTION_TYPES.FOOTER) {
    return result(false, 0.1, "section type is not navigation");
  }

  const menuSlug = String(options.wordpressMenuSlug || "").trim();
  if (!menuSlug) {
    return result(false, 0.15, "no WordPress menu slug configured");
  }

  const shortLabels = collectNodes(node, (n) => {
    const t = typeof n.text === "string" ? n.text.trim() : "";
    return t.length > 0 && t.length <= 24 && !t.includes("\n");
  });
  if (shortLabels.length < 3) {
    return result(false, 0.25, "fewer than 3 nav-like text labels");
  }

  return result(true, 0.9, "header/nav section with menu slug and nav labels");
}

/**
 * @param {object | null | undefined} node
 * @returns {EvidenceResult}
 */
function evidenceForm(node) {
  if (!node) return result(false, 0, "no node");

  const inputs = collectNodes(node, (n) => {
    const name = String(n.name || "").toLowerCase();
    const role = String(n.role || "").toLowerCase();
    if (/input|field|textarea|select/.test(name)) return true;
    if (role === "input") return true;
    const h = Number(n.bounds?.height || 0);
    const w = Number(n.bounds?.width || 0);
    const hasText = typeof n.text === "string" && n.text.trim().length > 0;
    return !hasText && h >= 28 && h <= 80 && w >= 120 && w <= 600;
  });

  if (inputs.length >= 1) {
    return result(true, 0.85, `${inputs.length} input-like field(s) detected`);
  }

  return result(false, 0.2, "no form field rectangles");
}

/**
 * @param {object | null | undefined} node
 * @returns {EvidenceResult}
 */
function evidenceAccordionOrToggle(node, widget) {
  const rows = collectNodes(node, (n) => {
    const name = String(n.name || "");
    return FAQ_CHEVRON_NAME.test(name) || /^q\d|question/i.test(name);
  });
  const headings = collectRoleCounts(node).headings;
  if (rows.length >= 2 || (headings >= 2 && collectTextStats(node).count >= 4)) {
    return result(true, 0.82, "FAQ-style repeated rows detected");
  }
  return result(false, 0.2, `insufficient ${widget} evidence`);
}

/**
 * @param {object | null | undefined} node
 * @returns {EvidenceResult}
 */
function evidenceGallery(node) {
  const images = collectNodes(node, (n) => nodeHasImageFill(n) || n?.image?.base64);
  if (images.length >= 4) {
    return result(true, 0.9, `${images.length} images for gallery`);
  }
  return result(false, 0.2, "fewer than 4 images");
}

/**
 * @param {object | null | undefined} node
 * @returns {EvidenceResult}
 */
function evidenceCounter(node) {
  const stats = collectTextStats(node);
  if (/\b\d{1,6}\+?\b/.test(stats.allText) && stats.count <= 4) {
    return result(true, 0.75, "numeric stat block detected");
  }
  return result(false, 0.2, "no counter evidence");
}

/**
 * @param {object | null | undefined} node
 * @returns {EvidenceResult}
 */
function evidenceCallToAction(node) {
  const counts = collectRoleCounts(node);
  if (counts.buttons >= 1 && counts.headings >= 1 && (counts.textBlocks >= 1 || counts.headings >= 2)) {
    return result(true, 0.78, "CTA block with heading and button");
  }
  return result(false, 0.25, "not a focused CTA pattern");
}

/**
 * @param {object | null | undefined} node
 * @returns {EvidenceResult}
 */
function evidenceTestimonialCarousel(node) {
  const row = detectRepeatedRow(node);
  if (row.repeated >= 2 && row.isRow) {
    const quotes = collectTextStats(node).longest;
    if (quotes && quotes.length > 40) {
      return result(true, 0.8, "repeated quote-like row");
    }
  }
  return result(false, 0.2, "no testimonial carousel evidence");
}

/**
 * @param {object | null | undefined} node
 * @param {string} widget
 * @param {object} [section]
 * @param {{ wordpressMenuSlug?: string, elementorProEnabled?: boolean }} [options]
 * @returns {EvidenceResult}
 */
function proWidgetEvidence(node, widget, section, options = {}) {
  const w = String(widget || "");
  if (!options.elementorProEnabled) {
    return result(false, 0, "Elementor Pro disabled");
  }

  switch (w) {
    case "animated-headline":
      return evidenceAnimatedHeadline(node);
    case "slides":
      return evidenceSlides(node);
    case "nav-menu":
    case "mega-menu":
      return evidenceNavMenu(node, section, options);
    case "form":
    case "login":
      return evidenceForm(node);
    case "accordion":
    case "toggle":
      return evidenceAccordionOrToggle(node, w);
    case "gallery":
    case "media-carousel":
      return evidenceGallery(node);
    case "counter":
      return evidenceCounter(node);
    case "call-to-action":
      return evidenceCallToAction(node);
    case "testimonial-carousel":
      return evidenceTestimonialCarousel(node);
    case "price-table":
    case "price-list": {
      const row = detectRepeatedRow(node);
      if (row.repeated >= 2) return result(true, 0.85, "repeated pricing columns");
      return result(false, 0.2, "no pricing row");
    }
    case "testimonial":
      return result(collectRoleCounts(node).textBlocks >= 1, 0.7, "text testimonial block");
    case "icon-box":
      return result(collectRoleCounts(node).icons >= 2, 0.75, "multiple icons");
    default:
      return result(false, 0, `no evidence rules for ${w}`);
  }
}

/**
 * Pick the best Pro widget from candidates that pass evidence (highest confidence).
 *
 * @param {string[]} proCandidates
 * @param {object | null} figmaNode
 * @param {object} section
 * @param {object} [options]
 * @returns {{ widget: string | null, evidence: EvidenceResult | null }}
 */
function pickProWidgetWithEvidence(proCandidates, figmaNode, section, options = {}) {
  let best = null;
  let bestEvidence = null;

  for (const widget of proCandidates) {
    const ev = proWidgetEvidence(figmaNode, widget, section, options);
    if (!ev.qualifies) continue;
    if (!best || ev.confidence > bestEvidence.confidence) {
      best = widget;
      bestEvidence = ev;
    }
  }

  return { widget: best, evidence: bestEvidence };
}

module.exports = {
  proWidgetEvidence,
  pickProWidgetWithEvidence,
  evidenceAnimatedHeadline,
  evidenceSlides,
  evidenceNavMenu,
  evidenceForm,
};
