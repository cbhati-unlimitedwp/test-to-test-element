/**
 * Per-design global-templates identity (Phase F2).
 *
 * Resolves the slugs, mode, scope, and run id that the rest of the pipeline
 * uses to build isolated Elementor Theme Builder templates and nav menus
 * across many imported designs on the same WordPress site.
 *
 * Pure helpers — no Figma / WP / fs dependencies. Safe in any context.
 */

const HEADER_FOOTER_MODES = Object.freeze([
  "smart_auto",
  "create_new_templates",
  "reuse_existing_templates",
  "replace_existing_templates",
  "skip_header_footer",
]);

const EXPORT_TYPES = Object.freeze(["page", "header", "footer"]);

const GLOBAL_SCOPES = Object.freeze(["this-page", "site"]);

/**
 * Lowercase, hyphenated, no consecutive hyphens, trimmed, max 60 chars.
 * Mirrors WordPress `sanitize_title` closely enough that the same string
 * survives the round-trip.
 *
 * @param {unknown} input
 * @param {string} fallback
 * @returns {string}
 */
function slugify(input, fallback = "") {
  const raw = typeof input === "string" ? input : input == null ? "" : String(input);
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 60);
  if (cleaned) return cleaned;
  if (fallback) {
    return slugify(fallback, "");
  }
  return "";
}

/**
 * Build a stable key that identifies a header/footer template for a given
 * design within a project. Used as the dedup key on the WP side
 * (`_figma_template_key` post meta).
 *
 * @param {{ projectSlug: string, designSlug: string, kind: "header" | "footer" }} args
 * @returns {string}
 */
function buildTemplateKey({ projectSlug, designSlug, kind }) {
  const project = slugify(projectSlug, "default");
  const design = slugify(designSlug, "design");
  const k = kind === "footer" ? "footer" : "header";
  return `${project}__${design}__${k}`;
}

/**
 * Build the nav-menu slug used for the WP nav menu *and* by the Elementor
 * nav-menu widget in the header template. Per-design so two designs never
 * share menu items.
 *
 * @param {{ projectSlug: string, designSlug: string }} args
 * @returns {string}
 */
function buildNavMenuSlug({ projectSlug, designSlug }) {
  const project = slugify(projectSlug, "default");
  const design = slugify(designSlug, "design");
  return `figma-${project}-${design}`;
}

/**
 * Build a human-readable template post title.
 *
 * @param {{ projectSlug: string, designSlug: string, kind: "header" | "footer" }} args
 * @returns {string}
 */
function buildTemplateTitle({ projectSlug, designSlug, kind }) {
  const project = slugify(projectSlug, "default");
  const design = slugify(designSlug, "design");
  const k = kind === "footer" ? "footer" : "header";
  return `Figma · ${project} / ${design} · ${k}`;
}

/**
 * Build the WP `post_name` (URL slug) for the template post.
 *
 * @param {{ projectSlug: string, designSlug: string, kind: "header" | "footer" }} args
 * @returns {string}
 */
function buildTemplatePostSlug({ projectSlug, designSlug, kind }) {
  const project = slugify(projectSlug, "default");
  const design = slugify(designSlug, "design");
  const k = kind === "footer" ? "footer" : "header";
  return `figma-${project}-${design}-${k}`;
}

/**
 * Normalize the `wordpress` block of an incoming payload into the canonical
 * shape the rest of the pipeline expects.
 *
 * Defaults intentionally favour test-safety:
 *   - `headerFooterMode = "smart_auto"`
 *   - `applyTemplatesGlobally = false`
 *   - `globalScope = "this-page"` (only used when applyTemplatesGlobally=true)
 *   - `exportType = "page"`
 *
 * @param {object | null | undefined} raw
 * @returns {{
 *   enabled: boolean,
 *   projectSlug: string,
 *   designSlug: string,
 *   pageSlug: string,
 *   importRunId: string,
 *   exportType: "page" | "header" | "footer",
 *   headerFooterMode: typeof HEADER_FOOTER_MODES[number],
 *   applyTemplatesGlobally: boolean,
 *   globalScope: "this-page" | "site",
 *   warnings: string[],
 * }}
 */
function normalizeWordpressIdentity(raw) {
  const w = raw && typeof raw === "object" ? raw : {};
  const warnings = [];

  const projectSlugRaw = w.projectSlug ?? w.project ?? "default";
  const projectSlug = slugify(projectSlugRaw, "default");
  if (slugify(projectSlugRaw) !== projectSlug) {
    warnings.push(`projectSlug sanitized to "${projectSlug}"`);
  }

  const designSlugRaw = w.designSlug ?? w.design ?? w.pageTitle ?? "design";
  const designSlug = slugify(designSlugRaw, "design");
  if (!designSlugRaw) warnings.push("designSlug missing; defaulted to 'design'");

  const pageSlugRaw = w.pageSlug ?? w.slug ?? w.pageTitle ?? designSlug;
  const pageSlug = slugify(pageSlugRaw, designSlug || "page");

  const exportType = EXPORT_TYPES.includes(String(w.exportType || ""))
    ? String(w.exportType)
    : "page";

  const headerFooterMode = HEADER_FOOTER_MODES.includes(String(w.headerFooterMode || ""))
    ? String(w.headerFooterMode)
    : "smart_auto";

  const applyTemplatesGlobally = w.applyTemplatesGlobally === true;
  const globalScope = GLOBAL_SCOPES.includes(String(w.globalScope || ""))
    ? String(w.globalScope)
    : "this-page";

  // importRunId is *not* auto-generated here — the Figma plugin assigns one
  // per export so the same payload replays deterministically through the
  // backend pipeline (`replay.test.js` depends on this).
  const importRunId =
    typeof w.importRunId === "string" && w.importRunId.trim()
      ? w.importRunId.trim().slice(0, 64)
      : "";

  if (applyTemplatesGlobally && globalScope === "site") {
    warnings.push(
      "applyTemplatesGlobally + globalScope=site will assign these templates site-wide; existing global header/footer may be overridden by Elementor's display-conditions order.",
    );
  }

  return {
    enabled: Boolean(w.enabled),
    projectSlug,
    designSlug,
    pageSlug,
    importRunId,
    exportType,
    headerFooterMode,
    applyTemplatesGlobally,
    globalScope,
    warnings,
  };
}

function generateImportRunId() {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 8);
  return `run_${ts}_${rnd}`;
}

module.exports = {
  HEADER_FOOTER_MODES,
  EXPORT_TYPES,
  GLOBAL_SCOPES,
  slugify,
  buildTemplateKey,
  buildNavMenuSlug,
  buildTemplateTitle,
  buildTemplatePostSlug,
  normalizeWordpressIdentity,
  generateImportRunId,
};
