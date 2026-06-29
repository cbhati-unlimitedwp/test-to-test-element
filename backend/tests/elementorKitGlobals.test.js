const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const {
  buildKitGlobalsPatchFromDesignTokens,
  summarizeKitGlobalsPatch,
} = require("../src/utils/elementorKitGlobals");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("buildKitGlobalsPatchFromDesignTokens maps colors and typography", () => {
  const patch = buildKitGlobalsPatchFromDesignTokens({
    version: "1.0",
    colors: [{ id: "color-1", hex: "#111111ff", roles: ["text"] }],
    typography: [{ id: "type-1", fontFamily: "Inter", fontSize: 24, fontWeight: 700 }],
  });
  assert.ok(patch);
  assert.equal(patch.custom_colors.length, 1);
  assert.equal(patch.custom_colors[0]._id, "figma_color_1");
  assert.equal(patch.custom_colors[0].color, "#111111ff");
  assert.equal(patch.custom_typography.length, 1);
  assert.equal(patch.custom_typography[0].typography_font_family, "Inter");
  assert.equal(patch.custom_typography[0].typography_font_size.size, 24);
});

test("summarizeKitGlobalsPatch returns counts", () => {
  const patch = buildKitGlobalsPatchFromDesignTokens({
    colors: [{ id: "c1", hex: "#fff" }],
    typography: [],
  });
  assert.deepEqual(summarizeKitGlobalsPatch(patch), { colorCount: 1, typographyCount: 0 });
});

test("convertSelectionToElementor attaches kitGlobalsPatch on figmaImport", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/nested-mobile-only-frame-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  const kit = result.elementorDocument.figmaImport?.kitGlobals;
  const patch = result.elementorDocument.figmaImport?.kitGlobalsPatch;
  assert.ok(kit && Number(kit.colorCount || 0) >= 1);
  assert.ok(patch?.custom_colors?.length >= 1);
  assert.ok(result.diagnostics.kitGlobals?.patch);
});
