const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

const slug = process.argv[2] || "figma-export-services";
const payloadPath = path.join(__dirname, "../dataset", slug, "figma-payload.json");
const payload = JSON.parse(fs.readFileSync(payloadPath, "utf8"));
const result = convertSelectionToElementor(payload);

function countWidgets(el, acc = {}) {
  if (!el) return acc;
  if (el.widgetType) acc[el.widgetType] = (acc[el.widgetType] || 0) + 1;
  for (const c of el.elements || []) countWidgets(c, acc);
  return acc;
}

const widgets = {};
for (const root of result.elementorDocument.content || []) countWidgets(root, widgets);

console.log(JSON.stringify({ widgets, strategies: result.diagnostics?.conversionPlan?.summary }, null, 2));
