const test = require("node:test");
const assert = require("node:assert/strict");
const { buildLayoutPlan, computeColumnRatios } = require("../../src/planner/layoutPlanBuilder");
const { SECTION_TYPES } = require("../../src/planner/sectionTypeTaxonomy");

test("buildLayoutPlan computes column ratios from child bounds (not 50/50 hardcode)", () => {
  const node = {
    id: "row",
    layout: "horizontal",
    styles: { padding: { top: 80, right: 40, bottom: 80, left: 40 }, itemSpacing: 32 },
    bounds: { width: 1200, height: 500 },
    children: [
      { id: "left", bounds: { width: 480, height: 400 }, visible: true, children: [] },
      { id: "right", bounds: { width: 720, height: 400 }, visible: true, children: [] },
    ],
  };
  const plan = buildLayoutPlan(node, { pageSectionType: SECTION_TYPES.IMAGE_TEXT_SPLIT, pageContext: { pageWidth: 1440 } });
  assert.equal(plan.direction, "row");
  assert.equal(plan.columnRatios.length, 2);
  assert.ok(Math.abs(plan.columnRatios[0].flexBasisPercent - 40) < 2);
  assert.ok(Math.abs(plan.columnRatios[1].flexBasisPercent - 60) < 2);
});

test("buildLayoutPlan boxes sub-full-width sections", () => {
  const node = {
    layout: "vertical",
    styles: { width: 1200 },
    bounds: { width: 1200, height: 400 },
    children: [],
  };
  const plan = buildLayoutPlan(node, { pageSectionType: SECTION_TYPES.TEXT_SECTION, pageContext: { pageWidth: 1440 } });
  assert.equal(plan.containerWidth, "boxed");
  assert.equal(plan.maxWidth, 1200);
});

test("computeColumnRatios returns empty for vertical stacks", () => {
  const node = {
    layout: "vertical",
    children: [
      { id: "a", bounds: { width: 100 }, visible: true },
      { id: "b", bounds: { width: 100 }, visible: true },
    ],
  };
  assert.equal(computeColumnRatios(node).length, 0);
});
