const test = require("node:test");
const assert = require("node:assert/strict");

const {
  splitGlobalTemplates,
  findRootElementIndexForSourceId,
  collectNavLinksFromHeaderPlan,
} = require("../../src/mappers/globalTemplatesSplitter");
const { createElementId } = require("../../src/utils/elementId");

function el(sourceId) {
  // Mapper hashes either `<id>` or `<id>-root`; we cover the simple case here.
  return {
    id: createElementId(sourceId),
    elType: "container",
    elements: [],
    settings: {},
  };
}

test("finds top-level element index by hashed source id (direct match)", () => {
  const elements = [el("a"), el("header-1"), el("c")];
  assert.equal(findRootElementIndexForSourceId(elements, "header-1"), 1);
});

test("finds top-level element index when source id is wrapped as <id>-root", () => {
  const wrapped = {
    id: createElementId("header-2-root"),
    elType: "container",
    elements: [el("header-2")],
    settings: {},
  };
  const elements = [el("a"), wrapped, el("c")];
  assert.equal(findRootElementIndexForSourceId(elements, "header-2"), 1);
});

test("returns -1 when source id is not present", () => {
  const elements = [el("a"), el("b")];
  assert.equal(findRootElementIndexForSourceId(elements, "nope"), -1);
});

test("split lifts header + footer out and emits navMenu from nav-like text labels", () => {
  const doc = {
    title: "T",
    type: "page",
    version: "0.4",
    page_settings: [],
    content: [
      el("hdr"), // header element
      el("hero"),
      el("ftr"), // footer element
    ],
  };

  const plan = {
    sections: [
      {
        sourceNodeId: "hdr",
        pageSectionType: "header",
        name: "Page Header",
        children: [
          { name: "Home", text: "Home", children: [] },
          { name: "About", text: "About", children: [] },
          { name: "Services", text: "Services", children: [] },
          { name: "Contact", text: "Contact", children: [] },
        ],
      },
      { sourceNodeId: "hero", pageSectionType: "hero_split", children: [] },
      {
        sourceNodeId: "ftr",
        pageSectionType: "footer",
        name: "Page Footer",
        children: [],
      },
    ],
  };

  const result = splitGlobalTemplates(doc, plan, {
    identity: { projectSlug: "acme", designSlug: "landing", headerFooterMode: "smart_auto" },
  });

  assert.equal(result.bodyContent.length, 1, "hero remains in body");
  assert.equal(result.templates.header?.sourceNodeId, "hdr");
  assert.equal(result.templates.footer?.sourceNodeId, "ftr");
  assert.equal(result.templates.header.kind, "header");
  assert.equal(result.templates.footer.kind, "footer");
  assert.equal(result.templates.header.key, "acme__landing__header");
  assert.equal(result.templates.footer.key, "acme__landing__footer");
  assert.equal(result.templates.header.postSlug, "figma-acme-landing-header");
  assert.equal(result.templates.footer.postSlug, "figma-acme-landing-footer");
  assert.equal(result.navMenu?.slug, "figma-acme-landing");
  assert.equal(result.navMenu?.key, "acme__landing__nav");
  assert.equal(result.navMenu.items.length, 4);
  assert.deepEqual(
    result.navMenu.items.map((i) => i.label).sort(),
    ["About", "Contact", "Home", "Services"],
  );
});

test("split returns no templates when mode is skip_header_footer", () => {
  const doc = {
    title: "T",
    content: [el("hdr"), el("hero"), el("ftr")],
  };
  const plan = {
    sections: [
      { sourceNodeId: "hdr", pageSectionType: "header", name: "H", children: [] },
      { sourceNodeId: "hero", pageSectionType: "hero_split", children: [] },
      { sourceNodeId: "ftr", pageSectionType: "footer", name: "F", children: [] },
    ],
  };
  const result = splitGlobalTemplates(doc, plan, {
    identity: { projectSlug: "acme", designSlug: "landing", headerFooterMode: "skip_header_footer" },
  });
  assert.equal(result.templates.header, null);
  assert.equal(result.templates.footer, null);
  assert.equal(result.navMenu, null);
  assert.equal(result.bodyContent.length, 3);
  assert.ok(result.diagnostics.reasons.includes("mode=skip_header_footer"));
});

test("collectNavLinksFromHeaderPlan skips long text and CTA-like labels", () => {
  const headerSection = {
    children: [
      { name: "Home", text: "Home", children: [] },
      {
        name: "VeryLongMarketingTagline",
        text: "Welcome to our amazing product suite for enterprises",
        children: [],
      },
      { name: "Login", text: "Login", children: [] },
      { name: "Book a demo", text: "Book a demo", children: [] },
      { name: "Products", text: "Products", children: [] },
    ],
  };
  const items = collectNavLinksFromHeaderPlan(headerSection);
  assert.deepEqual(items.map((i) => i.label).sort(), ["Home", "Products"]);
});

test("split returns empty navMenu when header has no short text labels", () => {
  const doc = { content: [el("hdr")] };
  const plan = {
    sections: [
      {
        sourceNodeId: "hdr",
        pageSectionType: "nav_bar",
        children: [{ text: "loooong text that is definitely not a nav link label", children: [] }],
      },
    ],
  };
  const result = splitGlobalTemplates(doc, plan);
  assert.equal(result.navMenu, null);
  assert.equal(result.templates.header?.sourceNodeId, "hdr");
});

test("split is a no-op when no header or footer is present in the plan", () => {
  const doc = { content: [el("hero"), el("cta")] };
  const plan = {
    sections: [
      { sourceNodeId: "hero", pageSectionType: "hero_split", children: [] },
      { sourceNodeId: "cta", pageSectionType: "cta", children: [] },
    ],
  };
  const result = splitGlobalTemplates(doc, plan);
  assert.deepEqual(result.templates, { header: null, footer: null });
  assert.equal(result.bodyContent.length, 2);
  assert.equal(result.navMenu, null);
});
