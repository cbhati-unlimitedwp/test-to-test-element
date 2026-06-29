const test = require("node:test");
const assert = require("node:assert/strict");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

function sectionSemantic() {
  return { role: "section", confidence: 0.9, inferredFrom: ["fixture"] };
}

test("row FILL child gets Elementor flex grow AND an explicit flex-basis (so a sibling column is not collapsed to 0%)", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "row-root",
        name: "Row",
        type: "section",
        role: "section",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 800, height: 120 },
        styles: {
          width: 800,
          height: 120,
          itemSpacing: 16,
          primaryAxisAlignItems: "MIN",
          counterAxisAlignItems: "MIN",
        },
        raw: {
          layout: {
            visible: true,
            layoutWrap: "NO_WRAP",
          },
        },
        semantic: sectionSemantic(),
        children: [
          {
            id: "col-hug",
            name: "Sidebar",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 0, y: 0, width: 200, height: 100 },
            styles: { width: 200, height: 100 },
            raw: {
              layout: {
                layoutPositioning: "AUTO",
                layoutSizingHorizontal: "HUG",
                layoutSizingVertical: "FIXED",
              },
            },
            semantic: sectionSemantic(),
            children: [],
          },
          {
            id: "col-fill",
            name: "Main",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 216, y: 0, width: 584, height: 100 },
            styles: { width: 584, height: 100 },
            raw: {
              layout: {
                layoutPositioning: "AUTO",
                layoutSizingHorizontal: "FILL",
                layoutSizingVertical: "FIXED",
                layoutGrow: 1,
              },
            },
            semantic: sectionSemantic(),
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.elements.length, 2);
  const hug = root.elements[0];
  const fill = root.elements[1];
  assert.equal(hug.settings.width.unit, "px");
  assert.equal(hug.settings.width.size, 200);
  assert.equal(hug.settings._flex_size, "none");
  // FILL+layoutGrow row child: must use `_flex_size: custom` so Elementor
  // honors the flex-basis from the recipe-computed `_inline_size` /  `width`.
  // We must NOT clobber width to undefined: the previous behavior set
  // `_flex_size: custom + _flex_shrink: 0` with no basis, which collapsed
  // any sibling column to 0% in the published page (image hidden behind
  // a full-width content column — Services v9 bug).
  assert.ok(fill.settings._flex_size === "grow" || fill.settings._flex_size === "custom");
  if (fill.settings._flex_size === "custom") {
    // Either applyRowSizing supplied an explicit `_inline_size` from bounds,
    // OR layoutSizing preserved the existing % width so Elementor can derive
    // a basis. Both shapes are acceptable; the unacceptable shape is
    // "_flex_size: custom" with no basis at all + shrink:0.
    const hasInlineSize = Boolean(fill.settings._inline_size?.size);
    const hasPercentWidth = fill.settings.width?.unit === "%" && Number(fill.settings.width?.size) > 0;
    assert.ok(
      hasInlineSize || hasPercentWidth,
      "FILL+grow row child must keep a flex-basis (either _inline_size or percent width).",
    );
    assert.notEqual(
      fill.settings._flex_shrink,
      0,
      "FILL+grow row child must not pin flex-shrink to 0 (would collapse the sibling column).",
    );
  }
});

test("two-column row (content + image) emits explicit flex basis on BOTH columns so neither collapses to 0%", () => {
  // Reproduces the Services v9 bug: content-box took 100% in Elementor and
  // the image column was pushed off-screen because the row siblings had
  // `_flex_size: custom + _flex_shrink: 0` with no basis at all.
  const payload = {
    exportedAt: "2026-05-22T00:00:00.000Z",
    selection: [
      {
        id: "row",
        name: "Two-Columns-Image-Content",
        type: "section",
        role: "section",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 1000, height: 500 },
        styles: {
          width: 1000,
          height: 500,
          itemSpacing: 24,
          primaryAxisAlignItems: "MIN",
          counterAxisAlignItems: "MIN",
        },
        raw: { layout: { visible: true, layoutWrap: "NO_WRAP" } },
        semantic: sectionSemantic(),
        children: [
          {
            id: "content-box",
            name: "Content-Box",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 0, y: 0, width: 400, height: 500 },
            styles: { width: 400, height: 500 },
            raw: {
              layout: {
                layoutPositioning: "AUTO",
                layoutSizingHorizontal: "FILL",
                layoutSizingVertical: "FIXED",
                layoutGrow: 1,
              },
            },
            semantic: sectionSemantic(),
            children: [
              {
                id: "headline",
                name: "Headline",
                type: "text",
                role: "text",
                text: "Solutions Overview",
                layout: "none",
                bounds: { x: 0, y: 0, width: 380, height: 32 },
                styles: { fontSize: 28, textAlign: "LEFT" },
                raw: { layout: { layoutPositioning: "AUTO" } },
                semantic: { role: "text", confidence: 0.95, inferredFrom: ["fixture"] },
                children: [],
              },
              {
                id: "subhead",
                name: "Subhead",
                type: "text",
                role: "text",
                text: "Solutions that deliver immediate ROI.",
                layout: "none",
                bounds: { x: 0, y: 40, width: 380, height: 28 },
                styles: { fontSize: 18, textAlign: "LEFT" },
                raw: { layout: { layoutPositioning: "AUTO" } },
                semantic: { role: "text", confidence: 0.95, inferredFrom: ["fixture"] },
                children: [],
              },
            ],
          },
          {
            id: "media",
            name: "Image",
            type: "image",
            role: "image",
            layout: "none",
            bounds: { x: 424, y: 0, width: 576, height: 500 },
            styles: { width: 576, height: 500 },
            image: { format: "png", base64: "AAA", alt: "" },
            raw: {
              layout: {
                layoutPositioning: "AUTO",
                layoutSizingHorizontal: "FILL",
                layoutSizingVertical: "FIXED",
                layoutGrow: 1,
              },
            },
            semantic: { role: "image", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const row = result.elementorDocument.content[0];
  assert.equal(row.elements.length, 2);
  const [content, image] = row.elements;

  function basisOf(el) {
    const inline = el.settings._inline_size?.size;
    const widthPct = el.settings.width?.unit === "%" ? el.settings.width.size : null;
    return Number(inline ?? widthPct ?? 0);
  }

  const contentBasis = basisOf(content);
  const imageBasis = basisOf(image);

  assert.ok(contentBasis > 0, "content column must have a flex basis (>0).");
  assert.ok(imageBasis > 0, "image column must have a flex basis (>0).");
  assert.ok(
    contentBasis + imageBasis >= 95 && contentBasis + imageBasis <= 105,
    `column basis sum should be ~100% (got ${contentBasis + imageBasis}).`,
  );
  assert.notEqual(content.settings._flex_shrink, 0, "content column must not pin flex-shrink:0.");
  assert.notEqual(image.settings._flex_shrink, 0, "image column must not pin flex-shrink:0.");
});

test("absolute auto-layout child gets position and pixel offsets", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "row-abs",
        name: "Row",
        type: "section",
        role: "section",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 400, height: 80 },
        styles: { width: 400, height: 80, itemSpacing: 8 },
        semantic: sectionSemantic(),
        children: [
          {
            id: "inline",
            name: "Text",
            type: "text",
            role: "text",
            text: "Hello",
            layout: "none",
            bounds: { x: 0, y: 0, width: 80, height: 24 },
            styles: { fontSize: 16, textAlign: "LEFT" },
            raw: { layout: { layoutPositioning: "AUTO" } },
            semantic: { role: "text", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
          {
            id: "badge",
            name: "Badge",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 300, y: 10, width: 72, height: 28 },
            styles: { width: 72, height: 28, backgroundColor: "#00aa00ff" },
            raw: { layout: { layoutPositioning: "ABSOLUTE" }, geometry: { zIndex: 4 } },
            semantic: sectionSemantic(),
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.settings.position, "relative");
  const badge = root.elements[1];
  assert.ok(badge);
  assert.equal(badge.elType, "container");
  assert.equal(badge.settings.position, "absolute");
  assert.equal(badge.settings._offset_x.size, 300);
  assert.equal(badge.settings._offset_y.size, 10);
  assert.equal(badge.settings.width.unit, "px");
  assert.equal(badge.settings.width.size, 72);
  assert.equal(badge.settings.z_index, 4);
});

test("Figma layoutWrap maps to container flex_wrap", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "wrap-row",
        name: "Wrap Row",
        type: "section",
        role: "section",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 600, height: 200 },
        styles: { width: 600, height: 200, itemSpacing: 12 },
        raw: { layout: { layoutWrap: "WRAP" } },
        semantic: sectionSemantic(),
        children: [
          makeCard("w1", 0),
          makeCard("w2", 200),
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.settings.flex_wrap, "wrap");
});

test("equal-width footer columns get equal percent widths and gap", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "footer-row",
        name: "Footer",
        type: "section",
        role: "section",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 920, height: 320 },
        styles: { width: 920, height: 320, itemSpacing: 24 },
        raw: { layout: { layoutWrap: "NO_WRAP" } },
        semantic: sectionSemantic(),
        children: [
          {
            id: "col1",
            name: "Col1",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 0, y: 0, width: 200, height: 280 },
            styles: { width: 200, height: 280 },
            raw: { layout: { layoutPositioning: "AUTO" } },
            semantic: sectionSemantic(),
            children: [],
          },
          {
            id: "col2",
            name: "Col2",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 216, y: 0, width: 200, height: 95 },
            styles: { width: 200, height: 95 },
            raw: { layout: { layoutPositioning: "AUTO" } },
            semantic: sectionSemantic(),
            children: [],
          },
          {
            id: "col3",
            name: "Col3",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 432, y: 0, width: 200, height: 200 },
            styles: { width: 200, height: 200 },
            raw: { layout: { layoutPositioning: "AUTO" } },
            semantic: sectionSemantic(),
            children: [],
          },
          {
            id: "col4",
            name: "Col4",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 648, y: 0, width: 200, height: 140 },
            styles: { width: 200, height: 140 },
            raw: { layout: { layoutPositioning: "AUTO" } },
            semantic: sectionSemantic(),
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.elements.length, 4);
  assert.equal(root.settings.gap, "24");
  assert.equal(root.settings.justify_content, "space-between");
  for (const column of root.elements) {
    assert.equal(column.settings.width.unit, "%");
    assert.equal(column.settings.width.size, 25);
  }
});

function makeCard(id, x) {
  return {
    id,
    name: "Card",
    type: "section",
    role: "section",
    layout: "vertical",
    bounds: { x, y: 0, width: 180, height: 100 },
    styles: { width: 180, height: 100 },
    raw: { layout: { layoutPositioning: "AUTO" } },
    semantic: sectionSemantic(),
    children: [],
  };
}
