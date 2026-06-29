/**
 * Stable asset registry keys for plugin-exported fallback rasters (Phase 8b).
 * Must match `figma-plugin/utils/fallbackExport.ts`.
 */

/**
 * @param {string} sourceNodeId Figma node id (e.g. "91:323")
 * @returns {string}
 */
function fallbackAssetRefForSourceNodeId(sourceNodeId) {
  return `fallback_${String(sourceNodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}

/**
 * Background-only fallback (editable layers hidden in Figma) used by hybrid
 * sections so the rasterized background does NOT duplicate the text/buttons
 * that Elementor is recreating as live widgets. Must match plugin
 * `fallbackBgAssetRefForNodeId`.
 *
 * @param {string} sourceNodeId
 * @returns {string}
 */
function fallbackBgAssetRefForSourceNodeId(sourceNodeId) {
  return `fallback_bg_${String(sourceNodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}

/**
 * @param {string} sourceNodeId
 * @returns {string}
 */
function fallbackSvgAssetRefForSourceNodeId(sourceNodeId) {
  return `fallback_svg_${String(sourceNodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}

module.exports = {
  fallbackAssetRefForSourceNodeId,
  fallbackBgAssetRefForSourceNodeId,
  fallbackSvgAssetRefForSourceNodeId,
};
