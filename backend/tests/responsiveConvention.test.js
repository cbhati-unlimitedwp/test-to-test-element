/**
 * Phase 7 exit gate: multi-frame fixtures honor RESPONSIVE_EXPORT convention.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { evaluateConversionRubric } = require("../src/utils/conversionRubric");

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, "fixtures", name), "utf8"));
}

const MULTI_FRAME_FIXTURES = [
  "multi-breakpoint-gap-input.json",
  "multi-breakpoint-visibility-input.json",
  "multi-breakpoint-three-frame-input.json",
  "nested-mobile-only-frame-input.json",
];

for (const fixture of MULTI_FRAME_FIXTURES) {
  test(`responsive convention: ${fixture}`, () => {
    const result = convertSelectionToElementor(readJson(fixture));
    const responsive = result.diagnostics.responsive || {};
    assert.equal(responsive.mode, "multi_frame_v1");
    assert.equal(responsive.primaryBreakpoint, "desktop");
    assert.ok(Array.isArray(responsive.omittedBreakpoints));
    const rubric = evaluateConversionRubric(result, {
      figmaImportMeta: true,
      responsiveMode: "multi_frame_v1",
    });
    assert.ok(rubric.pass, rubric.checks.filter((c) => !c.pass).map((c) => c.message).join("; "));
  });
}
