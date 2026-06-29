function mapFigmaImageScaleModeToObjectFit(scaleMode) {
  const mode = String(scaleMode || "").toUpperCase();
  if (mode === "FIT") {
    return "contain";
  }
  if (mode === "FILL" || mode === "CROP") {
    return "cover";
  }
  if (mode === "TILE") {
    return "cover";
  }
  return "cover";
}

function mapFigmaImageScaleModeToBackgroundSize(scaleMode) {
  const mode = String(scaleMode || "").toUpperCase();
  if (mode === "FIT") {
    return "contain";
  }
  return "cover";
}

function readImageScaleModeFromResolvedNode(node) {
  if (node?.image && typeof node.image.scaleMode === "string" && node.image.scaleMode) {
    return node.image.scaleMode;
  }

  const fills = node?.raw?.paint?.fills;
  if (!Array.isArray(fills)) {
    return undefined;
  }

  const paint = fills.find((item) => item && item.type === "IMAGE" && item.visible !== false);
  return typeof paint?.scaleMode === "string" ? paint.scaleMode : undefined;
}

module.exports = {
  mapFigmaImageScaleModeToObjectFit,
  mapFigmaImageScaleModeToBackgroundSize,
  readImageScaleModeFromResolvedNode,
};
