const test = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveRecipeForPattern,
  recipeUsesEqualColumnWidths,
  recipeSkipsFlexItemHeuristics,
  recipeRowAlignment,
  recipeMediaSplitPercentage,
} = require("../../src/ir/patternRecipes");

test("recipe: media_text_split passes through Figma-derived row % and skips flex heuristics", () => {
  const recipe = resolveRecipeForPattern({ kind: "media_text_split", mediaIndex: 0, textIndex: 1 });
  assert.equal(recipe.id, "hero_media_text_split");
  assert.equal(recipeSkipsFlexItemHeuristics(recipe), true);
  const pattern = { mediaIndex: 0, textIndex: 1 };
  assert.equal(recipeMediaSplitPercentage(recipe, pattern, 0, 52.5), 52.5);
  assert.equal(recipeMediaSplitPercentage(recipe, pattern, 1, 47.5), 47.5);
});

test("recipe: card row and logo strip use equal column widths", () => {
  assert.equal(recipeUsesEqualColumnWidths(resolveRecipeForPattern({ kind: "repeated_cards_row" })), true);
  assert.equal(recipeUsesEqualColumnWidths(resolveRecipeForPattern({ kind: "logo_strip" })), true);
  assert.equal(recipeUsesEqualColumnWidths(resolveRecipeForPattern({ kind: "generic" })), false);
});

test("recipe: header_mixed_row row alignment for horizontal layouts", () => {
  const recipe = resolveRecipeForPattern({ kind: "header_mixed_row" });
  assert.deepEqual(recipeRowAlignment(recipe, { direction: "row" }), {
    justifyContent: "space-between",
    alignItems: "center",
  });
  assert.equal(recipeRowAlignment(recipe, { direction: "column" }), null);
});
