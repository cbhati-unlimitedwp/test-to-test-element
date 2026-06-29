const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { buildConversionPlan } = require("../../src/planner/decisionPlanner");
const { validateConversionPlan } = require("../../src/planner/conversionPlanSchema");
const { reconstructSelection } = require("../../src/pipeline/reconstructSelection");
const { figmaPayloadToIr } = require("../../src/ir/figmaPayloadToIr");

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, relativePath), "utf8"));
}

test("buildConversionPlan includes pageType, layoutPlan, and responsivePlan (Phase 2+3)", () => {
  const payload = readJson("../fixtures/hero-media-text-split-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  const plan = buildConversionPlan({
    plannerMode: "hybrid",
    selection,
    ir,
    confidence: {},
    responsiveDiagnostics: { mode: "single" },
  });

  assert.ok(plan.pageType && plan.pageType !== "unknown");
  assert.ok(plan.pageContext && typeof plan.pageContext === "object");
  assert.equal(plan.sections.length, 1);

  const section = plan.sections[0];
  assert.ok(section.layoutPlan, "expected layoutPlan on section");
  assert.equal(section.layoutPlan.direction, "row");
  assert.ok(Array.isArray(section.layoutPlan.columnRatios));
  assert.ok(section.layoutPlan.columnRatios.length >= 2);

  assert.ok(section.responsivePlan, "expected responsivePlan");
  assert.ok(section.responsivePlan.mobile);
  assert.ok(section.pageContext, "expected per-section pageContext");
  assert.ok(section.widgetPlan);
  assert.ok(section.widgetPlan.primaryWidget);
  assert.ok(section.elementorWidget);
  assert.ok(plan.globalFlags);

  const validation = validateConversionPlan(plan);
  assert.equal(validation.errors.length, 0);
});
