const test = require("node:test");
const assert = require("node:assert/strict");
const {
  computeVerticalBlockFlowMargins,
  shouldApplyBlockFlowMargins,
} = require("../src/utils/blockFlowMargins");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const fs = require("fs");
const path = require("path");

test("computeVerticalBlockFlowMargins derives gap from y positions", () => {
  const margins = computeVerticalBlockFlowMargins([
    { id: "a", bounds: { x: 0, y: 0, width: 100, height: 40 } },
    { id: "b", bounds: { x: 0, y: 56, width: 100, height: 20 } },
  ]);
  assert.ok(margins.has("b"));
  assert.equal(margins.get("b").top, 16);
});

test("shouldApplyBlockFlowMargins when many absolute children", () => {
  const node = {
    layout: "vertical",
    raw: { layout: { layoutMode: "NONE" } },
    children: [
      { id: "1", raw: { layout: { layoutPositioning: "ABSOLUTE" } }, bounds: { y: 0, height: 10 } },
      { id: "2", raw: { layout: { layoutPositioning: "ABSOLUTE" } }, bounds: { y: 20, height: 10 } },
    ],
  };
  assert.equal(shouldApplyBlockFlowMargins("vertical", node), true);
});

test("messy client fixture convert completes with block-flow path", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/client-arbitrary-layout-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  assert.ok(result.elementorDocument?.content?.length > 0);
});
