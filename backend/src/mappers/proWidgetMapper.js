/**
 * Phase 4 — build Elementor Pro (and Pro-fallback) widget roots from widgetPlan.
 */

const { RENDER_MODES } = require("../planner/widgetSelector");
const { collectTextStats } = require("../planner/sectionSignals");
const { evidenceAnimatedHeadline } = require("../planner/proWidgetEvidence");
const { createElementId } = require("../utils/elementId");

const PRO_WIDGET_CSS_PREFIX = "fe-widget";

/**
 * @param {object | null} planEntry
 * @returns {boolean}
 */
function shouldRenderProWidgetRoot(planEntry) {
  const wp = planEntry?.widgetPlan;
  return Boolean(wp && wp.renderMode === RENDER_MODES.PRO_WIDGET && wp.proEnabled);
}

/**
 * @param {object | null} planEntry
 * @returns {boolean}
 */
function shouldRenderProFallbackWidget(planEntry) {
  const wp = planEntry?.widgetPlan;
  return Boolean(
    wp &&
      wp.requiresPro &&
      !wp.proEnabled &&
      (wp.effectiveWidget === "html" || wp.effectiveWidget === "shortcode"),
  );
}

/**
 * @param {string} nodeId
 * @param {string} widgetType
 * @param {string} [extraClass]
 */
function makeId(nodeId, widgetType) {
  return createElementId(`${nodeId}-${widgetType}`);
}

/**
 * Find a Figma child id to replace with a Pro widget (never the section root).
 *
 * @param {object} node
 * @param {string} widgetType
 * @returns {string | null}
 */
function findProReplacementNodeId(node, widgetType) {
  const type = String(widgetType || "");
  let best = null;
  let bestScore = -1;

  function walk(n, depth = 0) {
    if (!n || typeof n !== "object") return;
    const id = String(n.id || "");
    const role = String(n.role || n.semantic?.role || "").toLowerCase();
    const text = String(n.text || "").trim();
    const fs = Number(n.styles?.fontSize || 0);
    let score = 0;

    if (type === "animated-headline") {
      if (role === "heading") score += 10;
      if (fs >= 22) score += 5;
      if (text.length > 0 && text.length <= 120) score += 3;
      if (/animat|rotat|typing/i.test(String(n.name || ""))) score += 8;
    } else if (type === "nav-menu") {
      if (text.length > 0 && text.length <= 24) score += 4;
    } else if (type === "counter") {
      if (/\d/.test(text)) score += 6;
    }

    if (score > bestScore && id) {
      bestScore = score;
      best = id;
    }
    for (const c of Array.isArray(n.children) ? n.children : []) {
      walk(c, depth + 1);
    }
  }

  walk(node);
  return bestScore > 0 ? best : null;
}

/**
 * Insert/replace Pro widget alongside free children (never swallow the section).
 *
 * @param {object[]} childElements
 * @param {object[]} figmaChildren
 * @param {object} proWidget
 * @param {string | null} replaceNodeId
 * @returns {object[]}
 */
function applyProWidgetSiblingPlacement(childElements, figmaChildren, proWidget, replaceNodeId) {
  if (!proWidget) return childElements;
  if (replaceNodeId) {
    const targetElementId = createElementId(replaceNodeId);
    let replaced = false;
    const mapped = childElements.map((el) => {
      if (el.id === targetElementId) {
        replaced = true;
        return proWidget;
      }
      return el;
    });
    if (replaced) return mapped;
  }
  return [...childElements, proWidget];
}

/**
 * @param {object} node
 * @param {boolean} isInner
 * @param {object} planEntry
 * @returns {object | null}
 */
function tryBuildProWidgetSection(node, isInner, planEntry, options = {}) {
  const wp = planEntry?.widgetPlan;
  if (!wp) {
    return null;
  }

  if (shouldRenderProFallbackWidget(planEntry)) {
    return buildHtmlPlaceholderWidget(node, isInner, wp);
  }

  if (!shouldRenderProWidgetRoot(planEntry)) {
    return null;
  }

  const widget = String(wp.primaryWidget || wp.effectiveWidget || "");
  switch (widget) {
    case "nav-menu":
      return buildNavMenuWidget(node, isInner, wp, options);
    case "form":
      return buildFormWidget(node, isInner, wp);
    case "accordion":
      return buildAccordionWidget(node, isInner, wp);
    case "toggle":
      return buildToggleWidget(node, isInner, wp);
    case "icon-list":
      return buildIconListFromFaqRows(node, isInner, wp);
    case "counter":
      return buildCounterWidget(node, isInner, wp);
    case "animated-headline":
      return buildAnimatedHeadlineWidget(node, isInner, wp);
    case "call-to-action":
      return buildCallToActionWidget(node, isInner, wp);
    case "gallery":
      return buildGalleryWidget(node, isInner, wp);
    case "slides":
      return buildSlidesWidget(node, isInner, wp);
    case "price-table":
      return buildPriceTableWidget(node, isInner, wp);
    case "testimonial-carousel":
      return buildTestimonialCarouselWidget(node, isInner, wp);
    case "testimonial":
      return buildTestimonialWidget(node, isInner, wp);
    default:
      return null;
  }
}

function buildNavMenuWidget(node, isInner, wp, options = {}) {
  const menuSlug = String(options.wordpressMenuSlug || "").trim();
  if (!menuSlug) {
    return null;
  }
  return {
    id: makeId(node.id, "nav-menu"),
    elType: "widget",
    widgetType: "nav-menu",
    isInner,
    settings: {
      menu: menuSlug,
      layout: "horizontal",
      align: "center",
      pointer: "underline",
      animation_line: "fade",
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-nav-menu`,
    },
    elements: [],
  };
}

// Phase F1 — broaden form field detection so static Figma forms that label
// inputs with placeholder text (e.g. "Email", "Your message") are recognised.
const FIELD_LABEL_PATTERN = /^(name|first ?name|last ?name|full ?name|email|e-?mail|phone|mobile|tel|company|organi[sz]ation|subject|topic|message|comment|inquiry|enquir(y|ies)|address|city|state|zip|postal|country|website|url)\b/i;
const FIELD_PLACEHOLDER_PATTERN = /^(enter your|your |type your |please enter|email address|phone number)/i;
const SUBMIT_PATTERN = /^(submit|send|book|request|sign ?up|subscribe|get started|contact us|message us|continue|next)\b/i;

function inferFormFieldType(label) {
  const lower = String(label || "").toLowerCase();
  if (/email|e-?mail/.test(lower)) return "email";
  if (/phone|mobile|tel/.test(lower)) return "tel";
  if (/message|comment|inquiry|enquir/.test(lower)) return "textarea";
  if (/url|website/.test(lower)) return "url";
  if (/country|state|topic|subject/.test(lower)) return "select";
  return "text";
}

function looksLikeFieldRect(n) {
  const h = Number(n.bounds?.height || 0);
  const w = Number(n.bounds?.width || 0);
  return h >= 24 && h <= 100 && w >= 90;
}

function pickFieldLabelFromChildren(n) {
  if (!n || !Array.isArray(n.children)) return null;
  for (const c of n.children) {
    const text = typeof c?.text === "string" ? c.text.trim() : "";
    if (!text) continue;
    if (FIELD_LABEL_PATTERN.test(text) || FIELD_PLACEHOLDER_PATTERN.test(text)) {
      return text;
    }
  }
  return null;
}

function detectFormFields(node) {
  const fields = [];
  const seenIds = new Set();

  function pushField(sourceId, label, opts = {}) {
    if (sourceId && seenIds.has(sourceId)) return;
    if (sourceId) seenIds.add(sourceId);
    const cleaned = String(label || "Field")
      .replace(/^(enter your|your |type your |please enter)\s*/i, "")
      .replace(/\binput\b|\bfield\b/gi, "")
      .trim() || "Field";
    fields.push({
      custom_id: `field_${fields.length}`,
      field_type: opts.fieldType || inferFormFieldType(cleaned),
      field_label: cleaned.charAt(0).toUpperCase() + cleaned.slice(1),
      required: opts.required ? "true" : "",
      placeholder: opts.placeholder || "",
    });
  }

  function walk(n) {
    if (!n) return;
    const name = String(n.name || "").trim();
    const nameLower = name.toLowerCase();
    const hasText = typeof n.text === "string" && n.text.trim().length > 0;
    const isSubmitLike =
      (hasText && SUBMIT_PATTERN.test(n.text.trim())) ||
      SUBMIT_PATTERN.test(nameLower) ||
      /button/.test(nameLower);

    if (isSubmitLike) {
      // Skip submit buttons entirely; they're not form fields.
      return;
    }

    const required = /required|\*/.test(nameLower);

    if (looksLikeFieldRect(n)) {
      // Case A: rectangle with placeholder text on the rect itself
      if (hasText) {
        const text = n.text.trim();
        if (FIELD_LABEL_PATTERN.test(text) || FIELD_PLACEHOLDER_PATTERN.test(text)) {
          pushField(n.id, text, { required, placeholder: text });
          return;
        }
      }
      // Case B: container with a known-label text child (most common in Figma)
      const labelFromChild = pickFieldLabelFromChildren(n);
      if (labelFromChild) {
        pushField(n.id, labelFromChild, { required, placeholder: labelFromChild });
        return;
      }
      // Case C: empty rectangle whose own name looks like a field label
      if (!hasText && FIELD_LABEL_PATTERN.test(name)) {
        pushField(n.id, name, { required });
        return;
      }
      // Case D: empty rectangle whose name contains 'input'/'field' (legacy)
      if (!hasText && /input|field/.test(nameLower)) {
        const label = nameLower.replace(/input|field/gi, "").trim();
        if (label) {
          pushField(n.id, label, { required });
          return;
        }
      }
    }

    for (const c of n.children || []) walk(c);
  }
  walk(node);
  return fields;
}

function buildFormWidget(node, isInner, wp) {
  const formFields = detectFormFields(node);
  if (formFields.length === 0) {
    return null;
  }
  return {
    id: makeId(node.id, "form"),
    elType: "widget",
    widgetType: "form",
    isInner,
    settings: {
      form_name: String(node.name || "Contact").slice(0, 60),
      form_fields: formFields,
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-form`,
      step_next_label: "Next",
      step_previous_label: "Previous",
      button_text: "Send",
    },
    elements: [],
  };
}

function buildHtmlPlaceholderWidget(node, isInner, wp) {
  const label = String(wp.primaryWidget || "form");
  return {
    id: makeId(node.id, "html"),
    elType: "widget",
    widgetType: "html",
    isInner,
    settings: {
      html: `<div class="${PRO_WIDGET_CSS_PREFIX}-placeholder"><p><strong>${label}</strong> requires Elementor Pro. Add the Pro widget in Elementor or connect a form plugin shortcode.</p></div>`,
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-placeholder`,
    },
    elements: [],
  };
}

function buildIconListFromFaqRows(node, isInner, wp) {
  const items = [];
  const kids = Array.isArray(node.children) ? node.children : [];
  for (let i = 0; i < Math.min(kids.length, 12); i += 1) {
    const row = kids[i];
    const stats = collectTextStats(row);
    const text = stats.longest || row?.name || `Item ${i + 1}`;
    items.push({
      text,
      selected_icon: { value: "fas fa-chevron-down", library: "fa-solid" },
    });
  }
  if (items.length === 0) {
    return null;
  }
  return {
    id: makeId(node.id, "icon-list"),
    elType: "widget",
    widgetType: "icon-list",
    isInner,
    settings: {
      icon_list: items,
      view: "traditional",
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-icon-list`,
    },
    elements: [],
  };
}

function buildCounterWidget(node, isInner, wp) {
  const stats = collectTextStats(node);
  const ending = (stats.longest || "100").match(/\d+/)?.[0] || "100";
  return {
    id: makeId(node.id, "counter"),
    elType: "widget",
    widgetType: "counter",
    isInner,
    settings: {
      starting_number: 0,
      ending_number: Number(ending) || 100,
      duration: 2000,
      title_text: stats.longest || "",
      prefix: "",
      suffix: "",
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-counter`,
    },
    elements: [],
  };
}

function buildAnimatedHeadlineWidget(node, isInner, wp) {
  const stats = collectTextStats(node);
  const ev = evidenceAnimatedHeadline(node);
  const useHighlight = !ev.qualifies && stats.longest.length <= 48;
  const settings = {
    tag: "h2",
    css_classes: `${PRO_WIDGET_CSS_PREFIX}-animated-headline`,
  };

  if (useHighlight) {
    settings.headline_style = "highlight";
    settings.highlighted_text = stats.longest || node.name || "Headline";
    settings.before_text = "";
    settings.after_text = "";
  } else {
    const parts = (stats.allText || stats.longest || "")
      .split(/\s*[·|]\s*|\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    settings.headline_style = "rotate";
    settings.headline_text = parts[0] || "";
    settings.rotating_text = parts.slice(1).join("\n") || parts[0] || node.name || "Headline";
    settings.animation_type = "typing";
  }

  return {
    id: makeId(node.id, "animated-headline"),
    elType: "widget",
    widgetType: "animated-headline",
    isInner,
    settings,
    elements: [],
  };
}

function buildSlidesWidget(node, isInner, wp) {
  const slides = [];
  const kids = Array.isArray(node.children) ? node.children : [];
  function walk(n) {
    if (!n || slides.length >= 12) return;
    if (n.image?.base64) {
      slides.push({
        _id: `slide_${slides.length}`,
        heading: collectTextStats(n).longest || n.name || "",
        background_image: {
          url: `data:image/${n.image.format || "png"};base64,${n.image.base64}`,
        },
      });
    }
    for (const c of n.children || []) walk(c);
  }
  walk(node);
  if (kids.length >= 2) {
    for (const kid of kids) {
      if (slides.length >= 12) break;
      const img = kid.image?.base64;
      if (img) {
        slides.push({
          _id: `slide_${slides.length}`,
          heading: collectTextStats(kid).longest || kid.name || "",
          background_image: {
            url: `data:image/${kid.image.format || "png"};base64,${img}`,
          },
        });
      }
    }
  }
  if (slides.length < 2) return null;

  return {
    id: makeId(node.id, "slides"),
    elType: "widget",
    widgetType: "slides",
    isInner,
    settings: {
      slides,
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-slides`,
    },
    elements: [],
  };
}

function buildGalleryWidget(node, isInner, wp) {
  const images = [];
  function walk(n) {
    if (!n || images.length >= 24) return;
    if (n.image?.base64) {
      images.push({
        id: "",
        url: `data:image/${n.image.format || "png"};base64,${n.image.base64}`,
        alt: n.image.alt || n.name || "",
      });
    }
    for (const c of n.children || []) walk(c);
  }
  walk(node);
  if (images.length < 2) {
    return null;
  }
  return {
    id: makeId(node.id, "gallery"),
    elType: "widget",
    widgetType: "gallery",
    isInner,
    settings: {
      gallery: images,
      gallery_layout: "grid",
      gallery_display: "grid",
      columns: Math.min(4, images.length),
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-gallery`,
    },
    elements: [],
  };
}

/**
 * Walk children and produce { title, content } pairs for accordion/toggle.
 * Heuristic: a row with multiple text nodes → first is title, rest is content;
 * a single text node uses the whole text as the title and an empty content.
 *
 * @param {object} node
 * @returns {Array<{ title: string, content: string }>}
 */
function extractFaqLikePairs(node) {
  const pairs = [];
  const kids = Array.isArray(node?.children) ? node.children : [];
  for (let i = 0; i < Math.min(kids.length, 12); i += 1) {
    const row = kids[i];
    const texts = [];
    function collectText(n) {
      if (!n) return;
      const value = typeof n.text === "string" ? n.text : typeof n.characters === "string" ? n.characters : "";
      if (value) texts.push(value);
      for (const c of n.children || []) collectText(c);
    }
    collectText(row);
    if (texts.length === 0) {
      const stats = collectTextStats(row);
      if (stats.longest) texts.push(stats.longest);
    }
    const title = (texts.shift() || row?.name || `Item ${i + 1}`).trim();
    const content = texts.join("\n").trim();
    pairs.push({ title, content });
  }
  return pairs;
}

function buildAccordionWidget(node, isInner, wp) {
  const pairs = extractFaqLikePairs(node);
  if (pairs.length === 0) return null;
  const tab_id_prefix = `acc_${String(node.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 6)}`;
  return {
    id: makeId(node.id, "accordion"),
    elType: "widget",
    widgetType: "accordion",
    isInner,
    settings: {
      tabs: pairs.map((p, idx) => ({
        _id: `${tab_id_prefix}_${idx}`,
        tab_title: p.title.slice(0, 200),
        tab_content: p.content || p.title,
      })),
      faq_schema: "yes",
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-accordion`,
    },
    elements: [],
  };
}

function buildToggleWidget(node, isInner, wp) {
  const pairs = extractFaqLikePairs(node);
  if (pairs.length === 0) return null;
  const tab_id_prefix = `tgl_${String(node.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 6)}`;
  return {
    id: makeId(node.id, "toggle"),
    elType: "widget",
    widgetType: "toggle",
    isInner,
    settings: {
      tabs: pairs.map((p, idx) => ({
        _id: `${tab_id_prefix}_${idx}`,
        tab_title: p.title.slice(0, 200),
        tab_content: p.content || p.title,
      })),
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-toggle`,
    },
    elements: [],
  };
}

function buildCallToActionWidget(node, isInner, wp) {
  const stats = collectTextStats(node);
  const parts = stats.allText ? stats.allText.split(" · ") : [];
  return {
    id: makeId(node.id, "call-to-action"),
    elType: "widget",
    widgetType: "call-to-action",
    isInner,
    settings: {
      skin: "classic",
      title_text: parts[0] || stats.longest || node.name || "Get Started",
      description_text: parts[1] || "",
      button_text: "Learn more",
      button: {
        text: "Learn more",
        link: { url: "", is_external: "", nofollow: "" },
      },
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-cta`,
    },
    elements: [],
  };
}

/**
 * Extract texts grouped by row for a repeated-card layout.
 *
 * @param {object} node
 * @returns {string[][]}
 */
function extractRowTexts(node) {
  const rows = Array.isArray(node?.children) ? node.children : [];
  const out = [];
  for (const row of rows) {
    const texts = [];
    function walk(n) {
      const value = typeof n?.text === "string" ? n.text : typeof n?.characters === "string" ? n.characters : "";
      if (value) texts.push(value);
      for (const c of n?.children || []) walk(c);
    }
    walk(row);
    out.push(texts);
  }
  return out;
}

function buildPriceTableWidget(node, isInner, wp) {
  const texts = extractRowTexts(node)[0] || [];
  const title = texts[0] || node.name || "Plan";
  const priceMatch = (texts.join(" ").match(/\$\s*\d+[\d.,]*|\d+[\d.,]*\s*USD/i) || [])[0] || "$0";
  const featureLines = texts
    .filter((t) => !/\$/.test(t) && t !== title)
    .slice(0, 6)
    .map((text, idx) => ({
      _id: `feat_${idx}`,
      item_text: text,
    }));

  return {
    id: makeId(node.id, "price-table"),
    elType: "widget",
    widgetType: "price-table",
    isInner,
    settings: {
      heading: title,
      sub_heading: "",
      price: String(priceMatch).replace(/[^0-9.]/g, "") || "0",
      currency_symbol: "dollar",
      period: "/ month",
      features_list: featureLines,
      button_text: "Choose plan",
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-price-table`,
    },
    elements: [],
  };
}

function buildTestimonialCarouselWidget(node, isInner, wp) {
  const rows = extractRowTexts(node);
  const slides = rows
    .map((texts, idx) => ({
      _id: `slide_${idx}`,
      content: (texts[0] || "").slice(0, 600),
      name: texts[1] || "",
      title: texts[2] || "",
    }))
    .filter((slide) => slide.content || slide.name)
    .slice(0, 8);

  if (slides.length === 0) return null;

  return {
    id: makeId(node.id, "testimonial-carousel"),
    elType: "widget",
    widgetType: "testimonial-carousel",
    isInner,
    settings: {
      slides,
      slides_per_view: Math.min(3, slides.length),
      navigation: "both",
      autoplay: "yes",
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-testimonial-carousel`,
    },
    elements: [],
  };
}

function buildTestimonialWidget(node, isInner, wp) {
  const texts = extractRowTexts(node)[0] || [];
  if (texts.length === 0) return null;
  return {
    id: makeId(node.id, "testimonial"),
    elType: "widget",
    widgetType: "testimonial",
    isInner,
    settings: {
      testimonial_content: texts[0] || "",
      testimonial_name: texts[1] || "",
      testimonial_job: texts[2] || "",
      testimonial_image_position: "aside",
      css_classes: `${PRO_WIDGET_CSS_PREFIX}-testimonial`,
    },
    elements: [],
  };
}

module.exports = {
  PRO_WIDGET_CSS_PREFIX,
  tryBuildProWidgetSection,
  shouldRenderProWidgetRoot,
  shouldRenderProFallbackWidget,
  findProReplacementNodeId,
  applyProWidgetSiblingPlacement,
};
