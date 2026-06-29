const fs = require("fs");
const path = require("path");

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

function findPath(nodes, id, trail = []) {
  for (const n of nodes || []) {
    const next = [...trail, { id: n.id, name: n.name, childCount: (n.children || []).length }];
    if (n.id === id) return next;
    const hit = findPath(n.children, id, next);
    if (hit) return hit;
  }
  return null;
}

const hydrated = (payload.selection || []).map((n) => hydrate(n, payload.assets || {}));
const trail = findPath(hydrated, "90:90");
console.log(trail);
