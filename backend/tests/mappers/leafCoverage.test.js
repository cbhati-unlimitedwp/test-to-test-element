const test = require("node:test");
const assert = require("node:assert/strict");
const {
  detectComponent,
  shouldPromoteImageToWidget,
  shouldConvertImageToContainerBackground,
  shouldRenderImageAsMediaColumn,
} = require("../../src/utils/componentRules");
const { mapToElementor } = require("../../src/mappers/elementorMapper");

test("image in a horizontal row with text sibling becomes a media-column container", () => {
  const parent = {
    id: "row",
    name: "Two-Columns",
    role: "section",
    layout: "horizontal",
    bounds: { x: 0, y: 0, width: 1920, height: 720 },
    children: [],
  };
  const textCol = {
    id: "txt",
    role: "section",
    bounds: { x: 0, y: 0, width: 768, height: 720 },
    children: [
      { id: "h1", role: "heading", text: "Hello", bounds: { width: 600, height: 60 } },
      { id: "p1", role: "text", text: "body", bounds: { width: 600, height: 100 } },
    ],
  };
  const img = {
    id: "img",
    role: "image",
    image: { base64: "abc", format: "png" },
    bounds: { x: 768, y: 0, width: 1152, height: 715 },
    children: [],
  };
  parent.children = [textCol, img];

  assert.equal(
    shouldRenderImageAsMediaColumn(img, parent, { direction: "row" }),
    true,
    "image alongside text in a row should be a media column",
  );
  assert.equal(
    shouldRenderImageAsMediaColumn(img, parent, { direction: "column" }),
    false,
    "vertical stack should NOT trigger media column",
  );

  const tinyImg = { ...img, bounds: { x: 768, y: 0, width: 60, height: 60 } };
  assert.equal(
    shouldRenderImageAsMediaColumn(tinyImg, parent, { direction: "row" }),
    false,
    "small icon-sized image must not become a media column",
  );
});

test("leaf image nodes promote to image widget not background container", () => {
  const node = {
    id: "img:leaf",
    role: "image",
    image: { base64: "abc", format: "png" },
    bounds: { width: 1152, height: 715 },
    children: [],
  };
  assert.equal(shouldConvertImageToContainerBackground(node), false);
  assert.equal(shouldPromoteImageToWidget(node), true);
});

test("detectComponent classifies feature list as icon-list", () => {
  const type = detectComponent({
    name: "Features List",
    text: "Our solutions:\nGas Station Occupancy\nLicense Plate Detection",
  });
  assert.equal(type, "icon-list");
});

test("detectComponent classifies bullet list as icon-list", () => {
  const type = detectComponent({
    name: "Our solutions:",
    text: "Our solutions:\nGas Station Occupancy\nLicense Plate Detection\nFall Detection",
  });
  assert.equal(type, "icon-list");
});

test("detectComponent keeps long copy as text-editor", () => {
  const type = detectComponent({
    role: "text",
    text: "A".repeat(150),
    styles: { fontSize: 18 },
  });
  assert.equal(type, "text");
});

test("mapToElementor emits image widget for large image leaf", () => {
  const el = mapToElementor(
    {
      id: "img:1",
      name: "Photo",
      role: "image",
      image: { base64: "abc", format: "png" },
      bounds: { width: 640, height: 480 },
      styles: { width: 640, height: 480 },
    },
    true,
  );
  assert.equal(el.widgetType, "image");
});

test("mapToElementor emits heading for short large type", () => {
  const el = mapToElementor(
    {
      id: "h:1",
      name: "Title",
      role: "heading",
      text: "Solutions Overview",
      styles: { fontSize: 48 },
    },
    true,
  );
  assert.equal(el.widgetType, "heading");
});
