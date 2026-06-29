/**
 * Per-node visual/structural complexity for conversion planning (Phase 8a).
 */

const { nodeHasComplexPaint } = require("../ir/rasterSliceFallback");

const VECTOR_FIGMA_TYPES = new Set([
  "VECTOR",
  "BOOLEAN_OPERATION",
  "STAR",
  "LINE",
  "ELLIPSE",
  "POLYGON",
  "REGULAR_POLYGON",
]);

/**
 * @param {object} node
 */
function nodeHasBlurEffect(node) {
  const effects = Array.isArray(node?.raw?.paint?.effects) ? node.raw.paint.effects : [];
  return effects.some((e) => {
    if (!e || e.visible === false) {
      return false;
    }
    const type = String(e.type || "").toUpperCase();
    return type.includes("BLUR") || type === "LAYER_BLUR" || type === "BACKGROUND_BLUR";
  });
}

/**
 * @param {object} node
 */
function subtreeHasVectorGraphics(node) {
  if (!node || typeof node !== "object") {
    return false;
  }
  const figmaType = String(node.figmaType || "").toUpperCase();
  if (VECTOR_FIGMA_TYPES.has(figmaType)) {
    return true;
  }
  const kids = Array.isArray(node.children) ? node.children : [];
  return kids.some((child) => subtreeHasVectorGraphics(child));
}

/**
 * @param {object} node
 */
function nodeHasAbsoluteChildren(node) {
  const kids = Array.isArray(node?.children) ? node.children : [];
  return kids.some((c) => String(c?.raw?.layout?.layoutPositioning || "").toUpperCase() === "ABSOLUTE");
}

/**
 * @param {object} a
 * @param {object} b
 */
function boundsOverlap(a, b) {
  const ax1 = Number(a?.x || 0);
  const ay1 = Number(a?.y || 0);
  const ax2 = ax1 + Number(a?.width || 0);
  const ay2 = ay1 + Number(a?.height || 0);
  const bx1 = Number(b?.x || 0);
  const by1 = Number(b?.y || 0);
  const bx2 = bx1 + Number(b?.width || 0);
  const by2 = by1 + Number(b?.height || 0);
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

/**
 * @param {object} node
 */
function childrenHaveOverlap(node) {
  const kids = Array.isArray(node?.children) ? node.children.filter((c) => c?.bounds) : [];
  for (let i = 0; i < kids.length; i += 1) {
    for (let j = i + 1; j < kids.length; j += 1) {
      if (boundsOverlap(kids[i].bounds, kids[j].bounds)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * @param {object} node
 */
function nodeHasMaskLike(node) {
  if (node?.raw?.layout?.clipsContent === true) {
    return true;
  }
  const kids = Array.isArray(node?.children) ? node.children : [];
  return kids.some((c) => String(c?.name || "").toLowerCase().includes("mask"));
}

/**
 * @param {object} node
 */
function nodeHasGradientFill(node) {
  const paint = node?.raw?.paint;
  if (!paint || typeof paint !== "object") {
    return false;
  }
  const fills = Array.isArray(paint.fills) ? paint.fills : [];
  return fills.some((f) => f && String(f.type || "").toUpperCase().includes("GRADIENT"));
}

/**
 * @param {object} node
 */
function nodeHasVisibleEffects(node) {
  const paint = node?.raw?.paint;
  if (!paint || typeof paint !== "object") {
    return false;
  }
  const effects = Array.isArray(paint.effects) ? paint.effects : [];
  return effects.some((e) => e && e.visible !== false);
}

/**
 * @param {object} node
 */
function nodeHasRotation(node) {
  const rotation = Number(node?.raw?.geometry?.rotation);
  return Number.isFinite(rotation) && Math.abs(rotation) > 0.01;
}

/**
 * @param {object | null | undefined} node Figma export node
 * @returns {{
 *   hasVectors: boolean,
 *   hasGradient: boolean,
 *   hasEffects: boolean,
 *   hasOverlap: boolean,
 *   hasMask: boolean,
 *   hasAbsoluteChildren: boolean,
 *   hasRotation: boolean,
 *   hasBlur: boolean,
 *   score: number,
 * }}
 */
function scoreNodeComplexity(node) {
  if (!node || typeof node !== "object") {
    return emptyComplexity();
  }

  const hasVectors = subtreeHasVectorGraphics(node);
  const hasGradient = nodeHasGradientFill(node) || nodeHasComplexPaint(node);
  const hasEffects = nodeHasVisibleEffects(node);
  const hasOverlap = childrenHaveOverlap(node);
  const hasMask = nodeHasMaskLike(node);
  const hasAbsoluteChildren = nodeHasAbsoluteChildren(node);
  const hasRotation = nodeHasRotation(node);
  const hasBlur = nodeHasBlurEffect(node);

  let score = 0;
  if (hasVectors) {
    score += 0.22;
  }
  if (hasGradient) {
    score += 0.2;
  }
  if (hasEffects) {
    score += 0.12;
  }
  if (hasBlur) {
    score += 0.18;
  }
  if (hasMask) {
    score += 0.1;
  }
  if (hasOverlap) {
    score += 0.14;
  }
  if (hasAbsoluteChildren) {
    score += 0.16;
  }
  if (hasRotation) {
    score += 0.08;
  }

  return {
    hasVectors,
    hasGradient,
    hasEffects,
    hasOverlap,
    hasMask,
    hasAbsoluteChildren,
    hasRotation,
    hasBlur,
    score: Math.min(1, Math.round(score * 100) / 100),
  };
}

function emptyComplexity() {
  return {
    hasVectors: false,
    hasGradient: false,
    hasEffects: false,
    hasOverlap: false,
    hasMask: false,
    hasAbsoluteChildren: false,
    hasRotation: false,
    hasBlur: false,
    score: 0,
  };
}

module.exports = {
  scoreNodeComplexity,
  subtreeHasVectorGraphics,
  nodeHasAbsoluteChildren,
  childrenHaveOverlap,
  nodeHasComplexPaint,
};
