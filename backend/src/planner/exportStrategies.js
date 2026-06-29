/**
 * Phase 9 — export-level strategies for assets and design tokens.
 */

const ASSET_STRATEGIES = Object.freeze(["inline", "upload", "fallback_only", "skip_decorative"]);
const TOKEN_STRATEGIES = Object.freeze(["global", "page_only", "preview", "skip"]);

/**
 * @param {object} [payload]
 * @returns {'inline' | 'upload' | 'fallback_only' | 'skip_decorative'}
 */
function resolveAssetStrategy(payload) {
  const raw =
    payload?.assetStrategy ||
    payload?.export?.assetStrategy ||
    payload?.wordpress?.assetStrategy ||
    "upload";
  const value = String(raw).toLowerCase();
  return ASSET_STRATEGIES.includes(value) ? value : "upload";
}

/**
 * @param {object} [payload]
 * @returns {'global' | 'page_only' | 'preview' | 'skip'}
 */
function resolveTokenStrategy(payload) {
  const raw =
    payload?.tokenStrategy ||
    payload?.export?.tokenStrategy ||
    payload?.wordpress?.tokenStrategy ||
    "global";
  const value = String(raw).toLowerCase();
  if (value === "page_only" || value === "page-only") {
    return "page_only";
  }
  return TOKEN_STRATEGIES.includes(value) ? value : "global";
}

/**
 * @param {object} [payload]
 * @returns {boolean}
 */
function shouldApplyKitGlobals(payload) {
  const strategy = resolveTokenStrategy(payload);
  if (strategy === "skip" || strategy === "preview" || strategy === "page_only") {
    return false;
  }
  if (payload?.wordpress?.applyKitTokens === false) {
    return false;
  }
  return true;
}

/**
 * @param {object} [payload]
 * @returns {boolean}
 */
function shouldApplyPageTokenCss(payload) {
  const strategy = resolveTokenStrategy(payload);
  return strategy === "global" || strategy === "page_only";
}

/**
 * @param {object} node
 * @returns {boolean}
 */
function isDecorativeAssetNode(node) {
  if (!node || typeof node !== "object") {
    return false;
  }
  const role = String(node.role || node.type || "").toLowerCase();
  if (role === "icon") {
    return true;
  }
  const name = String(node.name || "").toLowerCase();
  if (/decor|ornament|divider|line|bg-|background|pattern|texture/.test(name)) {
    return true;
  }
  const bounds = node.bounds;
  if (bounds && Number(bounds.width) < 48 && Number(bounds.height) < 48) {
    return role === "image" || role === "group";
  }
  return false;
}

/**
 * @param {object} node
 * @param {'inline' | 'upload' | 'fallback_only' | 'skip_decorative'} assetStrategy
 * @returns {boolean}
 */
function shouldUploadSelectionMedia(node, assetStrategy) {
  if (assetStrategy === "inline") {
    return false;
  }
  if (assetStrategy === "skip_decorative" && isDecorativeAssetNode(node)) {
    return false;
  }
  if (assetStrategy === "fallback_only") {
    return false;
  }
  return Boolean(node?.image?.base64 || node?.video?.poster?.base64);
}

module.exports = {
  ASSET_STRATEGIES,
  TOKEN_STRATEGIES,
  resolveAssetStrategy,
  resolveTokenStrategy,
  shouldApplyKitGlobals,
  shouldApplyPageTokenCss,
  shouldUploadSelectionMedia,
  isDecorativeAssetNode,
};
