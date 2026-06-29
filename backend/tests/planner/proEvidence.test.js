const test = require("node:test");
const assert = require("node:assert/strict");
const {
  evidenceAnimatedHeadline,
  evidenceSlides,
  evidenceNavMenu,
  proWidgetEvidence,
} = require("../../src/planner/proWidgetEvidence");
const { selectWidgetPlan, RENDER_MODES } = require("../../src/planner/widgetSelector");

test("hero_split without animation evidence uses free composite", () => {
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
        { role: "text", text: "Body copy for the section." },
        { role: "image", image: { base64: "abc", format: "png" }, bounds: { width: 600, height: 400 } },
      ],
    },
    { elementorProEnabled: true },
  );
  assert.equal(plan.renderMode, RENDER_MODES.FREE_COMPOSITE);
  assert.equal(plan.effectiveWidget, "container");
});

test("animated-headline evidence requires rotation cues", () => {
  const plain = evidenceAnimatedHeadline({
    children: [{ role: "heading", text: "Plain title", styles: { fontSize: 40 } }],
  });
  assert.equal(plain.qualifies, false);

  const named = evidenceAnimatedHeadline({
    name: "Typing headline",
    children: [{ role: "heading", text: "Hello", styles: { fontSize: 40 } }],
  });
  assert.equal(named.qualifies, true);
});

test("slides evidence needs two similar images in a row", () => {
  const ev = evidenceSlides({
    layout: "horizontal",
    children: [
      { image: { base64: "a", format: "png" }, bounds: { width: 400, height: 300 } },
      { image: { base64: "b", format: "png" }, bounds: { width: 400, height: 300 } },
    ],
  });
  assert.equal(ev.qualifies, true);
});

test("nav-menu requires menu slug and labels", () => {
  const noSlug = evidenceNavMenu(
    { children: [{ text: "Home" }, { text: "About" }, { text: "Contact" }] },
    { pageSectionType: "header" },
    {},
  );
  assert.equal(noSlug.qualifies, false);

  const ok = evidenceNavMenu(
    { children: [{ text: "Home" }, { text: "About" }, { text: "Contact" }] },
    { pageSectionType: "header" },
    { wordpressMenuSlug: "primary" },
  );
  assert.equal(ok.qualifies, true);
});

test("proWidgetEvidence returns false when Pro disabled", () => {
  const ev = proWidgetEvidence({ name: "Typing" }, "animated-headline", {}, { elementorProEnabled: false });
  assert.equal(ev.qualifies, false);
});
