/**
 * Elementor layout recipes keyed by inferPattern kind (Phase 4).
 * Mapper and IR share this table so diagnostics and output stay aligned.
 */

const DEFAULT_RECIPE = {
  id: "flex_default",
  equalColumnWidths: false,
  skipFlexItemHeuristics: false,
  centeredTitleRow: false,
  mediaSplit: false,
  rowAlignment: null,
};

/** @type {Record<string, Partial<typeof DEFAULT_RECIPE>>} */
const RECIPES_BY_INFER_KIND = {
  generic: {},
  single_heading_row: {
    id: "header_centered_title",
    centeredTitleRow: true,
    rowAlignment: { justifyContent: "center", alignItems: "center" },
  },
  header_mixed_row: {
    id: "header_mixed_row",
    rowAlignment: { justifyContent: "space-between", alignItems: "center" },
  },
  media_text_split: {
    id: "hero_media_text_split",
    skipFlexItemHeuristics: true,
    mediaSplit: true,
  },
  repeated_cards_row: {
    id: "card_row_equal",
    equalColumnWidths: true,
    skipFlexItemHeuristics: true,
    rowAlignment: { justifyContent: "space-between", alignItems: "stretch" },
  },
  logo_strip: {
    id: "logo_strip_row",
    equalColumnWidths: true,
    skipFlexItemHeuristics: true,
    rowAlignment: { justifyContent: "space-between", alignItems: "center" },
  },
  equal_columns_row: {
    id: "footer_equal_columns",
    equalColumnWidths: true,
    skipFlexItemHeuristics: true,
    rowAlignment: { justifyContent: "space-between", alignItems: "stretch" },
  },
  simple_faq: { id: "faq_text_column" },
  text_list_column: { id: "text_list_column" },
  text_cluster: { id: "text_cluster" },
  stacked_sections: { id: "stacked_sections" },
};

function mergeRecipe(inferKind) {
  const kind = String(inferKind || "generic");
  const patch = RECIPES_BY_INFER_KIND[kind] || RECIPES_BY_INFER_KIND.generic;
  const merged = { ...DEFAULT_RECIPE, ...patch };
  merged.id = patch?.id || DEFAULT_RECIPE.id;
  return merged;
}

/**
 * @param {{ kind?: string, mediaIndex?: number, textIndex?: number } | null | undefined} pattern
 */
function resolveRecipeForPattern(pattern) {
  const kind = pattern && typeof pattern === "object" ? String(pattern.kind || "generic") : "generic";
  return mergeRecipe(kind);
}

/**
 * Compact recipe annotation for IR nodes.
 * @param {{ kind?: string }} pattern
 */
function irRecipeFromPattern(pattern) {
  return { id: resolveRecipeForPattern(pattern).id };
}

function recipeUsesEqualColumnWidths(recipe) {
  return Boolean(recipe?.equalColumnWidths);
}

function recipeSkipsFlexItemHeuristics(recipe) {
  return Boolean(recipe?.skipFlexItemHeuristics);
}

function recipeCenteredTitleRow(recipe) {
  return Boolean(recipe?.centeredTitleRow);
}

/**
 * @param {typeof DEFAULT_RECIPE} recipe
 * @param {{ direction?: string }} layout
 */
function recipeRowAlignment(recipe, layout) {
  if (!recipe?.rowAlignment || layout?.direction !== "row") {
    return null;
  }
  return recipe.rowAlignment;
}

/**
 * Row flex child width % for media/text hero splits. `current` is already the share of
 * summed child widths from Figma bounds (see applyRowSizing); we keep that instead of
 * forcing a generic 60/40 split so images and copy columns match the file.
 *
 * @param {typeof DEFAULT_RECIPE} recipe
 * @param {{ kind?: string, mediaIndex?: number, textIndex?: number }} pattern
 * @param {number} index
 * @param {number} current
 */
function recipeMediaSplitPercentage(_recipe, _pattern, _index, current) {
  return current;
}

module.exports = {
  DEFAULT_RECIPE,
  RECIPES_BY_INFER_KIND,
  resolveRecipeForPattern,
  irRecipeFromPattern,
  recipeUsesEqualColumnWidths,
  recipeSkipsFlexItemHeuristics,
  recipeCenteredTitleRow,
  recipeRowAlignment,
  recipeMediaSplitPercentage,
};
