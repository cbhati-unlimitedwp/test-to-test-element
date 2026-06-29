/**
 * Phase 4 — Elementor Free + Pro widget catalogue.
 *
 * Single source of truth for widget ids, tiers, and free fallbacks when Pro
 * is not available on the WordPress site.
 */

const WIDGET_TIERS = Object.freeze({
  FREE: "free",
  PRO: "pro",
});

/**
 * @typedef {object} WidgetDescriptor
 * @property {string} id Elementor widget type id
 * @property {string} tier 'free' | 'pro'
 * @property {string} label Human label
 * @property {'container_composite'|'single_widget'|'hybrid_background'} structure
 * @property {string | null} freeFallback Widget id when Pro unavailable
 * @property {boolean} supportsChildren Whether mapper may nest Figma children inside
 */

/** @type {Record<string, WidgetDescriptor>} */
const WIDGET_CATALOGUE = Object.freeze({
  container: {
    id: "container",
    tier: WIDGET_TIERS.FREE,
    label: "Container",
    structure: "container_composite",
    freeFallback: null,
    supportsChildren: true,
  },
  heading: { id: "heading", tier: WIDGET_TIERS.FREE, label: "Heading", structure: "single_widget", freeFallback: null, supportsChildren: false },
  "text-editor": { id: "text-editor", tier: WIDGET_TIERS.FREE, label: "Text Editor", structure: "single_widget", freeFallback: null, supportsChildren: false },
  image: { id: "image", tier: WIDGET_TIERS.FREE, label: "Image", structure: "single_widget", freeFallback: null, supportsChildren: false },
  button: { id: "button", tier: WIDGET_TIERS.FREE, label: "Button", structure: "single_widget", freeFallback: null, supportsChildren: false },
  icon: { id: "icon", tier: WIDGET_TIERS.FREE, label: "Icon", structure: "single_widget", freeFallback: null, supportsChildren: false },
  video: { id: "video", tier: WIDGET_TIERS.FREE, label: "Video", structure: "single_widget", freeFallback: null, supportsChildren: false },
  spacer: { id: "spacer", tier: WIDGET_TIERS.FREE, label: "Spacer", structure: "single_widget", freeFallback: null, supportsChildren: false },
  divider: { id: "divider", tier: WIDGET_TIERS.FREE, label: "Divider", structure: "single_widget", freeFallback: null, supportsChildren: false },
  html: { id: "html", tier: WIDGET_TIERS.FREE, label: "HTML", structure: "single_widget", freeFallback: null, supportsChildren: false },
  shortcode: { id: "shortcode", tier: WIDGET_TIERS.FREE, label: "Shortcode", structure: "single_widget", freeFallback: null, supportsChildren: false },
  "icon-list": {
    id: "icon-list",
    tier: WIDGET_TIERS.FREE,
    label: "Icon List",
    structure: "single_widget",
    freeFallback: null,
    supportsChildren: false,
  },
  "nav-menu": {
    id: "nav-menu",
    tier: WIDGET_TIERS.PRO,
    label: "Nav Menu",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  "mega-menu": {
    id: "mega-menu",
    tier: WIDGET_TIERS.PRO,
    label: "Mega Menu",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  form: {
    id: "form",
    tier: WIDGET_TIERS.PRO,
    label: "Form",
    structure: "single_widget",
    freeFallback: "html",
    supportsChildren: false,
  },
  slides: {
    id: "slides",
    tier: WIDGET_TIERS.PRO,
    label: "Slides",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: true,
  },
  "animated-headline": {
    id: "animated-headline",
    tier: WIDGET_TIERS.PRO,
    label: "Animated Headline",
    structure: "single_widget",
    freeFallback: "heading",
    supportsChildren: false,
  },
  gallery: {
    id: "gallery",
    tier: WIDGET_TIERS.PRO,
    label: "Gallery",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  "media-carousel": {
    id: "media-carousel",
    tier: WIDGET_TIERS.PRO,
    label: "Media Carousel",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  "price-table": {
    id: "price-table",
    tier: WIDGET_TIERS.PRO,
    label: "Price Table",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: true,
  },
  "price-list": {
    id: "price-list",
    tier: WIDGET_TIERS.PRO,
    label: "Price List",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  accordion: {
    id: "accordion",
    tier: WIDGET_TIERS.PRO,
    label: "Accordion",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: true,
  },
  toggle: {
    id: "toggle",
    tier: WIDGET_TIERS.PRO,
    label: "Toggle",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: true,
  },
  "testimonial-carousel": {
    id: "testimonial-carousel",
    tier: WIDGET_TIERS.PRO,
    label: "Testimonial Carousel",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: true,
  },
  testimonial: {
    id: "testimonial",
    tier: WIDGET_TIERS.PRO,
    label: "Testimonial",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  reviews: {
    id: "reviews",
    tier: WIDGET_TIERS.PRO,
    label: "Reviews",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  "call-to-action": {
    id: "call-to-action",
    tier: WIDGET_TIERS.PRO,
    label: "Call To Action",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: true,
  },
  "icon-box": {
    id: "icon-box",
    tier: WIDGET_TIERS.PRO,
    label: "Icon Box",
    structure: "single_widget",
    freeFallback: "icon",
    supportsChildren: false,
  },
  "flip-box": {
    id: "flip-box",
    tier: WIDGET_TIERS.PRO,
    label: "Flip Box",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: true,
  },
  counter: {
    id: "counter",
    tier: WIDGET_TIERS.PRO,
    label: "Counter",
    structure: "single_widget",
    freeFallback: "heading",
    supportsChildren: false,
  },
  posts: {
    id: "posts",
    tier: WIDGET_TIERS.PRO,
    label: "Posts",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  "loop-grid": {
    id: "loop-grid",
    tier: WIDGET_TIERS.PRO,
    label: "Loop Grid",
    structure: "single_widget",
    freeFallback: "container",
    supportsChildren: false,
  },
  lottie: {
    id: "lottie",
    tier: WIDGET_TIERS.PRO,
    label: "Lottie",
    structure: "single_widget",
    freeFallback: "image",
    supportsChildren: false,
  },
});

const FREE_WIDGET_IDS = Object.freeze(
  Object.values(WIDGET_CATALOGUE)
    .filter((w) => w.tier === WIDGET_TIERS.FREE)
    .map((w) => w.id),
);

const PRO_WIDGET_IDS = Object.freeze(
  Object.values(WIDGET_CATALOGUE)
    .filter((w) => w.tier === WIDGET_TIERS.PRO)
    .map((w) => w.id),
);

/**
 * @param {string} widgetId
 * @returns {WidgetDescriptor | null}
 */
function getWidgetDescriptor(widgetId) {
  return WIDGET_CATALOGUE[String(widgetId || "")] || null;
}

/**
 * Resolve the widget id that will actually render on the site.
 *
 * @param {string} widgetId
 * @param {boolean} elementorProEnabled
 * @returns {{ effectiveWidget: string, requiresPro: boolean, proAvailable: boolean }}
 */
function resolveEffectiveWidget(widgetId, elementorProEnabled) {
  const desc = getWidgetDescriptor(widgetId);
  if (!desc) {
    return { effectiveWidget: "container", requiresPro: false, proAvailable: elementorProEnabled };
  }
  if (desc.tier === WIDGET_TIERS.PRO && !elementorProEnabled) {
    return {
      effectiveWidget: desc.freeFallback || "container",
      requiresPro: true,
      proAvailable: false,
    };
  }
  return { effectiveWidget: desc.id, requiresPro: desc.tier === WIDGET_TIERS.PRO, proAvailable: elementorProEnabled };
}

/**
 * @param {string} widgetId
 * @returns {boolean}
 */
function isProWidget(widgetId) {
  const desc = getWidgetDescriptor(widgetId);
  return Boolean(desc && desc.tier === WIDGET_TIERS.PRO);
}

/**
 * @param {string} widgetId
 * @returns {boolean}
 */
function mapperSupportsProWidgetRoot(widgetId) {
  const supported = new Set([
    "nav-menu",
    "form",
    "html",
    "accordion",
    "toggle",
    "icon-list",
    "price-table",
    "testimonial-carousel",
    "gallery",
    "call-to-action",
    "counter",
    "animated-headline",
    "slides",
    "testimonial",
  ]);
  return supported.has(String(widgetId || ""));
}

module.exports = {
  WIDGET_TIERS,
  WIDGET_CATALOGUE,
  FREE_WIDGET_IDS,
  PRO_WIDGET_IDS,
  getWidgetDescriptor,
  resolveEffectiveWidget,
  isProWidget,
  mapperSupportsProWidgetRoot,
};
