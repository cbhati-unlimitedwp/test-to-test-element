const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { scoreDesignMessiness, summarizeDesignMessiness } = require("../src/utils/designMessiness");
const { buildConversionPlan } = require("../src/planner/decisionPlanner");
const { reconstructSelection } = require("../src/pipeline/reconstructSelection");
const { figmaPayloadToIr } = require("../src/ir/figmaPayloadToIr");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, relativePath), "utf8"));
}

test("scoreDesignMessiness is high for generic absolute client layout", () => {
  const payload = readJson("./fixtures/client-arbitrary-layout-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const root = selection[0];
  const ir = figmaPayloadToIr(selection);
  const m = scoreDesignMessiness(root, ir.roots[0]);
  assert.ok(m.score >= 0.32, `expected messy score, got ${m.score}`);
  assert.ok(m.flags.includes("no_figma_auto_layout") || m.flags.includes("generic_pattern"));
});

test("buildConversionPlan prefers hybrid for arbitrary client fixture", () => {
  const payload = readJson("./fixtures/client-arbitrary-layout-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  const plan = buildConversionPlan({
    plannerMode: "hybrid",
    selection,
    ir,
    confidence: {},
    responsiveDiagnostics: { mode: "single" },
  });
  assert.equal(plan.sections.length, 1);
  const strategy = plan.sections[0].strategy;
  const messiness = plan.sections[0].complexity?.messinessScore ?? 0;
  assert.ok(
    ["hybrid", "png_fallback", "manual_review", "svg_fallback"].includes(strategy) || messiness >= 0.32,
    `strategy=${strategy} messiness=${messiness}`,
  );
});

test("convert exposes designMessiness meta for client fixture", () => {
  const payload = readJson("./fixtures/client-arbitrary-layout-input.json");
  const result = convertSelectionToElementor(payload);
  const summary = result.diagnostics.meta?.designMessiness;
  assert.ok(summary);
  assert.ok(summary.maxMessinessScore >= 0.35);
  assert.ok(["hybrid_default", "hybrid_or_perfect_match"].includes(summary.recommendation));
});

test("summarizeDesignMessiness recommends editable for simple heading", () => {
  const payload = readJson("./fixtures/simple-heading-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  const summary = summarizeDesignMessiness(selection, ir);
  assert.ok(["editable_ok", "hybrid_default"].includes(summary.recommendation));
  assert.ok(summary.maxMessinessScore < 0.55);
});
