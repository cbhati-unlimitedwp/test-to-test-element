const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { buildElementorPageSettingsFromDesignTokens } = require("../src/utils/elementorKitTokens");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("buildElementorPageSettingsFromDesignTokens emits :root CSS variables", () => {
  const settings = buildElementorPageSettingsFromDesignTokens({
    version: "1.0",
    colors: [{ id: "color-1", hex: "#111111", roles: ["text"] }],
    typography: [{ id: "type-1", fontFamily: "Inter", fontSize: 24, fontWeight: 700 }],
  });
  assert.ok(settings?.custom_css);
  assert.match(settings.custom_css, /--figma-color-1:\s*#111111/);
  assert.match(settings.custom_css, /--figma-type-1-family/);
  assert.match(settings.custom_css, /--figma-type-1-size:\s*24px/);
});

test("convertSelectionToElementor sets page_settings.custom_css when tokens exist", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/nested-mobile-only-frame-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  assert.ok(result.elementorDocument.page_settings?.custom_css);
  assert.ok(result.diagnostics.rubric);
  assert.equal(typeof result.diagnostics.rubric.pass, "boolean");
});
