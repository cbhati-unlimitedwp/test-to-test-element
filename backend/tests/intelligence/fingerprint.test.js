const test = require("node:test");
const assert = require("node:assert/strict");

const { buildSectionFingerprint } = require("../../src/intelligence/memory/fingerprint");

function rowSection() {
  return {
    section: {
      sourceNodeId: "90:2",
      sectionType: "image_text_split",
      strategy: "editable_elementor",
      confidence: 0.92,
    },
    elementorElement: {
      id: "abc",
      elType: "container",
      settings: {
        flex_direction: "row",
        min_height: { unit: "px", size: 720, sizes: [] },
      },
      elements: [
        {
          elType: "container",
          settings: { width: { size: 40 }, _inline_size: { size: 40 } },
          elements: [
            {
              widgetType: "heading",
              settings: { typography_font_size: { size: 38 }, typography_font_family: "Inter", title: "Hello" },
            },
            {
              widgetType: "text-editor",
              settings: { typography_font_size: { size: 18 }, editor: "<p>Body copy</p>" },
            },
            { widgetType: "icon-list", settings: {} },
            { widgetType: "button", settings: {} },
          ],
        },
        {
          elType: "container",
          widgetType: undefined,
          settings: {
            width: { size: 60 },
            _inline_size: { size: 60 },
            background_image: { url: "data:image/png;base64,XYZ" },
          },
        },
      ],
    },
  };
}

test("fingerprint is deterministic", () => {
  const a = buildSectionFingerprint(rowSection());
  const b = buildSectionFingerprint(rowSection());
  assert.deepEqual(a, b);
});

test("fingerprint captures the 40/60 split and widget mix", () => {
  const fp = buildSectionFingerprint(rowSection());
  assert.ok(fp.layoutSig.includes("dir:row"));
  assert.ok(fp.layoutSig.includes("cols:2"));
  assert.ok(fp.layoutSig.some((s) => s.startsWith("ratio:")));
  assert.ok(fp.elementSig.includes("widget:heading"));
  assert.ok(fp.elementSig.includes("widget:icon-list"));
  assert.ok(fp.typographySig.some((s) => s.startsWith("heading:t:")));
});

test("fingerprint differs when widgets change", () => {
  const r1 = rowSection();
  const r2 = rowSection();
  r2.elementorElement.elements[0].elements.push({ widgetType: "image", settings: {} });
  const fp1 = buildSectionFingerprint(r1);
  const fp2 = buildSectionFingerprint(r2);
  assert.notDeepEqual(fp1.elementSig, fp2.elementSig);
});
