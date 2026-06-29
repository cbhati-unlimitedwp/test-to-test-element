const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { resolveRootSectionLayoutSettings } = require("../src/utils/rootContainerLayout");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("resolveRootSectionLayoutSettings boxes desktop-width sections", () => {
  assert.deepEqual(resolveRootSectionLayoutSettings({ styles: { width: 1200 } }, false), {
    content_width: "boxed",
    width: { unit: "px", size: 1200, sizes: [] },
  });
  assert.deepEqual(resolveRootSectionLayoutSettings({ styles: { width: 1600 } }, false), {
    content_width: "full",
  });
  assert.deepEqual(resolveRootSectionLayoutSettings({ styles: { width: 1200 } }, true), {});
});

test("simple heading root container uses boxed content_width", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/simple-heading-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.settings.content_width, "boxed");
  assert.equal(root.settings.width.size, 1200);
});
