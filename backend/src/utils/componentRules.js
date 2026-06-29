function detectComponent(node) {
  return detectComponentWithScore(node).component;
}

function detectComponentWithScore(node) {
  const semanticRole = String(node.semantic?.role || node.role || node.type || "").toLowerCase();
  const semanticConfidence = Number(node.semantic?.confidence || 0);
  const name = String(node.name || "").toLowerCase();
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const style = node.styles || {};
  const width = Number(node.bounds?.width || style.width || 0);
  const height = Number(node.bounds?.height || style.height || 0);
  const area = width * height;
  const text = String(node.text || "").trim();
  const textLength = text.length;

  const scores = {
    section: 0,
    heading: 0,
    text: 0,
    button: 0,
    image: 0,
    video: 0,
    "background-image": 0,
    "icon-list": 0,
    divider: 0,
    spacer: 0,
    icon: 0,
  };

  addSemanticSignal(scores, semanticRole, semanticConfidence, hasChildren);
  addNameSignals(scores, name);
  addStyleSignals(scores, style, width, height, area);
  if (node.video || node.semantic?.hasVideoFill) {
    scores.video += 5;
  }
  addTextSignals(scores, textLength);
  addStructureSignals(scores, node, hasChildren);
  addIconListSignals(scores, node, text);
  addDividerSpacerIconSignals(scores, node, width, height, hasChildren, textLength);

  if (node.semantic?.isBackgroundImage && hasChildren) {
    scores["background-image"] += 12;
    scores.section += 6;
  }

  const component = pickWinner(scores, node);
  return { component, scores };
}

function addSemanticSignal(scores, semanticRole, semanticConfidence, hasChildren) {
  const confidenceWeight = semanticConfidence >= 0.9 ? 6 : semanticConfidence >= 0.75 ? 5 : semanticConfidence >= 0.55 ? 4 : 3;

  if (semanticRole === "button") {
    scores.button += confidenceWeight;
  } else if (semanticRole === "heading") {
    scores.heading += confidenceWeight;
  } else if (semanticRole === "text") {
    scores.text += confidenceWeight;
  } else if (semanticRole === "video") {
    scores.video += confidenceWeight;
  } else if (semanticRole === "image" || semanticRole === "icon") {
    scores.image += confidenceWeight;
  } else if (semanticRole === "section" || semanticRole === "container" || semanticRole === "group") {
    scores.section += confidenceWeight;
  }

  if (semanticRole === "image" && hasChildren) {
    scores["background-image"] += confidenceWeight + 1;
  }

  if (semanticRole === "video" && hasChildren) {
    scores["background-image"] += confidenceWeight;
  }
}

function addNameSignals(scores, name) {
  if (!name) {
    return;
  }

  if (/btn|button|cta/.test(name)) {
    scores.button += 5;
  }
  if (/heading|title|headline|hero-title/.test(name)) {
    scores.heading += 4;
  }
  if (/description|content|paragraph|wysiwyg|feature|body/.test(name)) {
    scores.text += 3;
  }
  if (/img|image|photo|banner|hero-image/.test(name)) {
    scores.image += 4;
  }
  if (/\bvideo\b|loop|\.mp4|\.webm|hero-video|videoplayer/.test(name)) {
    scores.video += 4;
  }
  if (/section|container|wrapper|group/.test(name)) {
    scores.section += 3;
  }
}

function addStyleSignals(scores, style, width, height, area) {
  const hasBackground = Boolean(style.backgroundColor);
  const hasRadius = Number(style.borderRadius || 0) > 0;
  const hasTextColor = Boolean(style.textColor);
  const hasImageFill = Array.isArray(style.fills) && style.fills.length > 0 && !hasTextColor;

  if (hasBackground && hasRadius && width > 40 && width < 480 && height > 24 && height < 140) {
    scores.button += 4;
  }

  if (hasImageFill || area >= 120000) {
    scores.image += 2;
  }

  if (hasBackground && area >= 160000) {
    scores.section += 2;
  }
}

function addTextSignals(scores, textLength) {
  if (!textLength) {
    return;
  }

  if (textLength <= 90) {
    scores.heading += 2;
  } else {
    scores.text += 3;
  }

  scores.button += textLength <= 22 ? 1 : 0;
}

/**
 * @param {object} scores
 * @param {object} node
 * @param {string} text
 */
function addIconListSignals(scores, node, text) {
  if (!text || !text.trim()) return;
  const name = String(node.name || "").toLowerCase();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const hasBulletGlyphs = lines.some((l) => /^([*\-•]\s+|\d+\.\s+)/.test(l));
  const richRuns = Array.isArray(node?.raw?.text?.runs) ? node.raw.text.runs : [];
  const richBullets = richRuns.some((r) => /^([*\-•]\s+|\d+\.\s+)/.test(String(r?.text || "").trim()));

  if (hasBulletGlyphs || richBullets) {
    scores["icon-list"] += 8;
    scores.text -= 2;
  } else if (/feature|list|benefit|pillar/i.test(name) && lines.length >= 3) {
    scores["icon-list"] += 10;
    scores.text -= 3;
  } else if (lines.length >= 3 && lines.some((l) => /solutions?:/i.test(l))) {
    scores["icon-list"] += 9;
    scores.text -= 2;
  } else if (lines.length >= 3 && lines[0].length <= 48 && lines.slice(1).every((l) => l.length < 80)) {
    scores["icon-list"] += 7;
    scores.text -= 1;
  }
}

/**
 * @param {object} scores
 * @param {object} node
 * @param {number} width
 * @param {number} height
 * @param {boolean} hasChildren
 * @param {number} textLength
 */
function addDividerSpacerIconSignals(scores, node, width, height, hasChildren, textLength) {
  const name = String(node.name || "").toLowerCase();
  if (!hasChildren && !textLength) {
    if (height >= 24 && height <= 64 && width >= 40 && width <= 2400 && height <= width * 0.05 + 8) {
      scores.divider += 5;
    }
    if (height >= 16 && height <= 400 && width >= 8 && width <= 64) {
      scores.spacer += 4;
    }
    if (
      (node.image?.base64 || node.semantic?.hasImageFill) &&
      width > 0 &&
      width <= 64 &&
      height > 0 &&
      height <= 64
    ) {
      scores.icon += 6;
    }
  }
  if (/divider|separator|rule|line-?break/i.test(name)) {
    scores.divider += 6;
  }
  if (/spacer|gap|whitespace/i.test(name)) {
    scores.spacer += 5;
  }
}

function addStructureSignals(scores, node, hasChildren) {
  const children = Array.isArray(node.children) ? node.children : [];
  if (!hasChildren) {
    return;
  }

  const textChildCount = children.filter((child) => {
    const childRole = String(child.semantic?.role || child.role || "").toLowerCase();
    return childRole === "heading" || childRole === "text";
  }).length;
  const imageChildCount = children.filter((child) => {
    const childRole = String(child.semantic?.role || child.role || "").toLowerCase();
    return childRole === "image" || childRole === "icon" || childRole === "video";
  }).length;

  scores.section += 3;

  if (textChildCount > 0 && imageChildCount === 0) {
    scores.button += textChildCount <= 2 ? 3 : 0;
    scores.section += textChildCount >= 3 ? 2 : 0;
  }

  if (imageChildCount > 0 && textChildCount > 0) {
    scores["background-image"] += 2;
    scores.section += 1;
  }
}

function pickWinner(scores, node) {
  const entries = Object.entries(scores);
  entries.sort((left, right) => right[1] - left[1]);
  let winner = entries[0][0];
  const text = String(node.text || "").trim();
  const fontSize = Number(node.styles?.fontSize || 0);
  const semanticRole = String(node.semantic?.role || node.role || "").toLowerCase();
  const lineCount = text ? text.split(/\r?\n/).filter((l) => l.trim()).length : 0;

  if (winner === "heading") {
    const roleIsHeading = semanticRole === "heading";
    const sizeOk = fontSize >= 22 || roleIsHeading;
    const lengthOk = text.length <= 120 && lineCount <= 2;
    if (!roleIsHeading && (!sizeOk || !lengthOk)) {
      winner = scores.text >= scores.heading ? "text" : winner;
    }
  }

  if (winner === "text" && scores["icon-list"] >= scores.text) {
    winner = "icon-list";
  }

  if (winner === "image" && shouldPreferBackgroundImageOverImage(node)) {
    winner = "background-image";
  }

  if (winner === "background-image" && scores["background-image"] < scores.image + 2) {
    if (!node.semantic?.isBackgroundImage && !hasTextContentChildren(node)) {
      return "image";
    }
  }

  if (winner === "background-image" && scores["background-image"] < scores.video + 2) {
    return "video";
  }

  if (winner === "image" && scores.video > scores.image) {
    return "video";
  }

  return winner;
}

function hasTextContentChildren(node) {
  if (!Array.isArray(node.children) || node.children.length === 0) {
    return false;
  }
  for (const child of node.children) {
    const role = String(child.semantic?.role || child.role || "").toLowerCase();
    if (role === "heading" || role === "text") {
      return true;
    }
    if (hasTextContentChildren(child)) {
      return true;
    }
  }
  return false;
}

function shouldPreferBackgroundImageOverImage(node) {
  if (!Array.isArray(node.children) || node.children.length === 0) {
    return false;
  }
  if (node.semantic?.isBackgroundImage) {
    return true;
  }
  if (!hasTextContentChildren(node)) {
    return false;
  }
  const hasRasterOrFill = Boolean(node.image) || Boolean(node.semantic?.hasImageFill);
  return hasRasterOrFill;
}

function shouldFlattenContainer(node) {
  if (!Array.isArray(node.children) || node.children.length === 0) {
    return false;
  }

  if (detectComponent(node) !== "section") {
    return false;
  }

  if (node.semantic?.isBackgroundImage) {
    return false;
  }

  if (node.raw?.layout?.clipsContent === true) {
    return false;
  }

  const hasVisibleStyling =
    Boolean(node.styles?.backgroundColor) ||
    Boolean(node.styles?.borderRadius) ||
    Boolean(node.styles?.padding && hasAnySpacing(node.styles.padding)) ||
    Boolean(node.styles?.strokes && node.styles.strokes.length > 0);

  if (hasVisibleStyling) {
    return false;
  }

  const hasAutoLayout = node.layout === "horizontal" || node.layout === "vertical";
  if (hasAutoLayout && node.children.length > 1) {
    return false;
  }

  return true;
}

function isDecorativeNode(node) {
  return Boolean(node.semantic?.isDecorative) && (!Array.isArray(node.children) || node.children.length === 0);
}

function hasAnySpacing(padding) {
  return [padding.top, padding.right, padding.bottom, padding.left].some((value) => Number(value || 0) > 0);
}

function shouldConvertImageToContainerBackground(node) {
  if (!node?.image?.base64) return false;
  if (hasTextContentChildren(node)) return false;
  const children = Array.isArray(node.children) ? node.children : [];
  // Leaf image holders should become real image widgets, not background-only containers.
  if (children.length === 0) return false;
  const h = Number(node.bounds?.height || node.styles?.height || 0);
  const w = Number(node.bounds?.width || node.styles?.width || 0);
  if (w >= 200 && h >= 200 && h < 300) return false;
  return detectComponent(node) === "image" && h >= 300;
}

/**
 * A leaf image that sits in a horizontal row alongside text content represents
 * a real "media column" in the source design (hero split, content/image split,
 * editorial 50/50, etc.). Rendering it as a flat <img> with a width % causes
 * the image to behave as a thumbnail that does not stretch to the row height;
 * wrapping it in a container with `background_image: cover` lets it occupy
 * the column exactly the way Figma's auto-layout intended. This rule is
 * deliberately generic — geometry + role, not layer naming — so it applies to
 * any client design with a media/text split.
 *
 * @param {object} child
 * @param {object} parent
 * @param {{ direction?: string }} parentLayout
 * @returns {boolean}
 */
function shouldRenderImageAsMediaColumn(child, parent, parentLayout) {
  if (!child?.image?.base64) return false;
  if (detectComponent(child) !== "image") return false;
  if (!parent || parentLayout?.direction !== "row") return false;
  const siblings = Array.isArray(parent.children) ? parent.children : [];
  if (siblings.length < 2) return false;

  const parentWidth = Number(parent.bounds?.width || 0);
  const childWidth = Number(child.bounds?.width || 0);
  const childHeight = Number(child.bounds?.height || 0);
  if (!parentWidth || !childWidth || !childHeight) return false;

  // Image must own a meaningful portion of the row (≥ ~25% of the row width)
  // and be tall enough to read as a column, not a small icon/avatar.
  const widthRatio = childWidth / parentWidth;
  if (widthRatio < 0.25) return false;
  if (childHeight < 200) return false;

  // At least one text-bearing sibling must exist so we know we're in a
  // text + media split, not a gallery of images.
  const hasTextSibling = siblings.some((sib) => {
    if (sib === child) return false;
    if (hasTextContentChildren(sib)) return true;
    const role = String(sib.semantic?.role || sib.role || "").toLowerCase();
    return role === "heading" || role === "text" || role === "section" || role === "container";
  });
  return hasTextSibling;
}

/**
 * @param {object} node
 * @returns {boolean}
 */
function shouldPromoteImageToWidget(node) {
  if (!node?.image?.base64) return false;
  if (hasTextContentChildren(node)) return false;
  const w = Number(node.bounds?.width || node.styles?.width || 0);
  const h = Number(node.bounds?.height || node.styles?.height || 0);
  if (w < 120 || h < 120) return false;
  if (detectComponent(node) !== "image") return false;
  return !shouldConvertImageToContainerBackground(node);
}

module.exports = {
  detectComponent,
  detectComponentWithScore,
  shouldFlattenContainer,
  isDecorativeNode,
  hasTextContentChildren,
  shouldPromoteImageToWidget,
  shouldConvertImageToContainerBackground,
  shouldRenderImageAsMediaColumn,
};
