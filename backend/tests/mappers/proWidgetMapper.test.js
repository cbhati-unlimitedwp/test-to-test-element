const test = require("node:test");
const assert = require("node:assert/strict");
const { tryBuildProWidgetSection } = require("../../src/mappers/proWidgetMapper");

function makeNode(extras = {}) {
  return { id: "1:1", name: "Sample", children: [], ...extras };
}

function planEntryFor(primary, overrides = {}) {
  return {
    widgetPlan: {
      primaryWidget: primary,
      effectiveWidget: primary,
      renderMode: "pro_widget",
      requiresPro: true,
      proEnabled: true,
      ...overrides,
    },
  };
}

test("accordion mapper builds tabs from FAQ-like rows", () => {
  const node = makeNode({
    children: [
      { id: "q1", name: "Row", children: [{ text: "What is X?" }, { text: "X is..." }] },
      { id: "q2", name: "Row", children: [{ text: "How does Y work?" }, { text: "Y works by..." }] },
    ],
  });
  const widget = tryBuildProWidgetSection(node, false, planEntryFor("accordion"));
  assert.ok(widget);
  assert.equal(widget.widgetType, "accordion");
  assert.equal(widget.settings.tabs.length, 2);
  assert.equal(widget.settings.tabs[0].tab_title, "What is X?");
  assert.equal(widget.settings.tabs[0].tab_content, "X is...");
});

test("toggle mapper falls through to null when no rows", () => {
  const node = makeNode({ children: [] });
  const widget = tryBuildProWidgetSection(node, false, planEntryFor("toggle"));
  assert.equal(widget, null);
});

test("price-table extracts heading, price, and features", () => {
  const node = makeNode({
    children: [
      {
        id: "card",
        name: "Plan",
        children: [
          { text: "Pro" },
          { text: "$29 / mo" },
          { text: "Unlimited seats" },
          { text: "Priority support" },
        ],
      },
    ],
  });
  const widget = tryBuildProWidgetSection(node, false, planEntryFor("price-table"));
  assert.ok(widget);
  assert.equal(widget.widgetType, "price-table");
  assert.equal(widget.settings.heading, "Pro");
  assert.equal(widget.settings.price, "29");
  assert.ok(widget.settings.features_list.length >= 2);
});

test("testimonial-carousel pulls slides from each row", () => {
  const node = makeNode({
    children: [
      { id: "t1", children: [{ text: "Best product ever." }, { text: "Jane" }, { text: "CEO" }] },
      { id: "t2", children: [{ text: "Changed our workflow." }, { text: "Sam" }, { text: "Designer" }] },
    ],
  });
  const widget = tryBuildProWidgetSection(node, false, planEntryFor("testimonial-carousel"));
  assert.ok(widget);
  assert.equal(widget.widgetType, "testimonial-carousel");
  assert.equal(widget.settings.slides.length, 2);
  assert.equal(widget.settings.slides[0].name, "Jane");
});

test("animated-headline uses rotating_text for rotate style", () => {
  const node = makeNode({
    name: "Typing headline",
    children: [{ text: "Better workflows" }],
  });
  const widget = tryBuildProWidgetSection(node, false, planEntryFor("animated-headline"));
  assert.ok(widget);
  assert.equal(widget.settings.headline_style, "rotate");
  assert.ok(widget.settings.rotating_text);
  assert.equal(widget.settings.tag, "h2");
});

test("call-to-action returns widget with title from longest text", () => {
  const node = makeNode({
    children: [{ id: "h", text: "Ready to start?" }],
  });
  const widget = tryBuildProWidgetSection(node, false, planEntryFor("call-to-action"));
  assert.ok(widget);
  assert.equal(widget.widgetType, "call-to-action");
});

test("Pro mapper returns null when Pro disabled and widget is HTML placeholder candidate", () => {
  const node = makeNode();
  const widget = tryBuildProWidgetSection(
    node,
    false,
    planEntryFor("accordion", { proEnabled: false, renderMode: "free_composite", effectiveWidget: "container" }),
  );
  assert.equal(widget, null);
});
