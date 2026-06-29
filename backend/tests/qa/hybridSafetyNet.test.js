const test = require("node:test");
const assert = require("node:assert/strict");
const { HYBRID_SAFETY_NET_THRESHOLD } = require("../../src/qa/visualQaAutoFixLoop");

test("hybrid safety net threshold is 0.3 per plan", () => {
  assert.equal(HYBRID_SAFETY_NET_THRESHOLD, 0.3);
});
