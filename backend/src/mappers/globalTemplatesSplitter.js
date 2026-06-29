/**
 * Global templates splitter — Phase F1.
 *
 * Detects header / footer sections in the Elementor document and conversion
 * plan, lifts them out, and emits them as separate `templates.header` and
 * `templates.footer` blocks. The remaining page content becomes the "body"
 * which renders with Elementor Canvas (no theme chrome) so the WordPress
 * theme builder owns the global header + footer instead.
 *
 * Pure: no I/O, no globals. Safe to call after `buildElementorPage`.
 */

const { createElementId } = require("../utils/elementId");
const {
  buildTemplateKey,
  buildTemplateTitle,
  buildTemplatePostSlug,
  buildNavMenuSlug,
} = require("../utils/globalTemplatesIdentity");

const HEADER_TYPES = new Set(["header", "nav_bar"]);
const FOOTER_TYPES = new Set(["footer", "footer_links", "legal"]);

/**
 * Find the top-level Elementor element whose deterministic id matches the
 * Figma source node id. The mapper hashes either `<sourceId>` or
 * `<sourceId>-root` (wrapped root case), so we try both.
 *
 * Also checks the first nested child's id, since some sections render as a
 * wrapper container with a single inner element.
 *
 * @param {object[]} elements
 * @param {string} sourceNodeId
 * @returns {number} index, or -1 when not found
 */
function findRootElementIndexForSourceId(elements, sourceNodeId) {
  if (!Array.isArray(elements) || !sourceNodeId) return -1;
  const candidates = new Set([
    createElementId(String(sourceNodeId)),
    createElementId(`${sourceNodeId}-root`),
  ]);
  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i];
    if (!el || typeof el !== "object") continue;
    if (candidates.has(String(el.id || ""))) {
      return i;
    }
    if (Array.isArray(el.elements)) {
      for (const child of el.elements) {
        if (child && candidates.has(String(child.id || ""))) {
          return i;
        }
      }
    }
  }
  return -1;
}

/**
 * Recursively pick the first depth-1 section whose `pageSectionType` matches
 * one of `types`. Returns the matched plan section or null.
 *
 * @param {object[]} sections
 * @param {Set<string>} types
 * @returns {object | null}
 */
function findFirstSectionByPageType(sections, types) {
  if (!Array.isArray(sections)) return null;
  for (const section of sections) {
    if (!section || typeof section !== "object") continue;
    const type = String(section.pageSectionType || "");
    if (types.has(type)) {
      return section;
    }
    const nested = findFirstSectionByPageType(section.children, types);
    if (nested) return nested;
  }
  return null;
}

/**
 * Collect nav links from a header plan section subtree.
 * Heuristic: text children inside a horizontal row whose text is short (<= 24
 * chars), with no children of their own. Returns up to 8 unique labels.
 *
 * @param {object | null} headerSection
 * @returns {Array<{ label: string }>}
 */
function collectNavLinksFromHeaderPlan(headerSection) {
  if (!headerSection) return [];
  const labels = [];
  const seen = new Set();

  function walk(node) {
    if (!node || typeof node !== "object") return;
    const text = readNodeText(node);
    if (text && text.length > 0 && text.length <= 24 && (!node.children || node.children.length === 0)) {
      const key = text.toLowerCase();
      if (!seen.has(key) && !/^(login|sign in|sign up|get started|book a demo)$/i.test(text)) {
        seen.add(key);
        labels.push({ label: text });
      }
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child);
    }
  }

  walk(headerSection);
  return labels.slice(0, 8);
}

function readNodeText(node) {
  if (!node) return "";
  if (typeof node.text === "string") return node.text.trim();
  if (typeof node.name === "string" && /^(home|about|services|products|solutions|blog|contact|pricing|features|company|resources|docs|support)$/i.test(node.name.trim())) {
    return node.name.trim();
  }
  return "";
}

/**
 * Split an Elementor document + conversion plan into:
 *   - body Elementor content (without header/footer top-level elements)
 *   - templates.header / templates.footer (each with their own `content`,
 *     plus `key`, `title`, `postSlug` from `identity`)
 *   - navMenu (auto-derived from header text labels), with a per-design slug
 *
 * Idempotent: calling twice on the result is a no-op.
 *
 * @param {object} elementorDocument
 * @param {object} conversionPlan
 * @param {{
 *   identity?: {
 *     projectSlug?: string,
 *     designSlug?: string,
 *     pageSlug?: string,
 *     headerFooterMode?: string,
 *     applyTemplatesGlobally?: boolean,
 *     globalScope?: "this-page" | "site",
 *     importRunId?: string,
 *   }
 * }} [options]
 * @returns {{
 *   bodyContent: object[],
 *   templates: {
 *     header: object | null,
 *     footer: object | null,
 *   },
 *   navMenu: object | null,
 *   diagnostics: object,
 * }}
 */
function splitGlobalTemplates(elementorDocument, conversionPlan, options = {}) {
  const identity = options.identity || {};
  const projectSlug = String(identity.projectSlug || "default");
  const designSlug = String(identity.designSlug || "design");
  const headerFooterMode = String(identity.headerFooterMode || "smart_auto");

  const diagnostics = {
    enabled: true,
    headerFound: false,
    footerFound: false,
    navItemCount: 0,
    projectSlug,
    designSlug,
    headerFooterMode,
    reasons: [],
  };

  if (headerFooterMode === "skip_header_footer") {
    diagnostics.reasons.push("mode=skip_header_footer");
    return {
      bodyContent: Array.isArray(elementorDocument?.content) ? elementorDocument.content.slice() : [],
      templates: { header: null, footer: null },
      navMenu: null,
      diagnostics,
    };
  }

  if (!elementorDocument || !Array.isArray(elementorDocument.content)) {
    diagnostics.enabled = false;
    diagnostics.reasons.push("no-content");
    return {
      bodyContent: [],
      templates: { header: null, footer: null },
      navMenu: null,
      diagnostics,
    };
  }

  const planSections = Array.isArray(conversionPlan?.sections) ? conversionPlan.sections : [];
  const headerSection = findFirstSectionByPageType(planSections, HEADER_TYPES);
  const footerSection = findFirstSectionByPageType(planSections, FOOTER_TYPES);

  const bodyContent = elementorDocument.content.slice();
  let header = null;
  let footer = null;

  if (headerSection?.sourceNodeId) {
    const idx = findRootElementIndexForSourceId(bodyContent, headerSection.sourceNodeId);
    if (idx >= 0) {
      const [removed] = bodyContent.splice(idx, 1);
      header = buildTemplateEnvelope({
        content: [removed],
        sourceNodeId: String(headerSection.sourceNodeId),
        sectionName: headerSection.name,
        kind: "header",
        projectSlug,
        designSlug,
      });
      diagnostics.headerFound = true;
    } else {
      diagnostics.reasons.push(`header-plan-no-element:${headerSection.sourceNodeId}`);
    }
  } else {
    diagnostics.reasons.push("no-header-section");
  }

  if (footerSection?.sourceNodeId) {
    const idx = findRootElementIndexForSourceId(bodyContent, footerSection.sourceNodeId);
    if (idx >= 0) {
      const [removed] = bodyContent.splice(idx, 1);
      footer = buildTemplateEnvelope({
        content: [removed],
        sourceNodeId: String(footerSection.sourceNodeId),
        sectionName: footerSection.name,
        kind: "footer",
        projectSlug,
        designSlug,
      });
      diagnostics.footerFound = true;
    } else {
      diagnostics.reasons.push(`footer-plan-no-element:${footerSection.sourceNodeId}`);
    }
  } else {
    diagnostics.reasons.push("no-footer-section");
  }

  const navItems = collectNavLinksFromHeaderPlan(headerSection);
  const navMenu =
    navItems.length > 0
      ? {
          slug: buildNavMenuSlug({ projectSlug, designSlug }),
          name: `Figma · ${projectSlug} / ${designSlug}`,
          items: navItems,
          key: `${projectSlug}__${designSlug}__nav`,
        }
      : null;
  if (navMenu) diagnostics.navItemCount = navMenu.items.length;

  return {
    bodyContent,
    templates: { header, footer },
    navMenu,
    diagnostics,
  };
}

/**
 * @param {{
 *   content: object[],
 *   sourceNodeId: string,
 *   sectionName: string | undefined,
 *   kind: "header" | "footer",
 *   projectSlug: string,
 *   designSlug: string,
 * }} args
 */
function buildTemplateEnvelope(args) {
  return {
    content: args.content,
    sourceNodeId: args.sourceNodeId,
    name: args.sectionName ? String(args.sectionName) : `Figma ${args.kind}`,
    kind: args.kind,
    key: buildTemplateKey({
      projectSlug: args.projectSlug,
      designSlug: args.designSlug,
      kind: args.kind,
    }),
    title: buildTemplateTitle({
      projectSlug: args.projectSlug,
      designSlug: args.designSlug,
      kind: args.kind,
    }),
    postSlug: buildTemplatePostSlug({
      projectSlug: args.projectSlug,
      designSlug: args.designSlug,
      kind: args.kind,
    }),
  };
}

module.exports = {
  splitGlobalTemplates,
  findRootElementIndexForSourceId,
  findFirstSectionByPageType,
  collectNavLinksFromHeaderPlan,
  HEADER_TYPES,
  FOOTER_TYPES,
};
