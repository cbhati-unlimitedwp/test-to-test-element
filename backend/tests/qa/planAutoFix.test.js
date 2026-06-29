const test = require("node:test");
const assert = require("node:assert/strict");
const { applyAutoFixesToPlan } = require("../../src/qa/planAutoFix");

test("applyAutoFixesToPlan upgrades low-score messy section to hybrid", () => {
  const plan = {
    sections: [
      {
        sourceNodeId: "sec-1",
        name: "Complex",
        pageSectionType: "image_text_split",
        strategy: "editable_elementor",
        reason: "test",
        complexity: { messinessScore: 0.6 },
        layoutPlan: { direction: "row", columnRatios: [] },
        children: [],
      },
    ],
  };
  const sectionQa = {
    sectionScores: [
      {
        sourceNodeId: "sec-1",
        name: "Complex",
        visualScore: 0.4,
        colorScore: 0.7,
        structuralScore: 0.35,
        needsReview: true,
      },
    ],
  };
  const selection = [
    {
      id: "sec-1",
      layout: "horizontal",
      bounds: { x: 0, y: 0, width: 1200, height: 600 },
      children: [
        { id: "left", bounds: { x: 0, y: 0, width: 480, height: 600 }, visible: true, children: [] },
        { id: "right", bounds: { x: 520, y: 0, width: 680, height: 600 }, visible: true, children: [] },
      ],
    },
  ];

  const { plan: patched, fixesApplied } = applyAutoFixesToPlan(plan, sectionQa, selection);
  assert.ok(fixesApplied.length > 0);
  assert.equal(patched.sections[0].strategy, "hybrid");
  assert.equal(patched.sections[0].responsivePlan.mobile.direction, "column");
  assert.ok(patched.sections[0].layoutPlan.columnRatios.length >= 2);
});
