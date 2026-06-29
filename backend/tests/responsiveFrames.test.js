const test = require("node:test");
const assert = require("node:assert/strict");
const {
  inferBreakpointFromFrameName,
  partitionSelectionForResponsiveMapping,
  buildResponsiveFrameWarnings,
} = require("../src/utils/responsiveFrames");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("inferBreakpointFromFrameName recognizes desktop tablet mobile", () => {
  assert.equal(inferBreakpointFromFrameName("Desktop"), "desktop");
  assert.equal(inferBreakpointFromFrameName("Home — Tablet"), "tablet");
  assert.equal(inferBreakpointFromFrameName("Mobile nav"), "mobile");
  assert.equal(inferBreakpointFromFrameName("Hero"), null);
});

test("partition uses desktop only when desktop tablet mobile roots selected", () => {
  const selection = [
    { id: "d", name: "Desktop", layout: "vertical", bounds: { width: 1200 }, children: [] },
    { id: "t", name: "Tablet", layout: "vertical", bounds: { width: 768 }, children: [] },
    { id: "m", name: "Mobile", layout: "vertical", bounds: { width: 375 }, children: [] },
  ];
  const { primary, responsive } = partitionSelectionForResponsiveMapping(selection);
  assert.equal(primary.length, 1);
  assert.equal(primary[0].id, "d");
  assert.equal(responsive.mode, "multi_frame_v1");
  assert.equal(responsive.primaryBreakpoint, "desktop");
  assert.deepEqual(responsive.omittedBreakpoints, ["tablet", "mobile"]);
});

test("single untagged frame keeps full selection", () => {
  const selection = [{ id: "a", name: "Landing", layout: "vertical", bounds: { width: 1200 }, children: [] }];
  const { primary, responsive } = partitionSelectionForResponsiveMapping(selection);
  assert.equal(primary.length, 1);
  assert.equal(responsive.mode, "single");
});

test("multi-frame export warns and maps desktop fixture only", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: ["responsive-frames-v1"],
    selection: [
      {
        id: "desktop-root",
        name: "Desktop",
        type: "frame",
        role: "section",
        layout: "horizontal",
        breakpoint: "desktop",
        bounds: { x: 0, y: 0, width: 1200, height: 400 },
        styles: { width: 1200, height: 400, itemSpacing: 24 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "desk-h",
            name: "Title",
            type: "heading",
            role: "heading",
            text: "Desktop title",
            layout: "none",
            bounds: { x: 0, y: 0, width: 400, height: 40 },
            styles: { fontSize: 32 },
            semantic: { role: "heading", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
      {
        id: "mobile-root",
        name: "Mobile",
        type: "frame",
        role: "section",
        layout: "vertical",
        breakpoint: "mobile",
        bounds: { x: 0, y: 0, width: 375, height: 600 },
        styles: { width: 375, height: 600 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "mob-h",
            name: "Title",
            type: "heading",
            role: "heading",
            text: "Mobile title",
            layout: "none",
            bounds: { x: 0, y: 0, width: 300, height: 40 },
            styles: { fontSize: 24 },
            semantic: { role: "heading", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.responsive.mode, "multi_frame_v1");
  assert.equal(result.diagnostics.responsive.primaryBreakpoint, "desktop");
  assert.equal(result.elementorDocument.content.length, 1);
  const heading = result.elementorDocument.content[0].elements?.find((e) => e.widgetType === "heading");
  assert.equal(heading?.settings?.title, "Desktop title");
  assert.ok(
    result.diagnostics.warnings.some((w) => w.includes("mobile") || w.includes("flex_direction")),
  );
  assert.equal(result.elementorDocument.figmaImport.responsive.primaryBreakpoint, "desktop");
});
