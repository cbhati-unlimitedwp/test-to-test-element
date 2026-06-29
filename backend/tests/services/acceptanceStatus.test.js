const test = require("node:test");
const assert = require("node:assert/strict");
const { isRealClientEntry, getAcceptanceStatus } = require("../../src/services/acceptanceStatus");

test("isRealClientEntry excludes reference and demo sources", () => {
  assert.equal(isRealClientEntry({ source: "reference-fixture", acceptPlaceholderScreenshots: true }), false);
  assert.equal(isRealClientEntry({ source: "demo-fixture-exercise" }), false);
  assert.equal(isRealClientEntry({ source: "client-real-export" }), true);
});

test("getAcceptanceStatus returns summary shape", () => {
  const status = getAcceptanceStatus();
  assert.ok(status.summary);
  assert.equal(typeof status.summary.realClientPassing, "number");
  assert.ok(Array.isArray(status.details));
  assert.ok(Array.isArray(status.nextSteps));
});
