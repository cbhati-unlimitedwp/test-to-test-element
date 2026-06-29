const test = require("node:test");
const assert = require("node:assert/strict");
const { shouldRunAutoFixLoop } = require("../../src/qa/visualQaAutoFixLoop");

test("shouldRunAutoFixLoop respects body flag", () => {
  assert.equal(shouldRunAutoFixLoop({ autoVisualQaFix: true }), true);
  assert.equal(shouldRunAutoFixLoop({ autoVisualQaFix: false }), false);
});
