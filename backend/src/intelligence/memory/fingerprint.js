/**
 * Deterministic, lossy section fingerprint.
 *
 * Pure function of the conversion plan + Elementor document for one section.
 * No network, no LLM. The fingerprint is the key we will retrieve on once
 * Phase B lands; in Phase A it is written to disk so we can analyze it.
 *
 * Three small principles:
 *   1. Stable: same input → identical fingerprint, every run.
 *   2. Small: signatures are short string arrays, easy to index with Jaccard.
 *   3. Privacy-safe: only structural categories + redacted text hashes.
 */

const crypto = require("crypto");

const { sha1 } = require("./schema");

function bucket(value, bands) {
  const n = Number(value || 0);
  for (let i = 0; i < bands.length; i += 1) {
    if (n <= bands[i].max) return bands[i].label;
  }
  return bands[bands.length - 1].label;
}

const WIDTH_BANDS = [
  { max: 480, label: "w:xs" },
  { max: 768, label: "w:sm" },
  { max: 1024, label: "w:md" },
  { max: 1440, label: "w:lg" },
  { max: 1920, label: "w:xl" },
  { max: Infinity, label: "w:xxl" },
];

const HEIGHT_BANDS = [
  { max: 120, label: "h:xs" },
  { max: 320, label: "h:sm" },
  { max: 640, label: "h:md" },
  { max: 960, label: "h:lg" },
  { max: 1400, label: "h:xl" },
  { max: Infinity, label: "h:xxl" },
];

const TYPO_BANDS = [
  { max: 13, label: "t:micro" },
  { max: 17, label: "t:body" },
  { max: 22, label: "t:lg" },
  { max: 32, label: "t:h3" },
  { max: 48, label: "t:h2" },
  { max: Infinity, label: "t:h1" },
];

const RATIO_BANDS = [
  { max: 0.2, label: "ratio:narrow" },
  { max: 0.4, label: "ratio:40" },
  { max: 0.55, label: "ratio:50" },
  { max: 0.7, label: "ratio:60" },
  { max: 0.85, label: "ratio:80" },
  { max: Infinity, label: "ratio:wide" },
];

function bandWidth(v) {
  return bucket(v, WIDTH_BANDS);
}
function bandHeight(v) {
  return bucket(v, HEIGHT_BANDS);
}
function bandTypo(v) {
  return bucket(v, TYPO_BANDS);
}

function ratioBand(part, whole) {
  const r = whole > 0 ? part / whole : 0;
  return bucket(r, RATIO_BANDS);
}

function walkElements(el, visit, depth = 0) {
  if (!el) return;
  visit(el, depth);
  for (const c of el.elements || []) walkElements(c, visit, depth + 1);
}

function collectChildWidgets(rootEl) {
  const widgets = [];
  walkElements(rootEl, (el) => {
    if (el.widgetType) widgets.push(el.widgetType);
  });
  return widgets;
}

function leadingText(rootEl, limit = 240) {
  let out = "";
  walkElements(rootEl, (el) => {
    if (out.length >= limit) return;
    const s = el.settings || {};
    const candidate = String(s.title || s.text || stripHtml(s.editor || "") || "").trim();
    if (candidate) {
      out += (out ? " " : "") + candidate;
    }
  });
  return out.slice(0, limit);
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {object} args
 * @param {object} args.section            entry from conversionPlan.sections[]
 * @param {object} args.elementorElement   the corresponding Elementor element
 * @returns {object} SectionFingerprint
 */
function buildSectionFingerprint({ section, elementorElement }) {
  const root = elementorElement || {};
  const settings = root.settings || {};

  // ── layout signature ────────────────────────────────────────────────
  const layoutSig = new Set();
  layoutSig.add(`type:${section?.sectionType || "generic"}`);
  layoutSig.add(`strategy:${section?.strategy || "editable_elementor"}`);
  layoutSig.add(`dir:${settings.flex_direction || "column"}`);

  const childWidths = [];
  for (const c of root.elements || []) {
    const cs = c.settings || {};
    const sz = cs.width?.size ?? cs._inline_size?.size;
    if (Number.isFinite(Number(sz))) childWidths.push(Number(sz));
  }
  layoutSig.add(`cols:${(root.elements || []).length}`);
  if (childWidths.length === 2) {
    layoutSig.add(ratioBand(childWidths[0], childWidths[0] + childWidths[1]));
  }
  const minH = Number(settings.min_height?.size ?? settings.min_height ?? 0);
  layoutSig.add(bandHeight(minH));

  // ── typography signature ────────────────────────────────────────────
  const typoSig = new Set();
  walkElements(root, (el) => {
    const s = el.settings || {};
    const size = Number(s.typography_font_size?.size ?? 0);
    if (el.widgetType === "heading" && size > 0) {
      typoSig.add(`heading:${bandTypo(size)}`);
    } else if (el.widgetType === "text-editor" && size > 0) {
      typoSig.add(`body:${bandTypo(size)}`);
    }
    const family = s.typography_font_family;
    if (family) typoSig.add(`fam:${family}`);
  });

  // ── element signature ───────────────────────────────────────────────
  const widgets = collectChildWidgets(root);
  const elementSig = new Set(widgets.map((w) => `widget:${w}`));
  const widgetCounts = {};
  for (const w of widgets) widgetCounts[w] = (widgetCounts[w] || 0) + 1;
  for (const [w, count] of Object.entries(widgetCounts)) {
    if (count >= 2) elementSig.add(`widget:${w}:n>=2`);
  }
  if (widgets.some((w) => w === "image")) elementSig.add("has:image");
  if (widgets.some((w) => w === "button")) elementSig.add("has:button");
  if (widgets.some((w) => w === "icon-list")) elementSig.add("has:icon-list");

  // ── semantics signature ─────────────────────────────────────────────
  const semanticsSig = new Set();
  if (section?.confidence != null) {
    if (section.confidence >= 0.85) semanticsSig.add("conf:high");
    else if (section.confidence >= 0.6) semanticsSig.add("conf:med");
    else semanticsSig.add("conf:low");
  }
  if (section?.pageSectionType) semanticsSig.add(`page:${section.pageSectionType}`);
  if (section?.mode) semanticsSig.add(`mode:${section.mode}`);

  // ── hashes ──────────────────────────────────────────────────────────
  const geometryHashInput = JSON.stringify({
    cols: childWidths.map((n) => Math.round(n)),
    minH: Math.round(minH),
    widgets,
  });
  const text = leadingText(root);
  const textHash = sha1(text).slice(0, 16);
  const geometryHash = sha1(geometryHashInput).slice(0, 16);

  return {
    layoutSig: [...layoutSig].sort(),
    typographySig: [...typoSig].sort(),
    elementSig: [...elementSig].sort(),
    semanticsSig: [...semanticsSig].sort(),
    geometryHash,
    textHash,
  };
}

module.exports = {
  buildSectionFingerprint,
  bandWidth,
  bandHeight,
  bandTypo,
  ratioBand,
};
