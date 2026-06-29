const test = require("node:test");
const assert = require("node:assert/strict");
const {
  redactPayloadSecrets,
  redactPayloadForDataset,
  maskSiteUrl,
  REDACTED,
} = require("../../src/dataset/redactPayload");

test("redactPayloadSecrets masks wordpress credentials in dataset mode", () => {
  const out = redactPayloadForDataset({
    wordpress: {
      enabled: true,
      siteUrl: "https://staging.example.com/wp-admin/",
      username: "admin",
      applicationPassword: "abcd efgh",
    },
    selection: [{ id: "1:1" }],
  });
  assert.equal(out.wordpress.applicationPassword, REDACTED);
  assert.equal(out.wordpress.username, REDACTED);
  assert.ok(out.wordpress.siteUrl.includes("staging.example.com"));
  assert.ok(out.wordpress.siteUrl.includes("[REDACTED_PATH]"));
});

test("redactPayloadSecrets redacts top-level apiKey and bearer fields", () => {
  const out = redactPayloadSecrets({
    apiKey: "secret-key",
    bearerToken: "tok",
    selection: [],
  });
  assert.equal(out.apiKey, REDACTED);
  assert.equal(out.bearerToken, REDACTED);
});

test("maskSiteUrl handles bare hostnames", () => {
  const masked = maskSiteUrl("https://figma-elementor-new.test/wp-json/");
  assert.ok(masked.includes("figma-elementor-new.test"));
  assert.ok(masked.includes("[REDACTED_PATH]"));
});
