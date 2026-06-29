const test = require("node:test");
const assert = require("node:assert/strict");
const { selectWidgetPlan, RENDER_MODES } = require("../../src/planner/widgetSelector");
const { resolveEffectiveWidget } = require("../../src/planner/elementorWidgetCatalogue");
const { buildGlobalFlags } = require("../../src/planner/globalFlagsBuilder");

test("selectWidgetPlan picks nav-menu when Pro enabled and menu evidence present", () => {
  const plan = selectWidgetPlan(
    {
      pageSectionType: "header",
      pageSectionConfidence: 0.85,
      strategy: "editable_elementor",
    },
    {
      layout: "horizontal",
      bounds: { width: 1440, height: 80 },
      children: [
        { role: "text", text: "Home" },
        { role: "text", text: "About" },
        { role: "text", text: "Contact" },
      ],
    },
    { elementorProEnabled: true, wordpressMenuSlug: "primary" },
  );
  assert.equal(plan.primaryWidget, "nav-menu");
  assert.equal(plan.renderMode, RENDER_MODES.PRO_WIDGET);
  assert.equal(plan.requiresPro, true);
});

test("selectWidgetPlan uses free composite for hero without animated-headline evidence", () => {
  const plan = selectWidgetPlan(
    {
      pageSectionType: "hero_split",
      pageSectionConfidence: 0.9,
      strategy: "editable_elementor",
    },
    {
      layout: "horizontal",
      children: [
        { role: "heading", text: "Solutions Overview", styles: { fontSize: 48 } },
        { role: "text", text: "Body copy here." },
        { role: "image", image: { base64: "abc", format: "png" } },
      ],
    },
    { elementorProEnabled: true },
  );
  assert.equal(plan.renderMode, RENDER_MODES.FREE_COMPOSITE);
  assert.equal(plan.effectiveWidget, "container");
});

test("selectWidgetPlan falls back from form to html when Pro disabled", () => {
  const plan = selectWidgetPlan(
    {
      pageSectionType: "form",
      pageSectionConfidence: 0.8,
      strategy: "editable_elementor",
    },
    {
      layout: "vertical",
      children: [{ name: "Input Email" }, { name: "Input Name" }],
    },
    { elementorProEnabled: false },
  );
  assert.equal(plan.primaryWidget, "form");
  assert.equal(plan.effectiveWidget, "html");
  assert.equal(plan.renderMode, RENDER_MODES.FREE_WIDGET);
  assert.equal(plan.requiresPro, true);
});

test("resolveEffectiveWidget maps Pro widgets to free fallback", () => {
  const nav = resolveEffectiveWidget("nav-menu", false);
  assert.equal(nav.effectiveWidget, "container");
  assert.equal(nav.requiresPro, true);
  assert.equal(nav.proAvailable, false);
});

test("buildGlobalFlags detects sticky header at index 0", () => {
  const plan = {
    pageContext: { sectionCount: 3, hasFooter: true },
    elementorProEnabled: false,
    sections: [
      {
        sourceNodeId: "hdr",
        pageSectionType: "header",
        layoutPlan: { direction: "row" },
        widgetPlan: { requiresPro: true },
      },
      { sourceNodeId: "hero", pageSectionType: "hero_split", widgetPlan: { requiresPro: false } },
      { sourceNodeId: "ftr", pageSectionType: "footer", widgetPlan: { requiresPro: false } },
    ],
  };
  const flags = buildGlobalFlags(plan, [
    { id: "hdr", bounds: { y: 0, width: 1440, height: 72 } },
  ]);
  assert.equal(flags.stickyHeader, true);
  assert.equal(flags.stickyHeaderSectionId, "hdr");
  assert.equal(flags.elementorProRecommended, true);
});
