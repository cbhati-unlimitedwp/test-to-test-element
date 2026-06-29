const test = require("node:test");
const assert = require("node:assert/strict");

const {
  slugify,
  buildTemplateKey,
  buildNavMenuSlug,
  buildTemplateTitle,
  buildTemplatePostSlug,
  normalizeWordpressIdentity,
  HEADER_FOOTER_MODES,
  EXPORT_TYPES,
} = require("../../src/utils/globalTemplatesIdentity");

test("slugify lowercases, hyphenates, and truncates", () => {
  assert.equal(slugify("Acme  Landing v3 !!"), "acme-landing-v3");
  assert.equal(slugify("Acme/Pro Cloud"), "acme-pro-cloud");
  assert.equal(slugify(""), "");
  assert.equal(slugify(undefined, "fallback"), "fallback");
  assert.ok(slugify("a".repeat(100)).length <= 60);
});

test("buildTemplateKey is stable across calls", () => {
  const args = { projectSlug: "Acme", designSlug: "Landing v3", kind: "header" };
  assert.equal(buildTemplateKey(args), "acme__landing-v3__header");
  assert.equal(buildTemplateKey(args), "acme__landing-v3__header");
});

test("buildNavMenuSlug is per-design", () => {
  assert.equal(buildNavMenuSlug({ projectSlug: "acme", designSlug: "v1" }), "figma-acme-v1");
  assert.equal(buildNavMenuSlug({ projectSlug: "acme", designSlug: "v2" }), "figma-acme-v2");
});

test("buildTemplateTitle is human-readable", () => {
  assert.equal(
    buildTemplateTitle({ projectSlug: "acme", designSlug: "landing", kind: "header" }),
    "Figma · acme / landing · header",
  );
});

test("buildTemplatePostSlug is filesystem-safe", () => {
  assert.equal(
    buildTemplatePostSlug({ projectSlug: "acme", designSlug: "landing", kind: "footer" }),
    "figma-acme-landing-footer",
  );
});

test("normalizeWordpressIdentity applies defaults for the testing phase", () => {
  const id = normalizeWordpressIdentity({});
  assert.equal(id.projectSlug, "default");
  assert.equal(id.designSlug, "design");
  assert.equal(id.exportType, "page");
  assert.equal(id.headerFooterMode, "smart_auto");
  assert.equal(id.applyTemplatesGlobally, false);
  assert.equal(id.globalScope, "this-page");
  assert.equal(id.importRunId, "", "no auto-id when caller did not supply one");
});

test("normalizeWordpressIdentity respects supplied values and coerces invalid mode/scope", () => {
  const id = normalizeWordpressIdentity({
    enabled: true,
    projectSlug: "Acme",
    designSlug: "Landing-v3",
    pageSlug: "/home",
    headerFooterMode: "nonsense_value",
    globalScope: "country",
    exportType: "header",
    applyTemplatesGlobally: true,
    importRunId: "run_abc123",
  });
  assert.equal(id.enabled, true);
  assert.equal(id.projectSlug, "acme");
  assert.equal(id.designSlug, "landing-v3");
  assert.equal(id.pageSlug, "home");
  assert.equal(id.exportType, "header");
  assert.equal(id.headerFooterMode, "smart_auto", "invalid mode coerced to default");
  assert.equal(id.globalScope, "this-page", "invalid scope coerced to default");
  assert.equal(id.applyTemplatesGlobally, true);
  assert.equal(id.importRunId, "run_abc123");
});

test("normalizeWordpressIdentity warns when applying templates site-wide", () => {
  const id = normalizeWordpressIdentity({
    enabled: true,
    applyTemplatesGlobally: true,
    globalScope: "site",
    designSlug: "x",
  });
  assert.ok(id.warnings.some((w) => /site-wide/i.test(w)));
});

test("HEADER_FOOTER_MODES + EXPORT_TYPES are stable enums", () => {
  assert.ok(HEADER_FOOTER_MODES.includes("smart_auto"));
  assert.ok(HEADER_FOOTER_MODES.includes("skip_header_footer"));
  assert.equal(HEADER_FOOTER_MODES.length, 5);
  assert.deepEqual([...EXPORT_TYPES], ["page", "header", "footer"]);
});
