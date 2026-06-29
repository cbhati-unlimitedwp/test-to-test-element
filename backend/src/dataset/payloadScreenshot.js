/**
 * Ensure dataset / QA has a Figma reference PNG when the plugin did not send figmaScreenshot.
 */

const { PNG } = require("pngjs");
const { fallbackAssetRefForSourceNodeId } = require("../planner/fallbackAssetRef");
const { structuralReferencePngBase64 } = require("./structuralReferencePng");
const { isPlaceholderScreenshotSize } = require("../qa/screenshotCompare");

/** 1×1 PNG — legacy fallback; prefer structuralReferencePngBase64 for CI. */
const MINIMAL_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/**
 * @param {object} node
 * @returns {string | null}
 */
function findFirstImageBase64(node) {
  if (!node || typeof node !== "object") {
    return null;
  }
  if (node.image?.base64) {
    return String(node.image.base64);
  }
  if (node.video?.poster?.base64) {
    return String(node.video.poster.base64);
  }
  for (const child of Array.isArray(node.children) ? node.children : []) {
    const nested = findFirstImageBase64(child);
    if (nested) {
      return nested;
    }
  }
  return null;
}

/**
 * @param {object} payload
 * @param {{ useStructuralReference?: boolean }} [options]
 * @returns {object}
 */
function pngSizeFromBase64(base64) {
  try {
    const buf = Buffer.from(String(base64).replace(/^data:image\/\w+;base64,/, ""), "base64");
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height };
  } catch {
    return null;
  }
}

function enrichPayloadWithFigmaScreenshot(payload, options = {}) {
  if (!payload || typeof payload !== "object") {
    return payload;
  }
  if (payload.figmaScreenshot?.base64) {
    const size = pngSizeFromBase64(payload.figmaScreenshot.base64);
    if (size && !isPlaceholderScreenshotSize(size)) {
      return payload;
    }
    if (!options.useStructuralReference) {
      return payload;
    }
  }

  const assets = payload.assets && typeof payload.assets === "object" ? payload.assets : {};
  const roots = Array.isArray(payload.selection) ? payload.selection : [];

  for (const root of roots) {
    const ref = fallbackAssetRefForSourceNodeId(String(root.id || ""));
    if (assets[ref]?.base64) {
      return {
        ...payload,
        figmaScreenshot: { format: "png", base64: String(assets[ref].base64) },
      };
    }
  }

  for (const root of roots) {
    const base64 = findFirstImageBase64(root);
    if (base64) {
      const size = pngSizeFromBase64(base64);
      if (size && !isPlaceholderScreenshotSize(size)) {
        return {
          ...payload,
          figmaScreenshot: { format: "png", base64 },
        };
      }
      if (!options.useStructuralReference) {
        return {
          ...payload,
          figmaScreenshot: { format: "png", base64 },
        };
      }
    }
  }

  const base64 = options.useStructuralReference ? structuralReferencePngBase64() : MINIMAL_PNG_BASE64;
  return {
    ...payload,
    figmaScreenshot: { format: "png", base64 },
  };
}

module.exports = {
  enrichPayloadWithFigmaScreenshot,
  findFirstImageBase64,
  MINIMAL_PNG_BASE64,
  structuralReferencePngBase64,
};
