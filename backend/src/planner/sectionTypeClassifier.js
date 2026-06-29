/**
 * Rule-based section-type classifier (Phase 1).
 *
 * Given a single section's Figma node + IR node + page context, return the
 * best-matching `sectionType` from `sectionTypeTaxonomy.js` with a confidence
 * in [0,1] and the evidence we used.
 *
 * Design rules:
 *   - Heuristics use *evidence* (geometry, role counts, text patterns,
 *     repetition, position) and never hardcode a pixel width/height for a
 *     specific client design.
 *   - Each candidate type returns its own score from an independent rule.
 *     The classifier picks the highest score above a `MIN_CONFIDENCE`
 *     threshold; otherwise the result is "generic".
 *   - Ties are broken by a stable priority order (most-specific first).
 *   - The same section may match multiple types weakly (e.g., "cta" and
 *     "text_section"); we record the runner-up in `alternates` so the
 *     planner / mapper / QA report can show what we considered.
 *
 * Inputs:
 *   - `figmaNode`   The reconstructed Figma node (selection tree leaf/branch).
 *   - `irNode`      The matching IR node (kind, pattern, supportedV1, …).
 *   - `pageContext` { totalSections, sectionIndex, parent?, allSiblings? }
 *
 * Output:
 *   {
 *     sectionType:   string,        // see ALL_SECTION_TYPES
 *     confidence:    number,        // [0,1]
 *     signals:       object,        // raw evidence used (debug / future ML)
 *     alternates:    Array<{ sectionType, confidence }>,
 *     reason:        string,        // human-readable
 *   }
 */

const { SECTION_TYPES } = require("./sectionTypeTaxonomy");
const {
  NAV_KEYWORDS,
  FOOTER_KEYWORDS,
  LEGAL_KEYWORDS,
  FAQ_KEYWORDS,
  TESTIMONIAL_KEYWORDS,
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
} = require("./sectionSignals");

const MIN_CONFIDENCE = 0.45;

/**
 * @typedef {{ sectionType: string, confidence: number, reason: string }} TypeVote
 */

/**
 * Score "header" — top of page, wide-short bar, navigation-like text, often
 * contains a logo (image) + button cluster.
 *
 * @param {object} figmaNode
 * @param {object} ctx { roleCounts, textStats, position, isWideBar }
 * @returns {TypeVote}
 */
function scoreHeader(figmaNode, ctx) {
  if (ctx.position !== "top" && ctx.position !== "near-top") {
    return { sectionType: SECTION_TYPES.HEADER, confidence: 0, reason: "not at top" };
  }
  let score = 0;
  const reasons = [];
  if (ctx.isWideBar) {
    score += 0.45;
    reasons.push("wide-short bar");
  }
  if (subtreeContainsAnyText(figmaNode, NAV_KEYWORDS)) {
    score += 0.3;
    reasons.push("nav keywords");
  }
  if (ctx.roleCounts.images >= 1 && ctx.roleCounts.buttons >= 1) {
    score += 0.15;
    reasons.push("logo + button");
  }
  if (ctx.roleCounts.buttons >= 2 && String(figmaNode?.layout || "").toLowerCase() === "horizontal") {
    score += 0.1;
    reasons.push("horizontal button row");
  }
  return {
    sectionType: SECTION_TYPES.HEADER,
    confidence: Math.min(1, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "nav_bar" — same signals as header but specifically when there is no
 * logo image (pure menu strip). Useful when site uses a separate logo section.
 * @returns {TypeVote}
 */
function scoreNavBar(figmaNode, ctx) {
  if (ctx.position !== "top" && ctx.position !== "near-top") {
    return { sectionType: SECTION_TYPES.NAV_BAR, confidence: 0, reason: "not at top" };
  }
  if (!ctx.isWideBar) {
    return { sectionType: SECTION_TYPES.NAV_BAR, confidence: 0, reason: "not bar shape" };
  }
  let score = 0;
  const reasons = [];
  if (subtreeContainsAnyText(figmaNode, NAV_KEYWORDS)) {
    score += 0.5;
    reasons.push("nav keywords");
  }
  if (ctx.roleCounts.images === 0 && ctx.roleCounts.buttons >= 2) {
    score += 0.3;
    reasons.push("no logo, multiple links");
  }
  return {
    sectionType: SECTION_TYPES.NAV_BAR,
    confidence: Math.min(1, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "hero_split" — first/second main section, row of 2 columns, one is
 * image-dominant and the other is text-dominant.
 * @returns {TypeVote}
 */
function scoreHeroSplit(figmaNode, ctx) {
  if (ctx.position !== "top" && ctx.position !== "near-top" && ctx.position !== "middle") {
    return { sectionType: SECTION_TYPES.HERO_SPLIT, confidence: 0, reason: "not in hero zone" };
  }
  const kids = Array.isArray(figmaNode?.children) ? figmaNode.children : [];
  if (kids.length !== 2) {
    return { sectionType: SECTION_TYPES.HERO_SPLIT, confidence: 0, reason: "needs exactly 2 cols" };
  }
  const layout = String(figmaNode?.layout || "").toLowerCase();
  if (layout !== "horizontal") {
    return { sectionType: SECTION_TYPES.HERO_SPLIT, confidence: 0, reason: "not row" };
  }
  const a = collectRoleCounts(kids[0]);
  const b = collectRoleCounts(kids[1]);
  const aTextHeavy = a.headings + a.textBlocks + a.buttons >= 2 && a.images === 0;
  const bTextHeavy = b.headings + b.textBlocks + b.buttons >= 2 && b.images === 0;
  const aMediaHeavy = a.images + a.videos >= 1;
  const bMediaHeavy = b.images + b.videos >= 1;
  const isSplit = (aTextHeavy && bMediaHeavy) || (bTextHeavy && aMediaHeavy);
  if (!isSplit) {
    return { sectionType: SECTION_TYPES.HERO_SPLIT, confidence: 0, reason: "no text+media split" };
  }
  let score = 0.55;
  const reasons = ["row with text/media split"];
  if (ctx.position === "top" || ctx.position === "near-top") {
    score += 0.25;
    reasons.push("near top of page");
  }
  // Has a primary heading? hero usually does.
  if (ctx.roleCounts.headings >= 1) {
    score += 0.1;
    reasons.push("has heading");
  }
  // Has a CTA button? hero often does.
  if (ctx.roleCounts.buttons >= 1) {
    score += 0.1;
    reasons.push("has CTA button");
  }
  return {
    sectionType: SECTION_TYPES.HERO_SPLIT,
    confidence: Math.min(1, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "hero_bg" — wide top section with a heading + CTA where the visual
 * decoration is a background image / complex paint (the section itself is
 * the "image").
 * @returns {TypeVote}
 */
function scoreHeroBg(figmaNode, irNode, ctx) {
  if (ctx.position !== "top" && ctx.position !== "near-top") {
    return { sectionType: SECTION_TYPES.HERO_BG, confidence: 0, reason: "not near top" };
  }
  let score = 0;
  const reasons = [];
  // Region with a background-image / complex paint flavor from IR
  const isBgRegion = String(irNode?.regionFlavor || "") === "background-image";
  if (isBgRegion) {
    score += 0.45;
    reasons.push("ir region=background-image");
  }
  if (ctx.roleCounts.headings >= 1 && ctx.roleCounts.buttons >= 1 && ctx.roleCounts.images <= 1) {
    score += 0.35;
    reasons.push("heading+CTA over decoration");
  }
  return {
    sectionType: SECTION_TYPES.HERO_BG,
    confidence: Math.min(1, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "hero" — generic hero (not split, not bg-image). First/second section
 * with prominent heading + CTA.
 * @returns {TypeVote}
 */
function scoreHero(figmaNode, ctx) {
  if (ctx.position !== "top" && ctx.position !== "near-top") {
    return { sectionType: SECTION_TYPES.HERO, confidence: 0, reason: "not near top" };
  }
  let score = 0;
  const reasons = [];
  if (ctx.roleCounts.headings >= 1 && ctx.roleCounts.buttons >= 1) {
    score += 0.4;
    reasons.push("heading + button");
  }
  if (ctx.textStats.longest && ctx.textStats.longest.length >= 30) {
    score += 0.15;
    reasons.push("long headline");
  }
  return {
    sectionType: SECTION_TYPES.HERO,
    confidence: Math.min(1, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "feature_grid" / "service_cards" / "icon_cards" — repeated children.
 *  - icon_cards: repeated children dominated by *icons* (vectors + tiny imgs)
 *  - service_cards: repeated children with images + heading + body
 *  - feature_grid: repeated children with heading + body (no image)
 * @returns {{ feature: TypeVote, service: TypeVote, icon: TypeVote }}
 */
function scoreCardLikeRepeats(figmaNode, ctx) {
  const grid = detectRepeatedGrid(figmaNode);
  const row = detectRepeatedRow(figmaNode);
  const repeated = Math.max(grid.repeated, row.repeated);
  const ratio = Math.max(grid.ratio, row.ratio);
  const passes = repeated >= 3 && ratio >= 0.5;

  const baseVote = { sectionType: SECTION_TYPES.FEATURE_GRID, confidence: 0, reason: "" };
  if (!passes) {
    return {
      feature: { ...baseVote },
      service: { ...baseVote, sectionType: SECTION_TYPES.SERVICE_CARDS },
      icon: { ...baseVote, sectionType: SECTION_TYPES.ICON_CARDS },
    };
  }

  // Inspect the most representative child to decide flavour
  const kids = Array.isArray(figmaNode?.children) ? figmaNode.children : [];
  const child = kids[0] || {};
  const childCounts = collectRoleCounts(child);
  const hasIcons = childCounts.icons >= 1 || childCounts.vectors >= 1;
  const hasImages = childCounts.images >= 1;
  const hasHeading = childCounts.headings >= 1;
  const hasBody = childCounts.textBlocks >= 1;

  const featureBase = 0.4;
  const serviceBase = 0.4;
  const iconBase = 0.4;

  const feature =
    hasHeading && hasBody && !hasImages && !hasIcons
      ? { sectionType: SECTION_TYPES.FEATURE_GRID, confidence: featureBase + Math.min(0.3, ratio * 0.6), reason: "repeated text cards" }
      : { ...baseVote };

  const service =
    hasImages && hasHeading
      ? {
          sectionType: SECTION_TYPES.SERVICE_CARDS,
          confidence: serviceBase + Math.min(0.4, ratio * 0.6),
          reason: "repeated image + heading cards",
        }
      : { ...baseVote, sectionType: SECTION_TYPES.SERVICE_CARDS };

  const icon =
    hasIcons && hasHeading
      ? {
          sectionType: SECTION_TYPES.ICON_CARDS,
          confidence: iconBase + Math.min(0.4, ratio * 0.6),
          reason: "repeated icon + heading cards",
        }
      : { ...baseVote, sectionType: SECTION_TYPES.ICON_CARDS };

  return { feature, service, icon };
}

/**
 * Score "logo_strip" — horizontal row of 4+ similar images with no/minimal text.
 * @returns {TypeVote}
 */
function scoreLogoStrip(figmaNode, ctx) {
  const row = detectRepeatedRow(figmaNode);
  if (!row.isRow || row.repeated < 4) {
    return { sectionType: SECTION_TYPES.LOGO_STRIP, confidence: 0, reason: "not a wide repeated row" };
  }
  if (ctx.roleCounts.images < 4) {
    return { sectionType: SECTION_TYPES.LOGO_STRIP, confidence: 0, reason: "<4 images" };
  }
  // Logos are mostly images with little supporting text
  const txt = ctx.textStats.count;
  if (txt > 3 && imageDensity(figmaNode) < 0.5) {
    return { sectionType: SECTION_TYPES.LOGO_STRIP, confidence: 0, reason: "too much text" };
  }
  return {
    sectionType: SECTION_TYPES.LOGO_STRIP,
    confidence: 0.7,
    reason: `row of ${row.repeated} logos`,
  };
}

/**
 * Score "stats" — small handful of number-prominent items in a row.
 * @returns {TypeVote}
 */
function scoreStats(figmaNode, ctx) {
  const layout = String(figmaNode?.layout || "").toLowerCase();
  if (layout !== "horizontal") {
    return { sectionType: SECTION_TYPES.STATS, confidence: 0, reason: "not row" };
  }
  const stats = detectStatsRows(figmaNode);
  if (stats.statRows < 2) {
    return { sectionType: SECTION_TYPES.STATS, confidence: 0, reason: "<2 stat figures" };
  }
  return {
    sectionType: SECTION_TYPES.STATS,
    confidence: Math.min(0.85, 0.55 + 0.1 * stats.statRows),
    reason: `${stats.statRows} stat figures`,
  };
}

/**
 * Score "testimonial" / "testimonial_carousel".
 * @returns {{ single: TypeVote, carousel: TypeVote }}
 */
function scoreTestimonial(figmaNode, ctx) {
  const hasKeywords = subtreeContainsAnyText(figmaNode, TESTIMONIAL_KEYWORDS);
  const allText = ctx.textStats.allText;
  const quoteMarks = (allText.match(/[“”"']/g) || []).length;
  const longBodyish = ctx.textStats.longest && ctx.textStats.longest.length >= 60;

  const row = detectRepeatedRow(figmaNode);
  const grid = detectRepeatedGrid(figmaNode);
  const repeats = Math.max(row.repeated, grid.repeated);

  let single = { sectionType: SECTION_TYPES.TESTIMONIAL, confidence: 0, reason: "" };
  let carousel = { sectionType: SECTION_TYPES.TESTIMONIAL_CAROUSEL, confidence: 0, reason: "" };

  const baseScore = (hasKeywords ? 0.25 : 0) + (quoteMarks >= 2 ? 0.2 : 0) + (longBodyish ? 0.1 : 0);

  if (repeats >= 2 && baseScore >= 0.25) {
    carousel = {
      sectionType: SECTION_TYPES.TESTIMONIAL_CAROUSEL,
      confidence: Math.min(0.85, 0.45 + baseScore),
      reason: "repeated quote cards",
    };
  } else if (baseScore >= 0.25) {
    single = {
      sectionType: SECTION_TYPES.TESTIMONIAL,
      confidence: Math.min(0.8, 0.4 + baseScore),
      reason: "quote + author pattern",
    };
  }
  return { single, carousel };
}

/**
 * Score "pricing" — repeated cards with price markers + plan keywords.
 * @returns {TypeVote}
 */
function scorePricing(figmaNode, ctx) {
  const { prices, plans } = detectPricingMarkers(figmaNode);
  if (prices === 0 && plans === 0) {
    return { sectionType: SECTION_TYPES.PRICING, confidence: 0, reason: "no price markers" };
  }
  let score = 0;
  const reasons = [];
  if (prices >= 1) {
    score += 0.35 + Math.min(0.2, prices * 0.05);
    reasons.push(`${prices} price token(s)`);
  }
  if (plans >= 1) {
    score += 0.2 + Math.min(0.15, plans * 0.05);
    reasons.push(`${plans} plan keyword(s)`);
  }
  const repeats = Math.max(detectRepeatedRow(figmaNode).repeated, detectRepeatedGrid(figmaNode).repeated);
  if (repeats >= 2) {
    score += 0.15;
    reasons.push(`${repeats} repeated cards`);
  }
  return {
    sectionType: SECTION_TYPES.PRICING,
    confidence: Math.min(0.95, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "faq".
 *
 * Gap A weighting: layer-name signals (glyphs named "chevron"/"accordion")
 * contribute ≤ 0.15 in total and never push FAQ over the threshold on their
 * own. Question-shaped geometry + small-square glyphs (the actual visual
 * structure of an accordion row) carry the bulk of the score.
 *
 * @returns {TypeVote}
 */
function scoreFaq(figmaNode, ctx) {
  let score = 0;
  const reasons = [];

  // Primary geometric evidence (Gap A): repeated short rows whose headline
  // ends in "?", optionally paired with a small square toggle icon.
  //
  // "Ends in ?" is one of the strongest single-character signals in the
  // taxonomy — almost no other section type produces headings that end in
  // a question mark. Two or more such rows is *near-conclusive* evidence,
  // so we weight it high enough to cleanly beat the otherwise-similar
  // `icon_cards` pattern (which also scores high on "repeated heading +
  // icon rows", but its rows do not end in "?").
  const { questionRows, smallSquareGlyphs } = detectFaqStructure(figmaNode);
  if (questionRows >= 2) {
    score += 0.55 + Math.min(0.2, questionRows * 0.05);
    reasons.push(`${questionRows} question rows`);
  }
  if (smallSquareGlyphs >= 2) {
    score += 0.15 + Math.min(0.1, smallSquareGlyphs * 0.02);
    reasons.push(`${smallSquareGlyphs} small-square toggle(s)`);
  }

  // Secondary text-content evidence (FAQ keyword in body copy, e.g. an H2
  // saying "Frequently asked questions").
  if (subtreeContainsAnyText(figmaNode, FAQ_KEYWORDS)) {
    score += 0.18;
    reasons.push("FAQ keyword");
  }

  // Weak name-only hint (Gap A): clamped contribution. Without corroborating
  // geometry above, name hits cannot win FAQ classification.
  const { nameGlyphHits } = detectFaqGlyphRowsByName(figmaNode);
  if (nameGlyphHits >= 2) {
    score += Math.min(0.12, nameGlyphHits * 0.03);
    reasons.push(`${nameGlyphHits} glyph-named layer(s) (weak)`);
  }

  return {
    sectionType: SECTION_TYPES.FAQ,
    confidence: Math.min(0.95, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "form" — multiple form-input shapes + a submit button.
 * @returns {TypeVote}
 */
function scoreForm(figmaNode, ctx) {
  const { inputs, hasSubmitButton } = detectFormFields(figmaNode);
  if (inputs < 2) {
    return { sectionType: SECTION_TYPES.FORM, confidence: 0, reason: "<2 input fields" };
  }
  let score = 0.45 + Math.min(0.3, inputs * 0.05);
  const reasons = [`${inputs} input field(s)`];
  if (hasSubmitButton) {
    score += 0.15;
    reasons.push("submit-like button");
  }
  return {
    sectionType: SECTION_TYPES.FORM,
    confidence: Math.min(0.95, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "cta" — small section with a prominent heading + 1-2 buttons.
 * @returns {TypeVote}
 */
function scoreCta(figmaNode, ctx) {
  if (ctx.roleCounts.buttons < 1) {
    return { sectionType: SECTION_TYPES.CTA, confidence: 0, reason: "no buttons" };
  }
  if (ctx.roleCounts.headings < 1) {
    return { sectionType: SECTION_TYPES.CTA, confidence: 0, reason: "no heading" };
  }
  if (ctx.roleCounts.images > 1 || ctx.roleCounts.textBlocks > 2) {
    return { sectionType: SECTION_TYPES.CTA, confidence: 0, reason: "too much content for CTA" };
  }
  let score = 0.4;
  const reasons = ["heading + button, low content"];
  if (ctx.position === "near-bottom" || ctx.position === "bottom") {
    score += 0.2;
    reasons.push("near footer (typical CTA position)");
  }
  return {
    sectionType: SECTION_TYPES.CTA,
    confidence: Math.min(0.85, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "gallery" — many images in grid/masonry, little supporting text.
 * @returns {TypeVote}
 */
function scoreGallery(figmaNode, ctx) {
  if (ctx.roleCounts.images < 4) {
    return { sectionType: SECTION_TYPES.GALLERY, confidence: 0, reason: "<4 images" };
  }
  if (ctx.textStats.count > Math.max(3, Math.ceil(ctx.roleCounts.images / 2))) {
    return { sectionType: SECTION_TYPES.GALLERY, confidence: 0, reason: "too much text for gallery" };
  }
  // Treat 4+ images in a horizontal row as logo_strip instead — gallery is usually grid
  const grid = detectRepeatedGrid(figmaNode);
  if (!grid.isGrid) {
    return { sectionType: SECTION_TYPES.GALLERY, confidence: 0, reason: "no grid structure" };
  }
  return {
    sectionType: SECTION_TYPES.GALLERY,
    confidence: 0.7,
    reason: `${ctx.roleCounts.images} images in grid`,
  };
}

/**
 * Score "video_section".
 *
 * Gap A weighting: name-based "play / video / player" hits are auxiliary
 * evidence only. The primary trigger is `roleCounts.videos >= 1` (detected
 * by the Figma plugin's role tagging) or a large media-sized rectangle that
 * looks like a thumbnail.
 *
 * @returns {TypeVote}
 */
function scoreVideoSection(figmaNode, ctx) {
  if (ctx.roleCounts.videos >= 1) {
    return { sectionType: SECTION_TYPES.VIDEO_SECTION, confidence: 0.85, reason: "video role detected" };
  }

  // Geometric signature of a video thumbnail: a *single* large image-shaped
  // rectangle (>= 400x200, aspect roughly 16:9) with a *small* circular /
  // square overlay sitting in the middle (the play button). Hero images
  // alone (no overlay) must NOT classify as video_section.
  const kids = Array.isArray(figmaNode?.children) ? figmaNode.children : [];
  let thumbnailWithOverlay = false;
  for (const k of kids) {
    const w = Number(k?.bounds?.width || 0);
    const h = Number(k?.bounds?.height || 0);
    const ratio = w > 0 && h > 0 ? w / h : 0;
    const isThumb = w >= 400 && h >= 200 && ratio >= 1.3 && ratio <= 2.4;
    if (!isThumb) continue;
    const kc = collectRoleCounts(k);
    if (kc.images < 1 && kc.vectors < 1) continue;
    // Look for a small square overlay inside this thumbnail.
    let hasOverlay = false;
    function walkForOverlay(n) {
      if (!isNodeRenderable(n) || hasOverlay) return;
      const ow = Number(n?.bounds?.width || 0);
      const oh = Number(n?.bounds?.height || 0);
      const overlayRatio = ow > 0 && oh > 0 ? Math.min(ow, oh) / Math.max(ow, oh) : 0;
      const isSmallSquare = ow > 0 && ow <= 120 && oh > 0 && oh <= 120 && overlayRatio >= 0.7;
      if (isSmallSquare && (String(n.role || "").toLowerCase() === "icon" || String(n.figmaType || "").toLowerCase() === "vector")) {
        hasOverlay = true;
        return;
      }
      for (const c of Array.isArray(n.children) ? n.children : []) walkForOverlay(c);
    }
    walkForOverlay(k);
    if (hasOverlay) {
      thumbnailWithOverlay = true;
      break;
    }
  }

  // Weak name-only hint (Gap A): clamped contribution.
  let nameHints = 0;
  function walk(n) {
    if (!isNodeRenderable(n)) return;
    if (/play|video|player/i.test(String(n.name || ""))) nameHints += 1;
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
  }
  walk(figmaNode);

  let score = 0;
  const reasons = [];
  if (thumbnailWithOverlay) {
    score += 0.55;
    reasons.push("thumbnail with play-icon overlay");
  }
  if (nameHints >= 1) {
    score += Math.min(0.15, nameHints * 0.05); // CAPPED weak hint
    reasons.push(`${nameHints} play/video name hint(s) (weak)`);
  }

  if (score <= 0) {
    return { sectionType: SECTION_TYPES.VIDEO_SECTION, confidence: 0, reason: "no video signals" };
  }
  return {
    sectionType: SECTION_TYPES.VIDEO_SECTION,
    confidence: Math.min(0.85, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "team" — repeated cards with portrait + name (TEAM keywords).
 * @returns {TypeVote}
 */
function scoreTeam(figmaNode, ctx) {
  const repeats = Math.max(detectRepeatedRow(figmaNode).repeated, detectRepeatedGrid(figmaNode).repeated);
  if (repeats < 3) {
    return { sectionType: SECTION_TYPES.TEAM, confidence: 0, reason: "<3 repeated cards" };
  }
  let score = 0;
  const reasons = [];
  if (subtreeContainsAnyText(figmaNode, TEAM_KEYWORDS)) {
    score += 0.4;
    reasons.push("role keywords (CEO/founder/…)");
  }
  if (ctx.roleCounts.images >= repeats) {
    score += 0.25;
    reasons.push("portraits per card");
  }
  return {
    sectionType: SECTION_TYPES.TEAM,
    confidence: Math.min(0.85, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "blog_cards" — repeated cards with image + heading + body (and ideally
 * a date or "read more" link).
 * @returns {TypeVote}
 */
function scoreBlogCards(figmaNode, ctx) {
  const repeats = Math.max(detectRepeatedRow(figmaNode).repeated, detectRepeatedGrid(figmaNode).repeated);
  if (repeats < 2) {
    return { sectionType: SECTION_TYPES.BLOG_CARDS, confidence: 0, reason: "<2 repeated cards" };
  }
  // Inspect first child to confirm shape
  const child = (Array.isArray(figmaNode?.children) ? figmaNode.children : [])[0];
  if (!child) {
    return { sectionType: SECTION_TYPES.BLOG_CARDS, confidence: 0, reason: "no children" };
  }
  const cc = collectRoleCounts(child);
  const hasImage = cc.images >= 1;
  const hasHeading = cc.headings >= 1;
  const hasBody = cc.textBlocks >= 1;
  if (!(hasImage && hasHeading && hasBody)) {
    return { sectionType: SECTION_TYPES.BLOG_CARDS, confidence: 0, reason: "card missing image+heading+body" };
  }
  const dateLike = collectTextStats(child).allText;
  let score = 0.5;
  const reasons = ["repeated image+heading+body cards"];
  if (/\b(20\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/.test(dateLike)) {
    score += 0.2;
    reasons.push("date-like text");
  }
  if (/\bread (more|article)\b/.test(dateLike)) {
    score += 0.15;
    reasons.push("read more link");
  }
  return {
    sectionType: SECTION_TYPES.BLOG_CARDS,
    confidence: Math.min(0.95, score),
    reason: reasons.join(", "),
  };
}

/**
 * Score "footer" / "footer_links" / "legal".
 * @returns {{ footer: TypeVote, footerLinks: TypeVote, legal: TypeVote }}
 */
function scoreFooterCluster(figmaNode, ctx) {
  const hasFooterText = subtreeContainsAnyText(figmaNode, FOOTER_KEYWORDS);
  const hasLegalText = subtreeContainsAnyText(figmaNode, LEGAL_KEYWORDS);
  const isBottom = ctx.position === "bottom" || ctx.position === "near-bottom";

  let footer = { sectionType: SECTION_TYPES.FOOTER, confidence: 0, reason: "" };
  let footerLinks = { sectionType: SECTION_TYPES.FOOTER_LINKS, confidence: 0, reason: "" };
  let legal = { sectionType: SECTION_TYPES.LEGAL, confidence: 0, reason: "" };

  if (isBottom && hasFooterText) {
    footer = {
      sectionType: SECTION_TYPES.FOOTER,
      confidence: 0.7 + (ctx.roleCounts.images >= 1 ? 0.1 : 0),
      reason: "bottom + footer keywords",
    };
  }
  if (isBottom && ctx.roleCounts.headings >= 3 && ctx.textStats.count >= 8) {
    footerLinks = {
      sectionType: SECTION_TYPES.FOOTER_LINKS,
      confidence: 0.6,
      reason: "bottom + multi-column link clusters",
    };
  }
  if (hasLegalText && ctx.textStats.count <= 4) {
    legal = {
      sectionType: SECTION_TYPES.LEGAL,
      confidence: 0.55,
      reason: "legal text only",
    };
  }
  return { footer, footerLinks, legal };
}

/**
 * Score "image_text_split" — explicit 2-column row of image + text that is
 * NOT the hero (i.e., not near-top, no big headline + CTA prominence).
 * @returns {TypeVote}
 */
function scoreImageTextSplit(figmaNode, ctx) {
  if (ctx.position === "top" || ctx.position === "near-top") {
    return { sectionType: SECTION_TYPES.IMAGE_TEXT_SPLIT, confidence: 0, reason: "hero zone — hero_split wins" };
  }
  const kids = Array.isArray(figmaNode?.children) ? figmaNode.children : [];
  if (kids.length !== 2) {
    return { sectionType: SECTION_TYPES.IMAGE_TEXT_SPLIT, confidence: 0, reason: "needs 2 cols" };
  }
  if (String(figmaNode?.layout || "").toLowerCase() !== "horizontal") {
    return { sectionType: SECTION_TYPES.IMAGE_TEXT_SPLIT, confidence: 0, reason: "not row" };
  }
  const a = collectRoleCounts(kids[0]);
  const b = collectRoleCounts(kids[1]);
  const aMedia = a.images + a.videos;
  const bMedia = b.images + b.videos;
  const aText = a.headings + a.textBlocks;
  const bText = b.headings + b.textBlocks;
  if (!((aMedia >= 1 && bText >= 2) || (bMedia >= 1 && aText >= 2))) {
    return { sectionType: SECTION_TYPES.IMAGE_TEXT_SPLIT, confidence: 0, reason: "not media+text columns" };
  }
  return {
    sectionType: SECTION_TYPES.IMAGE_TEXT_SPLIT,
    confidence: 0.7,
    reason: "media + text 2-col row outside hero",
  };
}

/**
 * Score "text_section" — text-only section (paragraphs / heading + body),
 * no images / icons / cards / buttons (or minimal).
 * @returns {TypeVote}
 */
function scoreTextSection(figmaNode, ctx) {
  if (ctx.roleCounts.images + ctx.roleCounts.icons + ctx.roleCounts.videos > 0) {
    return { sectionType: SECTION_TYPES.TEXT_SECTION, confidence: 0, reason: "has media" };
  }
  if (ctx.roleCounts.headings + ctx.roleCounts.textBlocks < 1) {
    return { sectionType: SECTION_TYPES.TEXT_SECTION, confidence: 0, reason: "no text content" };
  }
  return {
    sectionType: SECTION_TYPES.TEXT_SECTION,
    confidence: 0.55,
    reason: `text-only (${ctx.roleCounts.headings + ctx.roleCounts.textBlocks} blocks)`,
  };
}

/**
 * Score "generic" — final fallback. Always returns a small non-zero so
 * something is picked even if all rules below MIN_CONFIDENCE.
 * @returns {TypeVote}
 */
function scoreGeneric() {
  return {
    sectionType: SECTION_TYPES.GENERIC,
    confidence: MIN_CONFIDENCE - 0.05,
    reason: "no specific pattern matched",
  };
}

/**
 * @param {object} figmaNode
 * @param {object} irNode
 * @param {object} [pageContext]
 * @param {{ retrievalBoost?: boolean }} [options]
 * @returns {{ sectionType: string, confidence: number, signals: object, alternates: Array<{ sectionType: string, confidence: number }>, reason: string, retrievalBoost?: object }}
 */
function classifySection(figmaNode, irNode, pageContext, options = {}) {
  if (!figmaNode || typeof figmaNode !== "object") {
    return {
      sectionType: SECTION_TYPES.GENERIC,
      confidence: 0,
      signals: {},
      alternates: [],
      reason: "empty node",
    };
  }

  // Gap B: a top-level section that is hidden / locked / opacity:0 has no
  // visible contribution to the page. We refuse to classify it as anything
  // specific (otherwise it could poison page-level signals like
  // section-count or "hero is at position 0").
  if (!isNodeRenderable(figmaNode)) {
    return {
      sectionType: SECTION_TYPES.GENERIC,
      confidence: 0,
      signals: { hidden: true },
      alternates: [],
      reason: "hidden/locked node",
    };
  }

  const textStats = collectTextStats(figmaNode);
  const roleCounts = collectRoleCounts(figmaNode);
  const position = positionInPage(figmaNode, pageContext || {});
  const isWideBar = isWideShortBar(figmaNode);

  const ctx = { textStats, roleCounts, position, isWideBar };

  const headerVote = scoreHeader(figmaNode, ctx);
  const navVote = scoreNavBar(figmaNode, ctx);
  const heroSplit = scoreHeroSplit(figmaNode, ctx);
  const heroBg = scoreHeroBg(figmaNode, irNode, ctx);
  const hero = scoreHero(figmaNode, ctx);
  const { feature, service, icon } = scoreCardLikeRepeats(figmaNode, ctx);
  const logo = scoreLogoStrip(figmaNode, ctx);
  const stats = scoreStats(figmaNode, ctx);
  const { single: testimonial, carousel: testimonialCarousel } = scoreTestimonial(figmaNode, ctx);
  const pricing = scorePricing(figmaNode, ctx);
  const faq = scoreFaq(figmaNode, ctx);
  const form = scoreForm(figmaNode, ctx);
  const cta = scoreCta(figmaNode, ctx);
  const gallery = scoreGallery(figmaNode, ctx);
  const videoSection = scoreVideoSection(figmaNode, ctx);
  const team = scoreTeam(figmaNode, ctx);
  const blog = scoreBlogCards(figmaNode, ctx);
  const { footer, footerLinks, legal } = scoreFooterCluster(figmaNode, ctx);
  const imageTextSplit = scoreImageTextSplit(figmaNode, ctx);
  const textSection = scoreTextSection(figmaNode, ctx);

  const generic = scoreGeneric();

  // Order matters only for tie-breaks (most-specific first). Footer / legal
  // come before generic page-body types so a "bottom + © + multi-column" stack
  // is classified as footer, not text_section.
  const votes = [
    headerVote,
    navVote,
    heroSplit,
    heroBg,
    hero,
    form,
    pricing,
    faq,
    testimonialCarousel,
    testimonial,
    team,
    blog,
    gallery,
    videoSection,
    stats,
    logo,
    service,
    icon,
    feature,
    cta,
    footer,
    footerLinks,
    legal,
    imageTextSplit,
    textSection,
    generic,
  ].filter((v) => v && v.confidence > 0);

  votes.sort((a, b) => b.confidence - a.confidence);
  const winner = votes[0] || generic;

  const alternates = votes
    .slice(1, 4)
    .filter((v) => v.sectionType !== winner.sectionType && v.confidence >= MIN_CONFIDENCE * 0.6)
    .map((v) => ({ sectionType: v.sectionType, confidence: Number(v.confidence.toFixed(3)) }));

  const base = {
    sectionType: winner.confidence >= MIN_CONFIDENCE ? winner.sectionType : SECTION_TYPES.GENERIC,
    confidence: Number(winner.confidence.toFixed(3)),
    reason: winner.reason || "no specific pattern matched",
    signals: {
      position,
      isWideBar,
      roleCounts,
      textCount: textStats.count,
      longestText: textStats.longest ? textStats.longest.slice(0, 80) : "",
    },
    alternates,
  };

  if (options.retrievalBoost === false) {
    return base;
  }

  try {
    const { applyRetrievalBoostToClassification, isRetrievalBoostEnabled } = require("../intelligence/planner/retrievalBoost");
    if (!isRetrievalBoostEnabled()) {
      return base;
    }
    return applyRetrievalBoostToClassification(base, votes, figmaNode, irNode, pageContext, options);
  } catch {
    return base;
  }
}

module.exports = {
  classifySection,
  MIN_CONFIDENCE,
};
