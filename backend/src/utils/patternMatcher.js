const { detectComponent } = require("./componentRules");

function inferPattern(node) {
  const children = Array.isArray(node.children) ? node.children : [];
  const childComponents = children.map((child) => detectComponent(child));
  const roleCounts = countValues(childComponents);
  const width = Number(node.bounds?.width || node.styles?.width || 0);
  const height = Number(node.bounds?.height || node.styles?.height || 0);
  const layout = node.layout || "none";

  const singleHeadingRow =
    children.length === 1 &&
    childComponents[0] === "heading" &&
    (layout === "horizontal" || width >= 960);

  if (singleHeadingRow) {
    return {
      kind: "single_heading_row",
      roleCounts,
      childComponents,
      width,
      height,
    };
  }

  const mediaTextSplit = inferMediaTextSplit(node, children, childComponents);
  if (mediaTextSplit) {
    return {
      kind: "media_text_split",
      roleCounts,
      childComponents,
      width,
      height,
      mediaIndex: mediaTextSplit.mediaIndex,
      textIndex: mediaTextSplit.textIndex,
    };
  }

  const simpleFaq = inferSimpleFaqColumn(node, children, childComponents, layout, roleCounts);
  if (simpleFaq) {
    return {
      kind: "simple_faq",
      roleCounts,
      childComponents,
      width,
      height,
      repeatedCount: simpleFaq.repeatedCount,
    };
  }

  if (inferMixedHeaderRow(node, children)) {
    return {
      kind: "header_mixed_row",
      roleCounts,
      childComponents,
      width,
      height,
    };
  }

  const logoStrip = inferLogoStripRow(node, children);
  if (logoStrip) {
    return {
      kind: "logo_strip",
      roleCounts,
      childComponents,
      width,
      height,
      repeatedCount: logoStrip.repeatedCount,
    };
  }

  const repeatedSiblings = inferRepeatedSiblingPattern(node, children, childComponents);
  if (repeatedSiblings) {
    return {
      kind: repeatedSiblings.kind,
      roleCounts,
      childComponents,
      width,
      height,
      repeatedCount: repeatedSiblings.repeatedCount,
    };
  }

  if (inferEqualColumnsRow(node, children)) {
    return {
      kind: "equal_columns_row",
      roleCounts,
      childComponents,
      width,
      height,
      repeatedCount: children.length,
    };
  }

  const stackedSections =
    (layout === "vertical" || height > width) &&
    roleCounts.section >= 2 &&
    Number(node.styles?.itemSpacing || 0) >= 40;

  if (stackedSections) {
    return {
      kind: "stacked_sections",
      roleCounts,
      childComponents,
      width,
      height,
    };
  }

  const textCluster =
    roleCounts.heading + roleCounts.text + roleCounts.button >= Math.max(2, children.length - roleCounts.image) &&
    roleCounts.image <= 1;

  if (textCluster) {
    return {
      kind: "text_cluster",
      roleCounts,
      childComponents,
      width,
      height,
    };
  }

  return {
    kind: "generic",
    roleCounts,
    childComponents,
    width,
    height,
  };
}

/**
 * Vertical stacks with at least two adjacent heading→body pairs (no media).
 * Runs before `text_list_column` so FAQ-like columns are not mislabeled as generic text lists.
 */
function inferSimpleFaqColumn(node, children, childComponents, layout, roleCounts) {
  if (children.length < 4) {
    return null;
  }
  if (Number(roleCounts.image || 0) > 0 || Number(roleCounts["background-image"] || 0) > 0) {
    return null;
  }
  const columnLike = layout === "vertical" || isColumnLike(children);
  if (!columnLike) {
    return null;
  }
  let adjacentHeadingTextPairs = 0;
  for (let i = 0; i < childComponents.length - 1; i++) {
    if (childComponents[i] === "heading" && childComponents[i + 1] === "text") {
      adjacentHeadingTextPairs++;
    }
  }
  if (adjacentHeadingTextPairs < 2) {
    return null;
  }
  return { repeatedCount: adjacentHeadingTextPairs };
}

/** When a child is a single-widget wrapper (e.g. column group), classify from that leaf for pattern detection. */
function detectComponentLeafish(node) {
  const kids = Array.isArray(node?.children) ? node.children : [];
  if (kids.length === 1) {
    const parentKind = detectComponent(node);
    if (parentKind === "button" || parentKind === "image" || parentKind === "video" || parentKind === "background-image") {
      return parentKind;
    }
    return detectComponent(kids[0]);
  }
  return detectComponent(node);
}

/** Logo + nav links + optional CTA in a horizontal strip (leafish unwraps column groups from reconstruction). */
function inferMixedHeaderRow(node, children) {
  if (children.length < 2 || children.length > 10) {
    return false;
  }
  const layout = node.layout || "none";
  const rowLike = layout === "horizontal" || isRowLike(children);
  if (!rowLike) {
    return false;
  }
  const effective = children.map((child) => detectComponentLeafish(child));
  const imageLike = effective.filter((c) => c === "image" || c === "background-image").length;
  const textFlow = effective.filter((c) => c === "heading" || c === "text").length;
  const buttonLike = effective.filter((c) => c === "button").length;
  if (imageLike < 1) {
    return false;
  }
  if (textFlow >= 2) {
    return true;
  }
  if (textFlow >= 1 && buttonLike >= 1) {
    return true;
  }
  return false;
}

/** Row of logos: mostly image fills after unwrapping one-child wrappers (post-reconstruct column groups). */
function inferLogoStripRow(node, children) {
  if (children.length < 3) {
    return null;
  }
  const layout = node.layout || "none";
  const rowLike = layout === "horizontal" || isRowLike(children);
  if (!rowLike) {
    return null;
  }
  const effective = children.map((child) => detectComponentLeafish(child));
  const imageCount = effective.filter((c) => c === "image" || c === "background-image").length;
  const headingCount = effective.filter((c) => c === "heading").length;
  const textCount = effective.filter((c) => c === "text").length;
  if (imageCount >= Math.ceil(children.length * 0.75) && headingCount === 0 && textCount === 0) {
    return { repeatedCount: imageCount };
  }
  return null;
}

function inferMediaTextSplit(node, children, childComponents) {
  if (children.length !== 2) {
    return null;
  }

  const isRowLike = node.layout === "horizontal" || children[0].bounds?.x !== children[1].bounds?.x;
  if (!isRowLike) {
    return null;
  }

  const mediaIndex = childComponents.findIndex((component) => component === "image" || component === "background-image");
  if (mediaIndex === -1) {
    return null;
  }

  const textIndex = mediaIndex === 0 ? 1 : 0;
  const textCandidate = children[textIndex];
  const textPattern = inferTextDensity(textCandidate);
  if (textPattern.textualScore < 2) {
    return null;
  }

  return { mediaIndex, textIndex };
}

function inferTextDensity(node) {
  const children = Array.isArray(node.children) ? node.children : [];
  const components = children.map((child) => detectComponent(child));
  const counts = countValues(components);

  return {
    textualScore: counts.heading + counts.text + counts.button,
    counts,
  };
}

function inferEqualColumnsRow(node, children) {
  if (!Array.isArray(children) || children.length < 2 || children.length > 8) {
    return false;
  }

  const layout = node.layout || "none";
  const rowLike = layout === "horizontal" || isRowLike(children);
  if (!rowLike) {
    return false;
  }

  const widths = children.map((child) => Number(child.bounds?.width || 0));
  if (widths.length !== children.length || widths.some((value) => value <= 0)) {
    return false;
  }

  const sorted = widths.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  if (!median) {
    return false;
  }

  const widthTolerance = 0.12;
  const uniformCount = widths.filter((value) => withinTolerance(value, median, widthTolerance)).length;
  if (uniformCount / widths.length < 0.85) {
    return false;
  }

  return true;
}

function inferRepeatedSiblingPattern(node, children, childComponents) {
  if (children.length < 3) {
    return null;
  }

  const layout = node.layout || "none";
  const rowLike = layout === "horizontal" || isRowLike(children);
  const columnLike = layout === "vertical" || isColumnLike(children);

  const sectionCount = childComponents.filter((component) => component === "section").length;
  const headingCount = childComponents.filter((component) => component === "heading").length;
  const textCount = childComponents.filter((component) => component === "text").length;

  const similarSiblingCount = countSimilarSizedSiblings(children);

  if (rowLike && similarSiblingCount >= 3 && sectionCount >= Math.ceil(children.length * 0.6)) {
    return {
      kind: "repeated_cards_row",
      repeatedCount: similarSiblingCount,
    };
  }

  if (columnLike && (headingCount + textCount) >= Math.ceil(children.length * 0.75)) {
    return {
      kind: "text_list_column",
      repeatedCount: headingCount + textCount,
    };
  }

  return null;
}

function isRowLike(children) {
  if (children.length < 2) {
    return false;
  }

  const xs = children.map((child) => Number(child.bounds?.x || 0));
  const ys = children.map((child) => Number(child.bounds?.y || 0));
  const heights = children.map((child) => Number(child.bounds?.height || 0));
  const horizontalSpread = Math.max(...xs) - Math.min(...xs);
  const verticalSpread = Math.max(...ys) - Math.min(...ys);
  const avgHeight = heights.reduce((sum, value) => sum + value, 0) / heights.length || 1;
  return horizontalSpread > avgHeight && verticalSpread <= avgHeight * 1.2;
}

function isColumnLike(children) {
  if (children.length < 2) {
    return false;
  }

  const xs = children.map((child) => Number(child.bounds?.x || 0));
  const ys = children.map((child) => Number(child.bounds?.y || 0));
  const widths = children.map((child) => Number(child.bounds?.width || 0));
  const horizontalSpread = Math.max(...xs) - Math.min(...xs);
  const verticalSpread = Math.max(...ys) - Math.min(...ys);
  const avgWidth = widths.reduce((sum, value) => sum + value, 0) / widths.length || 1;
  return verticalSpread > avgWidth * 0.4 && horizontalSpread <= avgWidth * 0.8;
}

function countSimilarSizedSiblings(children) {
  const dimensions = children
    .map((child) => ({
      width: Number(child.bounds?.width || 0),
      height: Number(child.bounds?.height || 0),
    }))
    .filter((item) => item.width > 0 && item.height > 0);

  if (dimensions.length < 3) {
    return 0;
  }

  const avgWidth = dimensions.reduce((sum, item) => sum + item.width, 0) / dimensions.length;
  const avgHeight = dimensions.reduce((sum, item) => sum + item.height, 0) / dimensions.length;

  return dimensions.filter((item) => withinTolerance(item.width, avgWidth, 0.22) && withinTolerance(item.height, avgHeight, 0.28)).length;
}

function withinTolerance(value, baseline, toleranceRatio) {
  if (!baseline) {
    return false;
  }
  return Math.abs(value - baseline) <= baseline * toleranceRatio;
}

function countValues(values) {
  return values.reduce(
    (accumulator, value) => {
      accumulator[value] = (accumulator[value] || 0) + 1;
      return accumulator;
    },
    {
      section: 0,
      heading: 0,
      text: 0,
      button: 0,
      image: 0,
      "background-image": 0,
    },
  );
}

module.exports = {
  inferPattern,
};
