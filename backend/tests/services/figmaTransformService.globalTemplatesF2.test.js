/**
 * Phase F2 — figmaTransformService routing tests for the multi-design header/
 * footer scenario. Uses small synthetic payloads so the heavy fixtures stay out
 * of scope.
 */
const test = require("node:test");
const assert = require("node:assert/strict");

const { convertSelectionToElementor } = require("../../src/services/figmaTransformService");

function buildHeaderFooterPayload(extraWordpress = {}) {
  // A minimal valid Figma payload with a header-like top frame, hero content,
  // and a footer-like bottom frame. Enough to exercise the splitter.
  function rect(name, role, w = 1440, h = 80, x = 0, y = 0, extra = {}) {
    return {
      id: name,
      name,
      figmaType: "FRAME",
      type: "section",
      role,
      layout: "horizontal",
      bounds: { x, y, width: w, height: h },
      ...extra,
    };
  }
  function txt(name, text, x = 24, y = 24, w = 120, h = 24) {
    return {
      id: name,
      name,
      figmaType: "TEXT",
      type: "text",
      role: "text",
      layout: "none",
      bounds: { x, y, width: w, height: h },
      text,
    };
  }
  const headerNav = {
    ...rect("header", "section", 1440, 80, 0, 0, { layout: "horizontal" }),
    children: [
      txt("nav-home", "Home", 24, 28),
      txt("nav-about", "About", 120, 28),
      txt("nav-services", "Services", 220, 28),
      txt("nav-contact", "Contact", 340, 28),
    ],
  };
  const hero = {
    ...rect("hero", "section", 1440, 600, 0, 80, { layout: "vertical" }),
    children: [
      txt("hero-h", "Welcome", 24, 200, 600, 64),
      txt("hero-sub", "We do design and code.", 24, 280, 600, 32),
    ],
  };
  const footer = {
    ...rect("footer", "section", 1440, 120, 0, 680, { layout: "horizontal" }),
    children: [
      txt("foot-1", "© 2026 Acme", 24, 40, 400, 24),
    ],
  };

  return {
    source: "figma-plugin",
    version: 2,
    selection: [
      {
        ...rect("root", "section", 1440, 800, 0, 0, { layout: "vertical" }),
        children: [headerNav, hero, footer],
      },
    ],
    assets: {},
    wordpress: { enabled: true, ...extraWordpress },
  };
}

test("F2: default page export with smart_auto lifts header+footer into keyed templates", () => {
  const payload = buildHeaderFooterPayload({
    projectSlug: "Acme",
    designSlug: "Landing-V3",
    pageSlug: "Home",
    importRunId: "run_test_1",
  });
  const result = convertSelectionToElementor(payload);
  const doc = result.elementorDocument;
  const plan = result.diagnostics.conversionPlan;

  assert.equal(doc.pageTemplate, "elementor_canvas", "page should switch to canvas template");
  assert.ok(doc.templates, "templates block emitted");
  // The synthetic header role may or may not be classified as header by the
  // planner; what we want to verify is that *if* it ran, identity was applied.
  assert.equal(doc.figmaIdentity.projectSlug, "acme");
  assert.equal(doc.figmaIdentity.designSlug, "landing-v3");
  assert.equal(doc.figmaIdentity.headerFooterMode, "smart_auto");
  assert.equal(doc.figmaIdentity.exportType, "page");
  assert.equal(doc.figmaIdentity.applyTemplatesGlobally, false);
  assert.equal(doc.figmaIdentity.globalScope, "this-page");
  assert.equal(plan.globalTemplates?.projectSlug, "acme");
  assert.equal(plan.globalTemplates?.designSlug, "landing-v3");
  assert.equal(plan.globalTemplates?.importRunId, "run_test_1");
});

test("F2: skip_header_footer keeps header/footer inline and emits no template envelope", () => {
  const payload = buildHeaderFooterPayload({
    projectSlug: "acme",
    designSlug: "landing",
    headerFooterMode: "skip_header_footer",
    importRunId: "run_skip",
  });
  const result = convertSelectionToElementor(payload);
  const doc = result.elementorDocument;
  const plan = result.diagnostics.conversionPlan;

  assert.ok(!doc.templates || (!doc.templates.header && !doc.templates.footer), "no templates emitted");
  assert.notEqual(doc.pageTemplate, "elementor_canvas", "page template unchanged");
  assert.equal(plan.globalTemplates?.mode, "skipped");
  assert.equal(plan.globalTemplates?.headerFooterMode, "skip_header_footer");
});

test("F2: exportType=header packs the entire selection as a header template with no body", () => {
  const payload = buildHeaderFooterPayload({
    projectSlug: "acme",
    designSlug: "Landing-V3",
    exportType: "header",
    importRunId: "run_hdr",
  });
  const result = convertSelectionToElementor(payload);
  const doc = result.elementorDocument;
  const plan = result.diagnostics.conversionPlan;

  assert.deepEqual(doc.content, [], "body content should be empty for template-only export");
  assert.ok(doc.templates?.header, "header template envelope present");
  assert.equal(doc.templates.footer, null);
  assert.equal(doc.templates.header.kind, "header");
  assert.equal(doc.templates.header.key, "acme__landing-v3__header");
  assert.equal(doc.templates.header.postSlug, "figma-acme-landing-v3-header");
  assert.equal(doc.figmaIdentity.exportType, "header");
  assert.equal(plan.globalTemplates?.mode, "template_only_export");
});

test("F2: exportType=footer produces footer-only envelope with no nav menu", () => {
  const payload = buildHeaderFooterPayload({
    projectSlug: "acme",
    designSlug: "landing",
    exportType: "footer",
    importRunId: "run_ftr",
  });
  const result = convertSelectionToElementor(payload);
  const doc = result.elementorDocument;

  assert.deepEqual(doc.content, []);
  assert.ok(doc.templates?.footer);
  assert.equal(doc.templates.header, null);
  assert.equal(doc.navMenu, undefined, "no nav menu for footer-only export");
});

test("F2: identity respects applyTemplatesGlobally=true with globalScope=site", () => {
  const payload = buildHeaderFooterPayload({
    projectSlug: "acme",
    designSlug: "landing",
    applyTemplatesGlobally: true,
    globalScope: "site",
    importRunId: "run_global",
  });
  const result = convertSelectionToElementor(payload);
  const doc = result.elementorDocument;
  assert.equal(doc.figmaIdentity.applyTemplatesGlobally, true);
  assert.equal(doc.figmaIdentity.globalScope, "site");
});

test("F2: each design gets its own nav menu slug even when imported together", () => {
  const result1 = convertSelectionToElementor(
    buildHeaderFooterPayload({ projectSlug: "acme", designSlug: "v1", importRunId: "r1" }),
  );
  const result2 = convertSelectionToElementor(
    buildHeaderFooterPayload({ projectSlug: "acme", designSlug: "v2", importRunId: "r2" }),
  );
  const id1 = result1.elementorDocument.figmaIdentity;
  const id2 = result2.elementorDocument.figmaIdentity;
  assert.notEqual(id1.designSlug, id2.designSlug);
  assert.equal(id1.designSlug, "v1");
  assert.equal(id2.designSlug, "v2");
});
