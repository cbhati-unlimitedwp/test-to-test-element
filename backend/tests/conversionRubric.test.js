const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { evaluateConversionRubric } = require("../src/utils/conversionRubric");

function readFixture(name) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, "fixtures", name), "utf8"));
}

test("rubric: simple heading passes structure checks", () => {
  const result = convertSelectionToElementor(readFixture("simple-heading-input.json"));
  const rubric = evaluateConversionRubric(result, {
    minNodeCount: 2,
    minWidgetCount: 1,
    figmaImportMeta: true,
    confidenceBands: true,
    rootPatternKind: "single_heading_row",
  });
  assert.equal(rubric.pass, true, rubric.checks.filter((c) => !c.pass).map((c) => c.message).join("; "));
});

test("rubric: multi-frame visibility passes responsive + hide signals", () => {
  const result = convertSelectionToElementor(readFixture("multi-breakpoint-visibility-input.json"));
  const rubric = evaluateConversionRubric(result, {
    figmaImportMeta: true,
    confidenceBands: true,
    responsiveMode: "multi_frame_v1",
    minWidgetCount: 3,
  });
  assert.equal(rubric.pass, true);
  assert.ok(Number(result.diagnostics.responsive.mergedHideOverrideCount || 0) >= 1);
  assert.ok(Number(result.diagnostics.responsive.alternateOnlyInjectedCount || 0) >= 1);
});

test("rubric: card grid row detects repeated_cards_row", () => {
  const result = convertSelectionToElementor(readFixture("card-grid-row-input.json"));
  const rubric = evaluateConversionRubric(result, {
    rootPatternKind: "repeated_cards_row",
    minNodeCount: 4,
  });
  assert.equal(rubric.pass, true);
});
