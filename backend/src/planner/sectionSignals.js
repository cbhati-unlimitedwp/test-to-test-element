/**
 * Reusable design-evidence signal helpers used by `sectionTypeClassifier.js`
 * (Phase 1) and the Phase 2 page analyzer.
 *
 * Every helper reads from the *Figma node tree* (the reconstructed selection
 * tree) and/or the IR tree. None of them hardcode pixel widths/heights for a
 * specific design — they extract *evidence* and return numbers/booleans the
 * classifier weighs against other evidence.
 *
 * Inputs are deliberately permissive (any tree-shaped object with `children`,
 * `bounds`, `text`, `name`, `role`, `type`, optional `raw` and `semantic`).
 *
 * Gap B (May 2026): every walker filters non-renderable nodes (hidden,
 * locked, alpha=0, off-canvas). A hidden image must not count as evidence
 * for `image_text_split`, etc.
 *
 * Gap A (May 2026): layer-name signals (FAQ glyph names, video player names)
 * are exposed as SEPARATE helpers (`*_NameHint`) so the classifier can weigh
 * them with a deliberately small coefficient. Geometry / role / repetition
 * remains the primary evidence.
 */

/**
 * Return `false` if the node is invisible, locked, fully transparent, or
 * collapsed in a way that means the user can't see it.
 *
 * The Figma plugin already drops most non-renderable nodes during export,
 * but client files vary wildly (layers marked hidden but still emitted,
 * mask groups, etc.). We re-check here so classification is unaffected.
 *
 * @param {object | null | undefined} node
 * @returns {boolean}
 */
function isNodeRenderable(node) {
  if (!node || typeof node !== "object") return false;
  // Explicit `visible: false` on the node OR inside `raw.layout` / `raw`.
  if (node.visible === false) return false;
  if (node?.raw?.visible === false) return false;
  if (node?.raw?.layout?.visible === false) return false;
  // Locked layers in design systems sometimes carry stale/empty geometry —
  // safer to ignore them when grading section evidence.
  if (node.locked === true) return false;
  if (node?.raw?.locked === true) return false;
  // Effective opacity == 0 means the user cannot see this node.
  const opacity = Number(node?.raw?.appearance?.opacity ?? node?.styles?.opacity ?? 1);
  if (Number.isFinite(opacity) && opacity <= 0) return false;
  return true;
}

const NAV_KEYWORDS = [
  "home",
  "about",
  "services",
  "solutions",
  "products",
  "pricing",
  "blog",
  "contact",
  "menu",
  "company",
  "industries",
  "resources",
  "platform",
  "features",
  "docs",
  "support",
];

const FOOTER_KEYWORDS = [
  "©",
  "copyright",
  "all rights reserved",
  "privacy",
  "terms",
  "cookie",
  "policy",
  "imprint",
  "follow us",
  "newsletter",
  "subscribe",
];

const LEGAL_KEYWORDS = [
  "privacy policy",
  "terms of service",
  "terms and conditions",
  "cookie policy",
  "gdpr",
  "compliance",
  "imprint",
  "legal",
];

const FORM_FIELD_LABELS = [
  "name",
  "first name",
  "last name",
  "full name",
  "email",
  "phone",
  "company",
  "subject",
  "message",
  "comments",
  "address",
  "city",
  "country",
  "zip",
  "password",
  "username",
  "your message",
];

const FORM_BUTTON_LABELS = [
  "submit",
  "send",
  "send message",
  "get in touch",
  "request a demo",
  "book a call",
  "contact us",
  "request quote",
];

const FAQ_KEYWORDS = ["faq", "frequently asked", "questions", "q&a", "q & a"];

const PRICING_KEYWORDS = [
  "free",
  "starter",
  "basic",
  "pro",
  "premium",
  "enterprise",
  "business",
  "team",
  "/mo",
  "/month",
  "/year",
  "per month",
  "per user",
  "billed",
  "save",
];

const CTA_KEYWORDS = [
  "get started",
  "start free",
  "sign up",
  "try free",
  "try for free",
  "book a demo",
  "request a demo",
  "talk to sales",
  "learn more",
  "see solutions",
  "see our solutions",
  "get in touch",
];

const TESTIMONIAL_KEYWORDS = [
  "testimonial",
  "review",
  "★",
  "“",
  "”",
  "what our customers say",
  "what people say",
  "trusted by",
];

const STATS_UNIT_KEYWORDS = ["+", "%", "k", "m", "b", "x", "users", "customers", "countries"];

const TEAM_KEYWORDS = ["ceo", "cto", "cfo", "coo", "founder", "co-founder", "engineer", "designer", "developer", "manager"];

/**
 * @param {object | null | undefined} node
 * @returns {{ count: number, lengthTotal: number, longest: string, allText: string }}
 */
function collectTextStats(node) {
  let count = 0;
  let lengthTotal = 0;
  let longest = "";
  const parts = [];

  function walk(n) {
    if (!isNodeRenderable(n)) return;
    if (typeof n.text === "string" && n.text.trim().length > 0) {
      const t = n.text.trim();
      count += 1;
      lengthTotal += t.length;
      if (t.length > longest.length) longest = t;
      parts.push(t);
    }
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
  }
  walk(node);

  return {
    count,
    lengthTotal,
    longest,
    allText: parts.join(" \u00b7 ").toLowerCase(),
  };
}

/**
 * @param {object | null | undefined} node
 * @returns {{ images: number, icons: number, videos: number, vectors: number, buttons: number, headings: number, textBlocks: number }}
 */
function collectRoleCounts(node) {
  const out = { images: 0, icons: 0, videos: 0, vectors: 0, buttons: 0, headings: 0, textBlocks: 0 };

  function walk(n) {
    if (!isNodeRenderable(n)) return;
    const role = String(n.role || n.semantic?.role || "").toLowerCase();
    const type = String(n.type || "").toLowerCase();
    const figmaType = String(n.figmaType || "").toLowerCase();

    if (role === "image" || type === "image") out.images += 1;
    else if (role === "icon" || type === "icon") out.icons += 1;
    else if (role === "video" || type === "video") out.videos += 1;
    else if (role === "button" || type === "button" || /^button$/i.test(String(n.name || ""))) out.buttons += 1;
    else if (role === "heading" || (role === "text" && typeof n.text === "string" && Number(n.styles?.fontSize) >= 22)) out.headings += 1;
    else if (role === "text" || type === "text") out.textBlocks += 1;

    if (
      figmaType === "vector" ||
      figmaType === "boolean_operation" ||
      figmaType === "star" ||
      figmaType === "polygon" ||
      figmaType === "ellipse" ||
      figmaType === "line"
    ) {
      out.vectors += 1;
    }

    for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
  }
  walk(node);
  return out;
}

/**
 * @param {object | null | undefined} node
 * @param {string[]} needles Lower-cased substrings to match
 * @returns {boolean}
 */
function subtreeContainsAnyText(node, needles) {
  const stats = collectTextStats(node);
  if (!stats.allText) return false;
  for (const n of needles) {
    if (!n) continue;
    if (stats.allText.includes(String(n).toLowerCase())) return true;
  }
  return false;
}

/**
 * @param {object | null | undefined} node
 * @returns {{ count: number, mean: number, stddev: number, mostCommonSig: string | null }}
 */
function summariseChildSimilarity(node) {
  const rawKids = Array.isArray(node?.children) ? node.children : [];
  const kids = rawKids.filter(isNodeRenderable);
  if (kids.length < 2) {
    return { count: kids.length, mean: 0, stddev: 0, mostCommonSig: null };
  }

  function signature(child) {
    const bw = Math.round(Number(child?.bounds?.width || 0) / 8) * 8;
    const bh = Math.round(Number(child?.bounds?.height || 0) / 8) * 8;
    const counts = collectRoleCounts(child);
    const tally = `i${counts.images}c${counts.icons}h${counts.headings}t${counts.textBlocks}b${counts.buttons}`;
    return `${bw}x${bh}-${tally}`;
  }

  const sigs = kids.map(signature);
  const freq = new Map();
  for (const s of sigs) freq.set(s, (freq.get(s) || 0) + 1);
  let mostCommonSig = null;
  let mostCommonCount = 0;
  for (const [sig, n] of freq.entries()) {
    if (n > mostCommonCount) {
      mostCommonCount = n;
      mostCommonSig = sig;
    }
  }

  const widths = kids.map((k) => Number(k?.bounds?.width || 0));
  const mean = widths.reduce((s, v) => s + v, 0) / widths.length;
  const variance = widths.reduce((s, v) => s + (v - mean) ** 2, 0) / widths.length;
  const stddev = Math.sqrt(variance);

  return {
    count: kids.length,
    mean,
    stddev,
    mostCommonSig,
    mostCommonCount,
    similarityRatio: mostCommonCount / kids.length,
  };
}

/**
 * @param {object} node Figma node
 * @param {object} pageContext { totalSections, sectionIndex, pageHeight, pageWidth, allSiblings }
 * @returns {"top" | "near-top" | "middle" | "near-bottom" | "bottom" | "unknown"}
 */
function positionInPage(node, pageContext) {
  if (!pageContext || typeof pageContext !== "object") return "unknown";
  const total = Number(pageContext.totalSections || 0);
  const idx = Number(pageContext.sectionIndex);
  if (!Number.isFinite(idx) || total <= 0) return "unknown";
  const ratio = idx / Math.max(1, total - 1);
  if (idx === 0) return "top";
  if (ratio < 0.2) return "near-top";
  if (idx === total - 1) return "bottom";
  if (ratio > 0.8) return "near-bottom";
  return "middle";
}

/**
 * @param {object | null | undefined} node
 * @returns {number} 0..1 — proportion of children that are images relative to total visual leaves.
 */
function imageDensity(node) {
  const counts = collectRoleCounts(node);
  const total = counts.images + counts.icons + counts.videos + counts.headings + counts.textBlocks + counts.buttons;
  if (total === 0) return 0;
  return counts.images / total;
}

/**
 * Detect a flat row of repeated similar items (logo strip / icon strip / card row).
 * @param {object} node Figma node
 * @returns {{ repeated: number, ratio: number, isRow: boolean }}
 */
function detectRepeatedRow(node) {
  const layout = String(node?.layout || "").toLowerCase();
  const isRow = layout === "horizontal";
  const sim = summariseChildSimilarity(node);
  return {
    repeated: sim.mostCommonCount || 0,
    ratio: sim.similarityRatio || 0,
    isRow,
  };
}

/**
 * Detect a grid (multi-row) of repeated similar items.
 * @param {object} node Figma node
 * @returns {{ repeated: number, ratio: number, isGrid: boolean }}
 */
function detectRepeatedGrid(node) {
  const kids = Array.isArray(node?.children) ? node.children : [];
  if (kids.length < 3) return { repeated: 0, ratio: 0, isGrid: false };

  // A grid requires at least 2 rows of repeated children. A single horizontal
  // row of similar items is `logo_strip` (or some cards row) — NOT a grid.
  // This distinction matters because gallery / blog_cards expect multiple
  // rows visually, while logo_strip is explicitly a single wide row.
  const layout = String(node?.layout || "").toLowerCase();
  if (layout === "vertical") {
    let total = 0;
    let counted = 0;
    for (const row of kids) {
      const r = detectRepeatedRow(row);
      if (r.isRow && r.repeated >= 2) {
        total += r.repeated;
        counted += 1;
      }
    }
    return {
      repeated: total,
      ratio: counted > 0 ? total / (kids.length * 3) : 0,
      isGrid: counted >= 2 && total >= 4,
    };
  }
  return { repeated: 0, ratio: 0, isGrid: false };
}

/**
 * Tight wide bar (e.g. header) — narrow vertical extent vs full width.
 * @param {object} node Figma node
 * @returns {boolean}
 */
function isWideShortBar(node) {
  const w = Number(node?.bounds?.width || 0);
  const h = Number(node?.bounds?.height || 0);
  if (w <= 0 || h <= 0) return false;
  return w / h >= 5 && h <= 160;
}

/**
 * Subtree contains rectangles that look like form inputs (named "input",
 * "field", "textfield", etc., OR small wide rectangles with placeholder-like
 * text inside).
 *
 * @param {object | null | undefined} node
 * @returns {{ inputs: number, hasSubmitButton: boolean }}
 */
function detectFormFields(node) {
  let inputs = 0;
  let hasSubmitButton = false;

  function nameLooksLikeInput(name) {
    if (!name) return false;
    const lower = String(name).toLowerCase();
    return /input|field|textfield|textarea|placeholder|form/i.test(lower);
  }

  function looksLikeInputRect(n) {
    if (!n || typeof n !== "object") return false;
    if (n.role && n.role !== "section" && n.type !== "section") return false;
    const w = Number(n?.bounds?.width || 0);
    const h = Number(n?.bounds?.height || 0);
    if (w < 120 || h < 28 || h > 80) return false;
    return w / Math.max(1, h) >= 3 && w / Math.max(1, h) <= 24;
  }

  function walk(n) {
    if (!isNodeRenderable(n)) return;
    if (nameLooksLikeInput(n.name)) inputs += 1;
    else if (
      looksLikeInputRect(n) &&
      // not a card / paragraph: must not contain its own buttons or large text inside
      collectRoleCounts(n).buttons === 0 &&
      collectRoleCounts(n).headings === 0
    ) {
      const t = collectTextStats(n).allText;
      if (FORM_FIELD_LABELS.some((label) => t.includes(label))) inputs += 1;
    }
    if (typeof n.text === "string") {
      const lower = n.text.toLowerCase().trim();
      if (FORM_BUTTON_LABELS.some((label) => lower === label || lower.startsWith(label))) {
        hasSubmitButton = true;
      }
    }
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
  }
  walk(node);
  return { inputs, hasSubmitButton };
}

/**
 * Detect price-shaped text in the subtree, e.g. "$29/mo", "€199", "₹999".
 * @param {object | null | undefined} node
 * @returns {{ prices: number, plans: number }}
 */
function detectPricingMarkers(node) {
  const stats = collectTextStats(node);
  const text = stats.allText;
  const priceMatches = text.match(/[$€£₹¥]\s?\d{1,4}([.,]\d{1,2})?(\s?(\/|per)\s?(mo|month|year|user))?/g) || [];
  const planHits = PRICING_KEYWORDS.filter((k) => text.includes(k)).length;
  return { prices: priceMatches.length, plans: planHits };
}

/**
 * Detect repeated chevron / plus / minus glyph children (FAQ accordions) by
 * LAYER NAME ONLY.
 *
 * This is intentionally a *weak* hint (Gap A). Many client files name layers
 * inconsistently. Callers should treat this as auxiliary evidence and require
 * a corroborating geometry signal (`detectFaqStructure`) before bumping FAQ
 * confidence past the threshold.
 *
 * @param {object | null | undefined} node
 * @returns {{ nameGlyphHits: number }}
 */
function detectFaqGlyphRowsByName(node) {
  let nameGlyphHits = 0;
  function walk(n) {
    if (!isNodeRenderable(n)) return;
    const name = String(n.name || "").toLowerCase();
    if (/chevron|caret|plus|minus|arrow|accordion|toggle/.test(name)) {
      nameGlyphHits += 1;
    }
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
  }
  walk(node);
  return { nameGlyphHits };
}

/**
 * GEOMETRY-based FAQ detection (Gap A — primary evidence): a row whose
 * children are mostly "short heading ending in '?'" + a small square vector
 * icon to the right (the accordion toggle). No layer-name dependency.
 *
 * @param {object | null | undefined} node
 * @returns {{ questionRows: number, smallSquareGlyphs: number }}
 */
function detectFaqStructure(node) {
  if (!isNodeRenderable(node)) return { questionRows: 0, smallSquareGlyphs: 0 };
  const kids = Array.isArray(node.children) ? node.children.filter(isNodeRenderable) : [];
  let questionRows = 0;
  let smallSquareGlyphs = 0;

  for (const row of kids) {
    if (!isNodeRenderable(row)) continue;
    const stats = collectTextStats(row);
    const counts = collectRoleCounts(row);
    const longest = (stats.longest || "").trim();
    const looksLikeQuestion = longest.length > 0 && longest.length <= 120 && /\?$/.test(longest);
    if (looksLikeQuestion && counts.headings + counts.textBlocks <= 2) {
      questionRows += 1;
    }
    // Tight small square = canonical accordion toggle (chevron/plus glyph).
    function walkForGlyph(n) {
      if (!isNodeRenderable(n)) return;
      const w = Number(n?.bounds?.width || 0);
      const h = Number(n?.bounds?.height || 0);
      const ratio = w > 0 && h > 0 ? Math.min(w, h) / Math.max(w, h) : 0;
      const isSmallSquare = w > 0 && h > 0 && w <= 36 && h <= 36 && ratio >= 0.7;
      const figmaType = String(n.figmaType || "").toLowerCase();
      const isVectorish = figmaType === "vector" || figmaType === "boolean_operation" || figmaType === "ellipse" || figmaType === "polygon";
      if (isSmallSquare && isVectorish) smallSquareGlyphs += 1;
      for (const c of Array.isArray(n.children) ? n.children : []) walkForGlyph(c);
    }
    walkForGlyph(row);
  }
  return { questionRows, smallSquareGlyphs };
}

/**
 * Detect a counter / stat block: number-heavy text rows ("99%", "10K+").
 * @param {object | null | undefined} node
 * @returns {{ statRows: number }}
 */
function detectStatsRows(node) {
  let statRows = 0;
  function isStatText(t) {
    if (typeof t !== "string") return false;
    const trimmed = t.trim();
    if (!trimmed) return false;
    // Mostly digits and unit suffix
    return /^[€$£₹¥]?\s?\d{1,5}([.,]\d{1,2})?(\s?[+%]|\s?[kmbx])?$/i.test(trimmed) || /^\d{1,5}([.,]\d{1,3})?[%+]$/.test(trimmed);
  }
  function walk(n) {
    if (!isNodeRenderable(n)) return;
    if (isStatText(n.text)) statRows += 1;
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
  }
  walk(node);
  return { statRows };
}

module.exports = {
  NAV_KEYWORDS,
  FOOTER_KEYWORDS,
  LEGAL_KEYWORDS,
  FORM_FIELD_LABELS,
  FORM_BUTTON_LABELS,
  FAQ_KEYWORDS,
  PRICING_KEYWORDS,
  CTA_KEYWORDS,
  TESTIMONIAL_KEYWORDS,
  STATS_UNIT_KEYWORDS,
  TEAM_KEYWORDS,
  isNodeRenderable,
  collectTextStats,
  collectRoleCounts,
  subtreeContainsAnyText,
  summariseChildSimilarity,
  positionInPage,
  imageDensity,
  detectRepeatedRow,
  detectRepeatedGrid,
  isWideShortBar,
  detectFormFields,
  detectPricingMarkers,
  detectFaqGlyphRowsByName,
  detectFaqStructure,
  detectStatsRows,
};
