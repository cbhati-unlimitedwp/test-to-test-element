const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

const slug = process.argv[2] || "figma-export-services-v1";
const payloadPath = path.join(__dirname, "..", "dataset", slug, "figma-payload.json");
const payload = JSON.parse(fs.readFileSync(payloadPath, "utf8"));
const result = convertSelectionToElementor(payload);

function val(v) {
  if (v == null) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function summarize(node, depth = 0) {
  const ind = "  ".repeat(depth);
  const kind = node.elType || "?";
  const widget = node.widgetType ? `[${node.widgetType}]` : "";
  const s = node.settings || {};
  const w = val(s.width);
  const mw = val(s.max_width);
  const minH = val(s.min_height);
  const fd = val(s.flex_direction);
  const inlineSize = val(s._inline_size);
  const flexSize = val(s._flex_size);
  const bg = s.background_image?.url ? "BG_IMG" : "";
  const img = s.image?.url ? "IMG" : "";
  const txt = (s.title || s.editor || "").toString().slice(0, 50).replace(/\n/g, " ");
  console.log(
    `${ind}${kind} ${widget} txt="${txt}" w=${w} mw=${mw} minH=${minH} fd=${fd} inline=${inlineSize} flex=${flexSize} ${bg} ${img}`,
  );
  for (const c of node.elements || []) summarize(c, depth + 1);
}

const doc = result.elementorDocument;
for (const r of doc.content || []) summarize(r);

const widgets = {};
function w(el, acc) {
  if (el.widgetType) acc[el.widgetType] = (acc[el.widgetType] || 0) + 1;
  for (const c of el.elements || []) w(c, acc);
}
for (const r of doc.content || []) w(r, widgets);
console.log("\nWidget counts:", widgets);
console.log("Plan summary:", result.diagnostics?.conversionPlan?.summary);
