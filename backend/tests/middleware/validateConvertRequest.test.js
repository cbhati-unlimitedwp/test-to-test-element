const test = require("node:test");
const assert = require("node:assert/strict");
const { validateConvertBody } = require("../../src/middleware/validateConvertRequest");

test("validateConvertBody rejects empty selection", () => {
  const result = validateConvertBody({ selection: [] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("selection")));
});

test("validateConvertBody requires wordpress fields when enabled", () => {
  const result = validateConvertBody({
    selection: [{ id: "1:1" }],
    wordpress: { enabled: true },
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("siteUrl")));
  assert.ok(result.errors.some((e) => e.includes("applicationPassword")));
});

test("validateConvertBody accepts minimal valid payload", () => {
  const result = validateConvertBody({
    contractVersion: "2.0",
    selection: [{ id: "1:1", name: "Frame" }],
  });
  assert.equal(result.ok, true);
});

test("validateConvertBody requires pageId for update mode", () => {
  const result = validateConvertBody({
    selection: [{ id: "1:1" }],
    wordpress: {
      enabled: true,
      mode: "update",
      siteUrl: "https://example.test",
      username: "u",
      applicationPassword: "p",
    },
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("pageId")));
});
