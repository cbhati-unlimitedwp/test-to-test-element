/**
 * Phase 4 — choose the best Elementor / Elementor Pro widget plan per section.
 * Pro widgets require evidence from `proWidgetEvidence.js` (free-first default).
 */

const { SECTION_TYPES } = require("./sectionTypeTaxonomy");
const { hintsForSectionType } = require("./sectionTypeTaxonomy");
const {
  getWidgetDescriptor,
  resolveEffectiveWidget,
  isProWidget,
  mapperSupportsProWidgetRoot,
} = require("./elementorWidgetCatalogue");
const { collectRoleCounts, detectRepeatedRow } = require("./sectionSignals");
const { proWidgetEvidence, pickProWidgetWithEvidence } = require("./proWidgetEvidence");

const RENDER_MODES = Object.freeze({
  PRO_WIDGET: "pro_widget",
  FREE_COMPOSITE: "free_composite",
  FREE_WIDGET: "free_widget",
  FALLBACK_ASSET: "fallback_asset",
  MANUAL_REVIEW: "manual_review",
});

/**
 * Free-first candidate list (container composite default).
 *
 * @param {string} pageSectionType
 * @param {boolean} elementorProEnabled
 * @returns {{ freeCandidates: string[], proCandidates: string[] }}
 */
function candidateWidgetsForType(pageSectionType, elementorProEnabled) {
  const hints = hintsForSectionType(pageSectionType);
  const freeCandidates = [];
  if (Array.isArray(hints.freeWidgets)) {
    for (const w of hints.freeWidgets) {
      if (w && w !== "container" && !freeCandidates.includes(w)) freeCandidates.push(w);
    }
  }
  const proCandidates = [];
  if (elementorProEnabled && Array.isArray(hints.proCandidates)) {
    for (const w of hints.proCandidates) {
      if (w && !proCandidates.includes(w)) proCandidates.push(w);
    }
  }
  if (!freeCandidates.includes("container")) {
    freeCandidates.push("container");
  }
  return { freeCandidates, proCandidates };
}

/**
 * Refine widget choice using live Figma evidence (free-first).
 *
 * @param {{ freeCandidates: string[], proCandidates: string[] }} lists
 * @param {object | null} figmaNode
 * @param {object} section
 * @param {object} [options]
 * @returns {{ primary: string, evidenceReason: string | null }}
 */
function pickBestCandidate(lists, figmaNode, section, options = {}) {
  const type = String(section.pageSectionType || "generic");
  const strategy = String(section.strategy || "");
  const { freeCandidates, proCandidates } = lists;
  const counts = figmaNode ? collectRoleCounts(figmaNode) : {};

  if (strategy === "png_fallback" || strategy === "svg_fallback") {
    return { primary: "image", evidenceReason: strategy };
  }

  if (type === SECTION_TYPES.FORM) {
    const ev = proWidgetEvidence(figmaNode, "form", section, options);
    if (ev.qualifies) {
      return { primary: "form", evidenceReason: ev.reason };
    }
    return { primary: "form", evidenceReason: "form section (no field evidence; html fallback when Pro off)" };
  }

  if (type === SECTION_TYPES.FAQ) {
    for (const w of ["accordion", "toggle", "icon-list"]) {
      if (!proCandidates.includes(w)) continue;
      const ev = proWidgetEvidence(figmaNode, w, section, options);
      if (ev.qualifies) return { primary: w, evidenceReason: ev.reason };
    }
    return { primary: "container", evidenceReason: "FAQ → free composite" };
  }

  if (type === SECTION_TYPES.HEADER || type === SECTION_TYPES.NAV_BAR) {
    for (const w of ["nav-menu", "mega-menu"]) {
      if (!proCandidates.includes(w)) continue;
      const ev = proWidgetEvidence(figmaNode, w, section, options);
      if (ev.qualifies) return { primary: w, evidenceReason: ev.reason };
    }
    return { primary: "container", evidenceReason: "nav → free composite" };
  }

  if (type === SECTION_TYPES.PRICING) {
    const row = figmaNode ? detectRepeatedRow(figmaNode) : { repeated: 0 };
    if (row.repeated >= 2) {
      for (const w of ["price-table", "price-list"]) {
        if (!proCandidates.includes(w)) continue;
        const ev = proWidgetEvidence(figmaNode, w, section, options);
        if (ev.qualifies) return { primary: w, evidenceReason: ev.reason };
      }
    }
    return { primary: "container", evidenceReason: "pricing → free composite" };
  }

  if (type === SECTION_TYPES.TESTIMONIAL_CAROUSEL) {
    const picked = pickProWidgetWithEvidence(proCandidates, figmaNode, section, options);
    if (picked.widget) return { primary: picked.widget, evidenceReason: picked.evidence?.reason || null };
    return { primary: "container", evidenceReason: "testimonial carousel → composite" };
  }

  if (type === SECTION_TYPES.TESTIMONIAL) {
    const ev = proWidgetEvidence(figmaNode, "testimonial", section, options);
    if (ev.qualifies && proCandidates.includes("testimonial")) {
      return { primary: "testimonial", evidenceReason: ev.reason };
    }
    return { primary: "container", evidenceReason: "testimonial → composite" };
  }

  if (type === SECTION_TYPES.GALLERY && counts.images >= 4) {
    const picked = pickProWidgetWithEvidence(
      proCandidates.filter((w) => w === "gallery" || w === "media-carousel"),
      figmaNode,
      section,
      options,
    );
    if (picked.widget) return { primary: picked.widget, evidenceReason: picked.evidence?.reason || null };
    return { primary: "container", evidenceReason: "gallery → composite" };
  }

  if (type === SECTION_TYPES.LOGO_STRIP && proCandidates.includes("media-carousel")) {
    const ev = proWidgetEvidence(figmaNode, "media-carousel", section, options);
    if (ev.qualifies) return { primary: "media-carousel", evidenceReason: ev.reason };
    return { primary: "container", evidenceReason: "logo strip → composite" };
  }

  if (type === SECTION_TYPES.STATS) {
    const ev = proWidgetEvidence(figmaNode, "counter", section, options);
    if (ev.qualifies && proCandidates.includes("counter")) {
      return { primary: "counter", evidenceReason: ev.reason };
    }
    return { primary: "container", evidenceReason: "stats → composite" };
  }

  if (type === SECTION_TYPES.HERO_BG) {
    const ev = proWidgetEvidence(figmaNode, "slides", section, options);
    if (ev.qualifies && proCandidates.includes("slides")) {
      return { primary: "slides", evidenceReason: ev.reason };
    }
    return { primary: "container", evidenceReason: "hero_bg → composite" };
  }

  if (type === SECTION_TYPES.CTA) {
    const ev = proWidgetEvidence(figmaNode, "call-to-action", section, options);
    if (ev.qualifies && proCandidates.includes("call-to-action")) {
      return { primary: "call-to-action", evidenceReason: ev.reason };
    }
    return { primary: "container", evidenceReason: "cta → composite" };
  }

  if (
    (type === SECTION_TYPES.ICON_CARDS || type === SECTION_TYPES.FEATURE_GRID) &&
    counts.icons >= 2
  ) {
    const ev = proWidgetEvidence(figmaNode, "icon-box", section, options);
    if (ev.qualifies && proCandidates.includes("icon-box")) {
      return { primary: "icon-box", evidenceReason: ev.reason };
    }
    return { primary: "container", evidenceReason: "icon cards → composite" };
  }

  const picked = pickProWidgetWithEvidence(proCandidates, figmaNode, section, options);
  if (picked.widget) {
    return { primary: picked.widget, evidenceReason: picked.evidence?.reason || null };
  }

  return { primary: "container", evidenceReason: "free composite (no pro evidence)" };
}

/**
 * Whether a Pro widget may replace the section root (requires evidence + mapper support).
 *
 * @param {string} primaryWidget
 * @param {object} section
 * @param {object} [options]
 * @returns {boolean}
 */
function canUseProWidgetRoot(primaryWidget, section, options = {}) {
  if (!options.elementorProEnabled) return false;
  if (!isProWidget(primaryWidget)) return false;
  if (!mapperSupportsProWidgetRoot(primaryWidget)) return false;
  const ev = proWidgetEvidence(options.figmaNode, primaryWidget, section, options);
  return ev.qualifies;
}

/**
 * @param {object} section Plan section (partial ok)
 * @param {object | null} figmaNode
 * @param {{ elementorProEnabled?: boolean, wordpressMenuSlug?: string }} [options]
 * @returns {object}
 */
function selectWidgetPlan(section, figmaNode, options = {}) {
  const elementorProEnabled = Boolean(options.elementorProEnabled);
  const selectorOptions = {
    elementorProEnabled,
    wordpressMenuSlug: options.wordpressMenuSlug,
    figmaNode,
  };
  const pageSectionType = String(section?.pageSectionType || SECTION_TYPES.GENERIC);
  const strategy = String(section?.strategy || "editable_elementor");
  const lists = candidateWidgetsForType(pageSectionType, elementorProEnabled);

  if (strategy === "manual_review") {
    return normalizeWidgetPlan({
      primaryWidget: "html",
      effectiveWidget: "html",
      renderMode: RENDER_MODES.MANUAL_REVIEW,
      requiresPro: false,
      proEnabled: elementorProEnabled,
      confidence: 0.5,
      reason: "manual_review strategy",
      alternates: [],
      widgetStack: ["html"],
    });
  }

  if (strategy === "png_fallback" || strategy === "svg_fallback") {
    return normalizeWidgetPlan({
      primaryWidget: "image",
      effectiveWidget: "image",
      renderMode: RENDER_MODES.FALLBACK_ASSET,
      requiresPro: false,
      proEnabled: elementorProEnabled,
      confidence: 0.9,
      reason: `${strategy} section uses raster widget`,
      alternates: [],
      widgetStack: ["image"],
    });
  }

  const { primary: primaryWidget, evidenceReason } = pickBestCandidate(lists, figmaNode, section, selectorOptions);
  const { effectiveWidget, requiresPro, proAvailable } = resolveEffectiveWidget(primaryWidget, elementorProEnabled);
  const desc = getWidgetDescriptor(primaryWidget);
  let confidence = Number(section.pageSectionConfidence || 0.55);
  if (requiresPro && !proAvailable) {
    confidence = Math.min(confidence, 0.65);
  }

  if (strategy === "hybrid") {
    return normalizeWidgetPlan({
      primaryWidget: "container",
      effectiveWidget: "container",
      renderMode: RENDER_MODES.FREE_COMPOSITE,
      requiresPro: false,
      proEnabled: elementorProEnabled,
      confidence: Number(section.pageSectionConfidence || 0.6),
      reason: "hybrid composite with background asset + preserved children",
      alternates: buildAlternates(lists, primaryWidget, elementorProEnabled),
      widgetStack: buildWidgetStack(RENDER_MODES.FREE_COMPOSITE, "container", "container", figmaNode),
      proWidgetHint: primaryWidget !== "container" ? primaryWidget : null,
      proEvidenceReason: evidenceReason,
    });
  }

  if (requiresPro && !proAvailable && (primaryWidget === "form" || primaryWidget === "login")) {
    return normalizeWidgetPlan({
      primaryWidget,
      effectiveWidget: "html",
      renderMode: RENDER_MODES.FREE_WIDGET,
      requiresPro: true,
      proEnabled: false,
      confidence: Math.min(confidence, 0.6),
      reason: `${pageSectionType} → ${primaryWidget} needs Pro; html placeholder`,
      alternates: buildAlternates(lists, primaryWidget, elementorProEnabled),
      widgetStack: ["html"],
    });
  }

  const useProRoot =
    strategy === "editable_elementor" &&
    canUseProWidgetRoot(primaryWidget, section, selectorOptions);

  const useSingleFree =
    !useProRoot &&
    desc &&
    desc.structure === "single_widget" &&
    desc.tier === "free" &&
    effectiveWidget !== "container";

  let renderMode = RENDER_MODES.FREE_COMPOSITE;
  if (useProRoot) {
    renderMode = RENDER_MODES.PRO_WIDGET;
  } else if (useSingleFree) {
    renderMode = RENDER_MODES.FREE_WIDGET;
  } else if (effectiveWidget === "container" || primaryWidget === "container") {
    renderMode = RENDER_MODES.FREE_COMPOSITE;
  } else if (requiresPro && !useProRoot) {
    renderMode = RENDER_MODES.FREE_COMPOSITE;
  }

  const resolvedEffective =
    useProRoot ? primaryWidget : effectiveWidget === "container" || primaryWidget === "container" ? "container" : effectiveWidget;

  return normalizeWidgetPlan({
    primaryWidget: useProRoot ? primaryWidget : primaryWidget === "container" ? "container" : resolvedEffective,
    effectiveWidget: resolvedEffective,
    renderMode,
    requiresPro,
    proEnabled: elementorProEnabled,
    confidence,
    reason: buildReason(pageSectionType, primaryWidget, resolvedEffective, renderMode, elementorProEnabled, evidenceReason),
    alternates: buildAlternates(lists, primaryWidget, elementorProEnabled),
    widgetStack: buildWidgetStack(renderMode, primaryWidget, resolvedEffective, figmaNode),
    proWidgetHint: useProRoot ? null : requiresPro ? primaryWidget : null,
    proEvidenceReason: evidenceReason,
  });
}

/**
 * @param {{ freeCandidates: string[], proCandidates: string[] }} lists
 * @param {string} primary
 * @param {boolean} elementorProEnabled
 */
function buildAlternates(lists, primary, elementorProEnabled) {
  const all = [...lists.freeCandidates, ...lists.proCandidates].filter((w) => w !== primary && w !== "container");
  return all.slice(0, 3).map((widget) => {
    const { effectiveWidget, requiresPro } = resolveEffectiveWidget(widget, elementorProEnabled);
    return { widget, effectiveWidget, requiresPro, confidence: 0.35 };
  });
}

/**
 * @param {string} renderMode
 * @param {string} primary
 * @param {string} effective
 * @param {object | null} figmaNode
 */
function buildWidgetStack(renderMode, primary, effective, figmaNode) {
  if (renderMode === RENDER_MODES.PRO_WIDGET) {
    return [primary];
  }
  if (renderMode === RENDER_MODES.FREE_WIDGET) {
    return [effective];
  }
  const counts = figmaNode ? collectRoleCounts(figmaNode) : {};
  const stack = ["container"];
  if (counts.headings > 0) stack.push("heading");
  if (counts.textBlocks > 0) stack.push("text-editor");
  if (counts.images > 0) stack.push("image");
  if (counts.buttons > 0) stack.push("button");
  if (counts.icons > 0) stack.push("icon");
  return [...new Set(stack)];
}

function buildReason(type, primary, effective, renderMode, proEnabled, evidenceReason) {
  if (renderMode === RENDER_MODES.PRO_WIDGET) {
    return `${type} → ${primary} (Pro, ${evidenceReason || "evidence"})`;
  }
  if (isProWidget(primary) && !proEnabled) {
    return `${type} → ${primary} unavailable; using ${effective}`;
  }
  if (evidenceReason) {
    return `${type} → ${effective} (${renderMode}; ${evidenceReason})`;
  }
  return `${type} → ${effective} (${renderMode})`;
}

/**
 * @param {unknown} raw
 */
function normalizeWidgetPlan(raw) {
  const w = raw && typeof raw === "object" ? raw : {};
  return {
    primaryWidget: String(w.primaryWidget || "container"),
    effectiveWidget: String(w.effectiveWidget || w.primaryWidget || "container"),
    renderMode: String(w.renderMode || RENDER_MODES.FREE_COMPOSITE),
    requiresPro: Boolean(w.requiresPro),
    proEnabled: Boolean(w.proEnabled),
    confidence: Math.max(0, Math.min(1, Number(w.confidence || 0))),
    reason: String(w.reason || ""),
    alternates: Array.isArray(w.alternates)
      ? w.alternates.map((a) => ({
          widget: String(a.widget || ""),
          effectiveWidget: String(a.effectiveWidget || ""),
          requiresPro: Boolean(a.requiresPro),
          confidence: Math.max(0, Math.min(1, Number(a.confidence || 0))),
        }))
      : [],
    widgetStack: Array.isArray(w.widgetStack) ? w.widgetStack.map((id) => String(id)) : [],
    proWidgetHint: w.proWidgetHint != null ? String(w.proWidgetHint) : null,
    proEvidenceReason: w.proEvidenceReason != null ? String(w.proEvidenceReason) : null,
  };
}

module.exports = {
  RENDER_MODES,
  selectWidgetPlan,
  candidateWidgetsForType,
  pickBestCandidate,
  canUseProWidgetRoot,
  normalizeWidgetPlan,
};
