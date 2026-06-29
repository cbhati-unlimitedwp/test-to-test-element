const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { collectDesignTokensFromNodes, mergeDesignTokens } = require("../src/utils/designTokens");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("collectDesignTokensFromNodes dedupes colors and typography", () => {
  const nodes = [
    {
      styles: { textColor: "#111111", fontFamily: "Inter", fontSize: 24, fontWeight: 700 },
      children: [
        { styles: { textColor: "#111111", fontFamily: "Inter", fontSize: 16 } },
        { styles: { backgroundColor: "#f5f5f5" } },
      ],
    },
  ];
  const tokens = collectDesignTokensFromNodes(nodes);
  assert.equal(tokens.colors.length, 2);
  assert.equal(tokens.typography.length, 2);
  assert.ok(tokens.colors.some((c) => c.hex === "#111111" && c.roles.includes("text")));
});

test("mergeDesignTokens prefers payload when provided", () => {
  const derived = collectDesignTokensFromNodes([]);
  const merged = mergeDesignTokens(
    {
      version: "1.0",
      colors: [{ id: "brand", hex: "#bc5a45", roles: ["background"] }],
      typography: [],
    },
    derived,
  );
  assert.equal(merged.source, "payload");
  assert.equal(merged.colors[0].hex, "#bc5a45");
});

test("convertSelectionToElementor attaches designTokens on figmaImport", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/nested-mobile-only-frame-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  assert.ok(result.diagnostics.designTokens);
  assert.ok(result.diagnostics.designTokens.colors.length >= 2);
  assert.ok(result.elementorDocument.figmaImport?.designTokens);
  assert.ok(Number(result.elementorDocument.figmaImport.designTokens.colorCount || 0) >= 2);
  assert.ok(String(result.elementorDocument.page_settings?.custom_css || "").includes("--figma-"));
});
