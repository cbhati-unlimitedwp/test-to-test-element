const fs = require("fs");
const path = require("path");

const slug = process.argv[2] || "figma-export-services-v1";
const out = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "dataset", slug, "elementor-output.json"), "utf8"),
);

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
  const bs = val(s.flex_basis);
  const fg = val(s.flex_grow);
  const cw = val(s.content_width);
  const align = val(s.align);
  const gap = val(s.gap);
  const pad = val(s.padding);
  const img = s.image?.url ? "IMG" : "";
  const txt = (s.title || s.editor || s.text || "")
    .toString()
    .slice(0, 50)
    .replace(/\n/g, " ");
  console.log(
    `${ind}${kind} ${widget} txt="${txt}" w=${w} mw=${mw} minH=${minH} fd=${fd} basis=${bs} grow=${fg} cw=${cw} align=${align} gap=${gap} pad=${pad} ${img}`,
  );
  for (const c of node.elements || []) summarize(c, depth + 1);
}

for (const r of out.content || []) summarize(r);
