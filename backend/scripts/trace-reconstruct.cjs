const fs = require("fs");
const path = require("path");
const orig = require("../src/pipeline/reconstructSelection");

const payload = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../dataset/figma-export-services/figma-payload.json"), "utf8"),
);

function hydrate(node, assets) {
  if (!node) return node;
  const children = (node.children || []).map((c) => hydrate(c, assets));
  let image = node.image;
  if (node.image?.assetRef && !node.image?.base64) {
    const a = assets[node.image.assetRef];
    if (a?.base64) image = { ...node.image, base64: a.base64 };
  }
  return { ...node, image, children };
}

function findById(nodes, id) {
  for (const n of nodes || []) {
    if (n.id === id) return n;
    const hit = findById(n.children, id);
    if (hit) return hit;
  }
  return null;
}

function childSummary(node) {
  return (node.children || []).map((c) => ({
    id: c.id,
    name: c.name,
    role: c.role,
    hasB64: Boolean(c.image?.base64),
  }));
}

const hydrated = (payload.selection || []).map((n) => hydrate(n, payload.assets || {}));

// Monkey-patch reconstructNode by re-requiring internals - instead step through manually
const { reconstructSelection } = orig;
const result = reconstructSelection(hydrated);
const diag = result.diagnostics;
console.log("diagnostics", diag);

const after80 = findById(result.selection, "90:80");
console.log("\n90:80 after", after80?.name, "children:", childSummary(after80));

const after83 = findById(result.selection, "90:83");
console.log("\n90:83 after", after83 ? childSummary(after83) : "MISSING - id replaced?");

// find image by name
function findByName(nodes, name) {
  for (const n of nodes || []) {
    if (n.name === name) return n;
    const hit = findByName(n.children, name);
    if (hit) return hit;
  }
  return null;
}
console.log("\nImage Right", findByName(result.selection, "Image Right"));
console.log("\nImage Left", findByName(result.selection, "Image Left"));
