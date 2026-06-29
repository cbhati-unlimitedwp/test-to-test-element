const test = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveAssetStrategy,
  resolveTokenStrategy,
  shouldApplyKitGlobals,
  shouldUploadSelectionMedia,
  isDecorativeAssetNode,
} = require("../../src/planner/exportStrategies");

test("resolveAssetStrategy reads payload and export nested values", () => {
  assert.equal(resolveAssetStrategy({ assetStrategy: "inline" }), "inline");
  assert.equal(resolveAssetStrategy({ export: { assetStrategy: "fallback_only" } }), "fallback_only");
  assert.equal(resolveAssetStrategy({}), "upload");
});

test("resolveTokenStrategy handles page_only alias", () => {
  assert.equal(resolveTokenStrategy({ tokenStrategy: "page_only" }), "page_only");
  assert.equal(resolveTokenStrategy({ tokenStrategy: "preview" }), "preview");
  assert.equal(shouldApplyKitGlobals({ tokenStrategy: "preview" }), false);
  assert.equal(shouldApplyKitGlobals({ tokenStrategy: "global" }), true);
});

test("shouldUploadSelectionMedia respects inline and skip_decorative", () => {
  const imageNode = { role: "image", image: { base64: "abc" }, name: "Photo" };
  assert.equal(shouldUploadSelectionMedia(imageNode, "inline"), false);
  assert.equal(shouldUploadSelectionMedia(imageNode, "upload"), true);
  assert.equal(
    shouldUploadSelectionMedia({ role: "icon", image: { base64: "x" }, name: "icon" }, "skip_decorative"),
    false,
  );
  assert.ok(isDecorativeAssetNode({ role: "icon", name: "Star" }));
});
