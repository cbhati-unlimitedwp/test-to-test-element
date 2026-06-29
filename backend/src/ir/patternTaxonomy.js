/**
 * Stable ids aligned with docs/SUPPORTED_PATTERNS_V1.md (Phase 0 scope).
 * Used on IR for rubrics, compact diagnostics, and future Elementor recipe routing.
 */

const INFER_KIND_TO_SUPPORTED_V1 = {
  media_text_split: ["hero_split"],
  repeated_cards_row: ["card_grid"],
  logo_strip: ["card_grid"],
  equal_columns_row: ["footer_columns"],
  stacked_sections: ["stacked_sections"],
  simple_faq: ["simple_faq"],
  text_cluster: ["text_stack"],
  text_list_column: ["text_stack"],
  single_heading_row: ["header_row"],
  header_mixed_row: ["header_row"],
};

/**
 * @param {{ kind: string, pattern: { kind?: string }, regionFlavor?: string | null }} partial
 * @returns {string[]}
 */
function supportedV1ForPartialIr(partial) {
  const tags = new Set();
  const inferKind = partial?.pattern && typeof partial.pattern === "object" ? String(partial.pattern.kind || "") : "";
  const mapped = INFER_KIND_TO_SUPPORTED_V1[inferKind];
  if (mapped) {
    for (const t of mapped) {
      tags.add(t);
    }
  }
  const kind = String(partial?.kind || "");
  if (kind === "button") {
    tags.add("buttons");
  }
  if (kind === "image" || kind === "video") {
    tags.add("images_and_video");
  }
  if (kind === "region" && partial?.regionFlavor === "background-image") {
    tags.add("images_and_video");
  }
  return Array.from(tags).sort();
}

module.exports = {
  INFER_KIND_TO_SUPPORTED_V1,
  supportedV1ForPartialIr,
};
