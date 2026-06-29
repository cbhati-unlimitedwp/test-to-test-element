const test = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveElementorShadowAndBorder,
  figmaHexColorToRgba,
  buildCompositeBoxShadowCss,
  collectShadowEffects,
  buildBorderImageSourceFromStrokePaint,
  buildFigmaGradientBorderVendorCss,
} = require("../src/utils/effectsBorders");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("figmaHexColorToRgba parses 8-digit hex", () => {
  assert.equal(figmaHexColorToRgba("#ff000080"), "rgba(255,0,0,0.502)");
});

test("resolveElementorShadowAndBorder maps drop shadow", () => {
  const node = {
    styles: {},
    raw: {
      paint: {
        effects: [
          {
            type: "DROP_SHADOW",
            visible: true,
            color: "#00000040",
            offset: { x: 2, y: 6 },
            radius: 10,
            spread: 0,
          },
        ],
      },
    },
  };

  const settings = resolveElementorShadowAndBorder(node, { boxShadowGroup: "box_shadow", borderGroup: "border" });
  assert.equal(settings.box_shadow_box_shadow_type, "yes");
  assert.equal(settings.box_shadow_position, " ");
  assert.equal(settings.box_shadow.horizontal, 2);
  assert.equal(settings.box_shadow.vertical, 6);
  assert.equal(settings.box_shadow.blur, 10);
  assert.equal(settings.box_shadow.spread, 0);
  assert.ok(String(settings.box_shadow.color).includes("rgba"));
});

test("resolveElementorShadowAndBorder prefers drop shadow over inner", () => {
  const node = {
    raw: {
      paint: {
        effects: [
          { type: "INNER_SHADOW", visible: true, color: "#00000040", offset: { x: 0, y: 1 }, radius: 2 },
          { type: "DROP_SHADOW", visible: true, color: "#00000040", offset: { x: 0, y: 4 }, radius: 8 },
        ],
      },
    },
  };

  const settings = resolveElementorShadowAndBorder(node, { boxShadowGroup: "box_shadow", borderGroup: "border" });
  assert.equal(settings.box_shadow.vertical, 4);
  assert.equal(settings.box_shadow_position, " ");
  assert.ok(typeof settings.figma_shadow_stack_css === "string");
  assert.ok(settings.figma_shadow_stack_css.includes("inset"));
  assert.ok(settings.figma_shadow_stack_css.includes(","));
});

test("resolveElementorShadowAndBorder stacks multiple drop shadows in figma_shadow_stack_css", () => {
  const node = {
    raw: {
      paint: {
        effects: [
          { type: "DROP_SHADOW", visible: true, color: "#00000040", offset: { x: 0, y: 2 }, radius: 4, spread: 0 },
          { type: "DROP_SHADOW", visible: true, color: "#ff000040", offset: { x: 3, y: 0 }, radius: 10, spread: 1 },
        ],
      },
    },
  };

  const settings = resolveElementorShadowAndBorder(node, { boxShadowGroup: "box_shadow", borderGroup: "border" });
  assert.ok(settings.figma_shadow_stack_css);
  assert.ok(settings.figma_shadow_stack_css.includes(","));
  assert.equal(settings.box_shadow.vertical, 2);
  assert.equal(settings.box_shadow.blur, 4);
});

test("collectShadowEffects preserves effect order", () => {
  const effects = [
    { type: "DROP_SHADOW", visible: true, color: "#00000040", offset: { x: 1, y: 0 }, radius: 2 },
    { type: "LAYER_BLUR", visible: true, radius: 4 },
    { type: "INNER_SHADOW", visible: true, color: "#00000040", offset: { x: 0, y: 1 }, radius: 3 },
  ];
  const entries = collectShadowEffects(effects);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].inset, false);
  assert.equal(entries[1].inset, true);
  const css = buildCompositeBoxShadowCss(entries);
  assert.ok(css.includes("inset"));
});

test("resolveElementorShadowAndBorder maps inner shadow to inset position", () => {
  const node = {
    raw: {
      paint: {
        effects: [
          { type: "INNER_SHADOW", visible: true, color: "#00000040", offset: { x: 0, y: 2 }, radius: 4, spread: 0 },
        ],
      },
    },
  };

  const settings = resolveElementorShadowAndBorder(node, { boxShadowGroup: "box_shadow", borderGroup: "border" });
  assert.equal(settings.box_shadow_box_shadow_type, "yes");
  assert.equal(settings.box_shadow_position, "inset");
});

test("resolveElementorShadowAndBorder maps stroke to border", () => {
  const node = {
    styles: {
      strokeWeight: 3,
      strokes: ["#336699ff"],
    },
    raw: { paint: { effects: [] } },
  };

  const settings = resolveElementorShadowAndBorder(node, { boxShadowGroup: "box_shadow", borderGroup: "border" });
  assert.equal(settings.border_border, "solid");
  assert.equal(settings.border_color, "#336699ff");
  assert.equal(settings.border_width.top, "3");
});

test("buildBorderImageSourceFromStrokePaint builds linear gradient with angle from transform", () => {
  const paint = {
    type: "GRADIENT_LINEAR",
    gradientTransform: [
      [1, 0, 0],
      [0, 1, 0],
    ],
    gradientStops: [
      { position: 0, color: "#ff0000ff" },
      { position: 1, color: "#0000ffff" },
    ],
  };
  const src = buildBorderImageSourceFromStrokePaint(paint);
  assert.ok(src.startsWith("linear-gradient("));
  assert.ok(src.includes("deg"));
  assert.ok(src.includes("rgba"));
});

test("resolveElementorShadowAndBorder maps gradient stroke to border-image vendor CSS", () => {
  const node = {
    styles: { strokeWeight: 4 },
    raw: {
      paint: {
        effects: [],
        strokes: [
          {
            type: "GRADIENT_LINEAR",
            visible: true,
            gradientTransform: [
              [0, 1, 0],
              [-1, 0, 1],
            ],
            gradientStops: [
              { position: 0, color: "#111111ff" },
              { position: 1, color: "#eeeeeeff" },
            ],
          },
        ],
      },
    },
  };

  const settings = resolveElementorShadowAndBorder(node, { boxShadowGroup: "box_shadow", borderGroup: "border" });
  assert.equal(settings.border_color, "#00000000");
  assert.ok(settings.figma_gradient_border_css);
  assert.ok(settings.figma_gradient_border_css.includes("border-image-source:linear-gradient"));
  assert.ok(settings.figma_gradient_border_css.includes("border-image-slice:1"));
});

test("buildFigmaGradientBorderVendorCss wraps gradient in border-image declarations", () => {
  const css = buildFigmaGradientBorderVendorCss(2, "linear-gradient(90deg, rgba(0,0,0,1) 0%, rgba(255,255,255,1) 100%)");
  assert.ok(css.includes("border-width:2px"));
  assert.ok(css.includes("border-image-source:linear-gradient"));
});

test("container in document receives box shadow from raw paint", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "shadow-sec",
        name: "Card",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 400, height: 200 },
        styles: { width: 400, height: 200 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        raw: {
          paint: {
            effects: [
              {
                type: "DROP_SHADOW",
                visible: true,
                color: "#00000033",
                offset: { x: 0, y: 8 },
                radius: 16,
                spread: 0,
              },
            ],
            fills: [],
            strokes: [],
          },
        },
        children: [],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.settings.box_shadow_box_shadow_type, "yes");
  assert.equal(root.settings.box_shadow.blur, 16);
});
