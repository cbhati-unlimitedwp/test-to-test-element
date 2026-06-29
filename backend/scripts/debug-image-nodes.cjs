const fs = require("fs");
const path = require("path");
const { reconstructSelection } = require("../src/pipeline/reconstructSelection");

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

const hydrated = (payload.selection || []).map((n) => hydrate(n, payload.assets || {}));
const before = findById(hydrated, "90:90");
console.log("before", before?.name, before?.role, Boolean(before?.image?.base64));

const { selection } = reconstructSelection(hydrated);
const after = findById(selection, "90:90");
console.log("after by id", after?.name || "MISSING");

function countImages(nodes) {
  let n = 0;
  function w(x) {
    for (const c of x || []) {
      if (c.role === "image" || c.image?.base64) n += 1;
      w(c.children);
    }
  }
  w(nodes);
  return n;
}
console.log("image count before", countImages(hydrated));
console.log("image count after", countImages(selection));
