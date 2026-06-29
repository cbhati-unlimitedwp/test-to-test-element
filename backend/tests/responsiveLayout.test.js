const test = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveResponsiveFlexSettings,
  shouldSkipResponsiveBreakpoints,
  isHorizontalSplitConstraintPair,
} = require("../src/utils/responsiveLayout");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("shouldSkipResponsiveBreakpoints for narrow frame width", () => {
  assert.equal(shouldSkipResponsiveBreakpoints({ styles: { width: 390 }, bounds: { width: 400 } }), true);
  assert.equal(shouldSkipResponsiveBreakpoints({ styles: {}, bounds: { width: 480 } }), false);
  assert.equal(shouldSkipResponsiveBreakpoints({ styles: { width: 1200 } }), false);
});

test("two wide columns get mobile stack hint", () => {
  const node = {
    styles: { width: 1200 },
    children: [
      { bounds: { width: 560, height: 400 } },
      { bounds: { width: 560, height: 400 } },
    ],
  };
  const settings = resolveResponsiveFlexSettings(node, { direction: "row" });
  assert.equal(settings.flex_direction_mobile, "column");
  assert.equal(settings.flex_wrap, undefined);
});

test("two tiny siblings skip mobile stack", () => {
  const node = {
    styles: { width: 400 },
    children: [
      { bounds: { width: 48, height: 48 } },
      { bounds: { width: 52, height: 48 } },
    ],
  };
  const settings = resolveResponsiveFlexSettings(node, { direction: "row" });
  assert.deepEqual(settings, {});
});

test("isHorizontalSplitConstraintPair detects MIN/MAX and MIN/CENTER pairs", () => {
  assert.equal(
    isHorizontalSplitConstraintPair([
      { raw: { layout: { constraints: { horizontal: "MIN", vertical: "MIN" } } } },
      { raw: { layout: { constraints: { horizontal: "MAX", vertical: "MIN" } } } },
    ]),
    true,
  );
  assert.equal(
    isHorizontalSplitConstraintPair([
      { raw: { layout: { constraints: { horizontal: "CENTER", vertical: "MIN" } } } },
      { raw: { layout: { constraints: { horizontal: "MAX", vertical: "MIN" } } } },
    ]),
    true,
  );
  assert.equal(
    isHorizontalSplitConstraintPair([
      { raw: { layout: { constraints: { horizontal: "MIN", vertical: "MIN" } } } },
      { raw: { layout: { constraints: { horizontal: "MIN", vertical: "MIN" } } } },
    ]),
    false,
  );
});

test("Figma horizontal split constraints still request mobile stack for narrow children on desktop frames", () => {
  const node = {
    // Parent wider than MOBILE_FRAME_MAX_WIDTH so responsive hints are eligible.
    styles: { width: 1200 },
    children: [
      {
        bounds: { width: 48, height: 48 },
        raw: { layout: { constraints: { horizontal: "MIN", vertical: "MIN" } } },
      },
      {
        bounds: { width: 52, height: 48 },
        raw: { layout: { constraints: { horizontal: "MAX", vertical: "MIN" } } },
      },
    ],
  };
  const settings = resolveResponsiveFlexSettings(node, { direction: "row" });
  assert.equal(settings.flex_direction_mobile, "column");
  assert.equal(settings.flex_direction_tablet, undefined);
});

test("split constraints do not override skip for already-mobile-width frames", () => {
  const node = {
    styles: { width: 390 },
    children: [
      {
        bounds: { width: 48, height: 48 },
        raw: { layout: { constraints: { horizontal: "MIN", vertical: "MIN" } } },
      },
      {
        bounds: { width: 52, height: 48 },
        raw: { layout: { constraints: { horizontal: "MAX", vertical: "MIN" } } },
      },
    ],
  };
  assert.deepEqual(resolveResponsiveFlexSettings(node, { direction: "row" }), {});
});

test("mobile-width frame skips responsive hints even with many children", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "mobile-artboard",
        name: "Mobile",
        type: "section",
        role: "section",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 390, height: 800 },
        styles: { width: 390, height: 800, itemSpacing: 12 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "m1",
            name: "A",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 0, y: 0, width: 110, height: 100 },
            styles: { width: 110, height: 100 },
            semantic: { role: "section", confidence: 0.85, inferredFrom: ["fixture"] },
            children: [],
          },
          {
            id: "m2",
            name: "B",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 120, y: 0, width: 110, height: 100 },
            styles: { width: 110, height: 100 },
            semantic: { role: "section", confidence: 0.85, inferredFrom: ["fixture"] },
            children: [],
          },
          {
            id: "m3",
            name: "C",
            type: "section",
            role: "section",
            layout: "vertical",
            bounds: { x: 240, y: 0, width: 110, height: 100 },
            styles: { width: 110, height: 100 },
            semantic: { role: "section", confidence: 0.85, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.settings.flex_direction_mobile, undefined);
  assert.equal(root.settings.flex_direction_tablet, undefined);
});
