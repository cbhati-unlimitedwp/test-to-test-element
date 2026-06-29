const test = require("node:test");
const assert = require("node:assert/strict");
const { summarizeWidgetUsage } = require("../../src/validators/acceptanceReport");

test("summarizeWidgetUsage counts primary widgets and render modes", () => {
  const plan = {
    sections: [
      {
        widgetPlan: { primaryWidget: "nav-menu", renderMode: "pro_widget", requiresPro: true },
        children: [],
      },
      {
        widgetPlan: { primaryWidget: "container", renderMode: "free_composite", requiresPro: false },
        children: [
          {
            widgetPlan: { primaryWidget: "form", renderMode: "free_widget", requiresPro: true },
            children: [],
          },
        ],
      },
    ],
  };
  const summary = summarizeWidgetUsage(plan);
  assert.equal(summary.sectionCount, 3);
  assert.equal(summary.primaryWidgets["nav-menu"], 1);
  assert.equal(summary.primaryWidgets.container, 1);
  assert.equal(summary.primaryWidgets.form, 1);
  assert.equal(summary.renderModes.pro_widget, 1);
  assert.equal(summary.renderModes.free_widget, 1);
  assert.equal(summary.proRequiredCount, 2);
  assert.equal(summary.proRootRenderedCount, 1);
});
