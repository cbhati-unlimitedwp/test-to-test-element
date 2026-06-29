/**
 * Phase 3 v2: root section boxed width from Figma frame geometry.
 */

const FULL_WIDTH_THRESHOLD = 1440;
const BOXED_MIN_WIDTH = 320;

/**
 * @param {object} node
 * @param {boolean} isInner
 */
function resolveRootSectionLayoutSettings(node, isInner) {
  if (isInner) {
    return {};
  }

  const width = Math.round(Number(node?.styles?.width || node?.bounds?.width || 0));
  if (!Number.isFinite(width) || width < BOXED_MIN_WIDTH) {
    return {};
  }

  if (width >= FULL_WIDTH_THRESHOLD) {
    return { content_width: "full" };
  }

  return {
    content_width: "boxed",
    width: { unit: "px", size: width, sizes: [] },
  };
}

module.exports = {
  FULL_WIDTH_THRESHOLD,
  BOXED_MIN_WIDTH,
  resolveRootSectionLayoutSettings,
};
