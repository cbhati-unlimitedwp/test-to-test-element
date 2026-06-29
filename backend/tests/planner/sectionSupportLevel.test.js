const test = require("node:test");
const assert = require("node:assert/strict");
const {
  classifySectionSupport,
  enrichPlanSupportLevels,
} = require("../../src/planner/sectionSupportLevel");

test("classifySectionSupport marks editable high-confidence as supported", () => {
  const result = classifySectionSupport({
    strategy: "editable_elementor",
    confidence: 0.85,
    pageSectionType: "hero_split",
    widgetPlan: { primaryWidget: "container", requiresPro: false, proEnabled: true },
  });
  assert.equal(result.support, "supported");
});

test("classifySectionSupport marks manual_review strategy", () => {
  const result = classifySectionSupport({
    strategy: "manual_review",
    confidence: 0.3,
    pageSectionType: "generic",
    reason: "Complex layout",
  });
  assert.equal(result.support, "manual_review");
});

test("enrichPlanSupportLevels adds supportSummary to plan", () => {
  const plan = {
    sections: [
      {
        strategy: "editable_elementor",
        confidence: 0.9,
        pageSectionType: "text_section",
        widgetPlan: { requiresPro: false },
        children: [],
      },
      {
        strategy: "png_fallback",
        confidence: 0.5,
        pageSectionType: "generic",
        children: [],
      },
    ],
  };
  enrichPlanSupportLevels(plan);
  assert.ok(plan.supportSummary);
  assert.equal(plan.supportSummary.total, 2);
  assert.equal(plan.sections[0].support, "supported");
  assert.equal(plan.sections[1].support, "hybrid");
});
