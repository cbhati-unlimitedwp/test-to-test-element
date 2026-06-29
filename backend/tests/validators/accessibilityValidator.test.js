const test = require("node:test");
const assert = require("node:assert/strict");
const { validateAccessibility, SEVERITY } = require("../../src/validators/accessibilityValidator");

function makeDoc(elements) {
  return { content: elements };
}

test("validateAccessibility flags missing alt and missing h1", () => {
  const doc = makeDoc([
    { id: "img1", elType: "widget", widgetType: "image", settings: { image: { url: "x.png" } }, elements: [] },
    { id: "btn1", elType: "widget", widgetType: "button", settings: { text: "Read more" }, elements: [] },
  ]);
  const result = validateAccessibility({ elementorDocument: doc });
  assert.equal(result.ok, false);
  const ruleIds = result.issues.map((item) => item.ruleId);
  assert.ok(ruleIds.includes("image-missing-alt"));
  assert.ok(ruleIds.includes("missing-h1"));
});

test("validateAccessibility detects heading level jumps", () => {
  const doc = makeDoc([
    { id: "h1", elType: "widget", widgetType: "heading", settings: { header_size: "h1", title: "A" }, elements: [] },
    { id: "h2", elType: "widget", widgetType: "heading", settings: { header_size: "h4", title: "B" }, elements: [] },
  ]);
  const result = validateAccessibility({ elementorDocument: doc });
  assert.ok(result.issues.some((item) => item.ruleId === "heading-level-jump"));
});

test("validateAccessibility flags icon-only buttons", () => {
  const doc = makeDoc([
    { id: "h1", elType: "widget", widgetType: "heading", settings: { header_size: "h1", title: "Page" }, elements: [] },
    { id: "btn", elType: "widget", widgetType: "button", settings: { text: "" }, elements: [] },
  ]);
  const result = validateAccessibility({ elementorDocument: doc });
  assert.ok(result.issues.some((item) => item.ruleId === "button-missing-text"));
});

test("validateAccessibility flags low contrast text", () => {
  const selection = [
    {
      id: "sec",
      role: "section",
      appearance: { backgroundColor: "#222222" },
      children: [
        {
          id: "txt",
          role: "text",
          name: "Hard to read",
          appearance: { textColor: "#333333" },
          children: [],
        },
      ],
    },
  ];
  const result = validateAccessibility({ elementorDocument: makeDoc([]), selection });
  assert.ok(result.issues.some((item) => item.ruleId === "low-color-contrast"));
});

test("validateAccessibility returns ok=true for clean document", () => {
  const doc = makeDoc([
    { id: "h1", elType: "widget", widgetType: "heading", settings: { header_size: "h1", title: "Welcome" }, elements: [] },
    { id: "h2", elType: "widget", widgetType: "heading", settings: { header_size: "h2", title: "About" }, elements: [] },
    {
      id: "img1",
      elType: "widget",
      widgetType: "image",
      settings: { image: { url: "x.png", alt: "Decorative" } },
      elements: [],
    },
    { id: "btn1", elType: "widget", widgetType: "button", settings: { text: "Get started" }, elements: [] },
  ]);
  const result = validateAccessibility({ elementorDocument: doc });
  assert.equal(result.ok, true);
  assert.equal(result.summary.errors, 0);
});
