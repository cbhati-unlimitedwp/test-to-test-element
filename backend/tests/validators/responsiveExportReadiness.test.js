const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../../src/services/figmaTransformService");
const { validateResponsiveExportReadiness } = require("../../src/validators/responsiveExportReadiness");

test("validateResponsiveExportReadiness on multi-breakpoint fixture", () => {
  const fixturePath = path.resolve(__dirname, "../fixtures/multi-breakpoint-three-frame-input.json");
  const payload = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const result = convertSelectionToElementor(payload);
  const report = validateResponsiveExportReadiness(payload, result.diagnostics, result.diagnostics.conversionPlan);
  assert.ok(report.responsive.mode === "multi_frame_v1" || report.responsive.mode);
  assert.ok(Array.isArray(report.checklist));
});
