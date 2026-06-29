const { detectComponentWithScore } = require("../utils/componentRules");

function reconstructSelection(selection) {
  const diagnostics = {
    semanticReconciliations: 0,
    layoutInferences: 0,
    constraintLayoutInferences: 0,
    heroSplitNormalizations: 0,
    reorderedChildren: 0,
    sectionBandGroups: 0,
    columnGroups: 0,
    invisibleNodesSkipped: 0,
  };

  const reconstructed = selection.map((node) => reconstructNode(node, diagnostics));
  return {
    selection: reconstructed,
    diagnostics,
  };
}

function reconstructNode(node, diagnostics) {
  if (!node || typeof node !== "object" || Array.isArray(node)) {
    return node;
  }

  const children = Array.isArray(node.children) ? node.children.map((child) => reconstructNode(child, diagnostics)) : [];
  const visibleChildren = children.filter((child) => {
    if (!child || typeof child !== "object" || Array.isArray(child)) {
      return true;
    }
    const isVisible = child.raw?.layout?.visible !== false;
    if (!isVisible) {
      diagnostics.invisibleNodesSkipped += 1;
    }
    return isVisible;
  });
  const reconstructed = {
    ...node,
    children: visibleChildren,
  };

  const inferredLayout = inferLayoutFromGeometry(reconstructed);
  const inferredConstraintLayout = inferLayoutFromRawConstraints(reconstructed);
  const inferredHeroLayout = inferHeroSplitLayout(reconstructed);
  const shouldInferLayout = reconstructed.layout === "none" || !reconstructed.layout;
  if (shouldInferLayout && (inferredHeroLayout || inferredConstraintLayout || inferredLayout)) {
    reconstructed.layout = inferredHeroLayout || inferredConstraintLayout || inferredLayout;
    diagnostics.layoutInferences += 1;
    if (inferredHeroLayout) {
      diagnostics.heroSplitNormalizations += 1;
    }
    if (inferredConstraintLayout) {
      diagnostics.constraintLayoutInferences += 1;
    }
  } else if (
    String(reconstructed.layout || "").toLowerCase() === "vertical" &&
    inferredConstraintLayout !== "vertical" &&
    (inferredLayout === "horizontal" || inferredHeroLayout === "horizontal")
  ) {
    // Figma auto-layout often tags the parent as vertical while absolute-positioned children
    // form a row (e.g. text column + image column). Elementor needs flex_direction row here.
    reconstructed.layout = "horizontal";
    diagnostics.layoutInferences += 1;
    if (inferredHeroLayout === "horizontal") {
      diagnostics.heroSplitNormalizations += 1;
    }
  }

  if (Array.isArray(reconstructed.children) && reconstructed.children.length > 1) {
    const orderedChildren = orderChildrenForLayout(reconstructed.children, reconstructed.layout);
    if (isChildOrderChanged(reconstructed.children, orderedChildren)) {
      reconstructed.children = orderedChildren;
      diagnostics.reorderedChildren += 1;
    }
  }

  const sectionBands = buildSectionBands(reconstructed);
  if (sectionBands) {
    reconstructed.children = sectionBands;
    reconstructed.layout = "vertical";
    reconstructed.semantic = {
      ...(reconstructed.semantic || {}),
      role: "section",
      confidence: Math.max(Number(reconstructed.semantic?.confidence || 0), 0.85),
      inferredFrom: mergeInferenceReason(reconstructed.semantic?.inferredFrom, "backend-section-bands"),
    };
    reconstructed.role = "section";
    diagnostics.sectionBandGroups += sectionBands.length;
  }

  const columnGroups = buildColumnGroups(reconstructed);
  if (columnGroups) {
    reconstructed.children = columnGroups;
    reconstructed.layout = "horizontal";
    reconstructed.semantic = {
      ...(reconstructed.semantic || {}),
      role: "section",
      confidence: Math.max(Number(reconstructed.semantic?.confidence || 0), 0.85),
      inferredFrom: mergeInferenceReason(reconstructed.semantic?.inferredFrom, "backend-column-groups"),
    };
    reconstructed.role = "section";
    diagnostics.columnGroups += columnGroups.length;
  }

  const scored = detectComponentWithScore(reconstructed);
  const inferredRole = mapComponentToRole(scored.component);
  const semanticConfidence = Number(reconstructed.semantic?.confidence || 0);
  const shouldReconcile =
    !reconstructed.semantic?.role ||
    semanticConfidence < 0.75 ||
    String(reconstructed.semantic?.role || "").toLowerCase() === "group";

  if (shouldReconcile) {
    reconstructed.semantic = {
      ...(reconstructed.semantic || {}),
      role: inferredRole,
      confidence: Math.max(semanticConfidence, confidenceFromScore(scored.scores[scored.component] || 0)),
      inferredFrom: mergeInferenceReason(reconstructed.semantic?.inferredFrom, "backend-score-reconcile"),
    };
    reconstructed.role = inferredRole;
    diagnostics.semanticReconciliations += 1;
  }

  return reconstructed;
}

function inferLayoutFromGeometry(node) {
  if (!Array.isArray(node.children) || node.children.length < 2) {
    return null;
  }

  const bounded = node.children.filter((child) => child?.bounds);
  if (bounded.length < 2) {
    return null;
  }

  const xs = bounded.map((child) => Number(child.bounds.x || 0));
  const ys = bounded.map((child) => Number(child.bounds.y || 0));
  const widths = bounded.map((child) => Number(child.bounds.width || 0));
  const heights = bounded.map((child) => Number(child.bounds.height || 0));

  const horizontalSpread = Math.max(...xs) - Math.min(...xs);
  const verticalSpread = Math.max(...ys) - Math.min(...ys);
  const avgWidth = widths.reduce((sum, value) => sum + value, 0) / widths.length;
  const avgHeight = heights.reduce((sum, value) => sum + value, 0) / heights.length;

  if (horizontalSpread > avgWidth * 0.7 && verticalSpread < avgHeight * 0.9) {
    return "horizontal";
  }

  // Header band + side-by-side columns: overall y-span is tall, but children still form a clear horizontal split.
  if (bounded.length >= 2 && horizontalSpread > avgWidth * 0.95 && verticalSpread < avgHeight * 1.55) {
    return "horizontal";
  }

  if (verticalSpread > avgHeight * 0.7) {
    return "vertical";
  }

  return null;
}

function inferLayoutFromRawConstraints(node) {
  if (!Array.isArray(node.children) || node.children.length < 2) {
    return null;
  }

  const constrained = node.children
    .map((child) => child?.raw?.layout?.constraints)
    .filter((value) => value && typeof value === "object");

  if (constrained.length < 2) {
    return null;
  }

  const horizontalStretch = constrained.filter((item) => String(item.horizontal || "").toUpperCase() === "STRETCH").length;
  const verticalStretch = constrained.filter((item) => String(item.vertical || "").toUpperCase() === "STRETCH").length;

  if (horizontalStretch >= 2 && verticalStretch <= 1) {
    return "vertical";
  }

  if (verticalStretch >= 2 && horizontalStretch <= 1) {
    return "horizontal";
  }

  return null;
}

function inferHeroSplitLayout(node) {
  if (!Array.isArray(node.children) || node.children.length < 2) {
    return null;
  }

  const childSignals = node.children.map((child) => {
    const scored = detectComponentWithScore(child);
    return {
      child,
      component: scored.component,
      score: scored.scores[scored.component] || 0,
    };
  });

  const mediaCandidate = childSignals.find((item) => item.component === "image" || item.component === "background-image");
  const textishCandidates = childSignals.filter(
    (item) => item.component === "text" || item.component === "heading" || item.component === "button" || item.component === "section",
  );

  if (!mediaCandidate || textishCandidates.length === 0) {
    return null;
  }

  const mediaArea = Number(mediaCandidate.child.bounds?.width || 0) * Number(mediaCandidate.child.bounds?.height || 0);
  const textCluster = textishCandidates
    .map((item) => ({
      item,
      textualScore: textDensityScore(item.child),
    }))
    .sort((a, b) => b.textualScore - a.textualScore)[0];

  if (!textCluster || textCluster.textualScore < 0.8 || mediaArea < 40000) {
    return null;
  }

  const mediaY = Number(mediaCandidate.child.bounds?.y || 0);
  const textY = Number(textCluster.item.child.bounds?.y || 0);
  const mediaH = Number(mediaCandidate.child.bounds?.height || 0);
  const textH = Number(textCluster.item.child.bounds?.height || 0);
  const verticalOffset = Math.abs((mediaY + mediaH / 2) - (textY + textH / 2));
  const avgHeight = (mediaH + textH) / 2 || 1;

  return verticalOffset <= avgHeight * 0.9 ? "horizontal" : null;
}

function textDensityScore(node) {
  const scored = detectComponentWithScore(node);
  if (scored.component === "text" || scored.component === "heading" || scored.component === "button") {
    return 2;
  }

  const children = Array.isArray(node.children) ? node.children : [];
  if (children.length === 0) {
    return 0;
  }

  let textual = 0;
  children.forEach((child) => {
    const childScored = detectComponentWithScore(child);
    if (childScored.component === "text" || childScored.component === "heading" || childScored.component === "button") {
      textual += 1;
    }
  });

  return textual / children.length;
}

function orderChildrenForLayout(children, layout) {
  const copy = [...children];
  if (layout === "horizontal") {
    copy.sort((left, right) => {
      const xDelta = Number(left.bounds?.x || 0) - Number(right.bounds?.x || 0);
      if (xDelta !== 0) {
        return xDelta;
      }
      return zIndexValue(left) - zIndexValue(right);
    });
    return copy;
  }

  if (layout === "vertical") {
    copy.sort((left, right) => {
      const yDelta = Number(left.bounds?.y || 0) - Number(right.bounds?.y || 0);
      if (yDelta !== 0) {
        return yDelta;
      }
      return zIndexValue(left) - zIndexValue(right);
    });
    return copy;
  }

  copy.sort((left, right) => zIndexValue(left) - zIndexValue(right));
  return copy;
}

function isChildOrderChanged(original, ordered) {
  if (original.length !== ordered.length) {
    return true;
  }
  for (let index = 0; index < original.length; index += 1) {
    if (original[index]?.id !== ordered[index]?.id) {
      return true;
    }
  }
  return false;
}

function zIndexValue(node) {
  const value = Number(node?.raw?.geometry?.zIndex);
  if (!Number.isFinite(value)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return value;
}

function buildSectionBands(node) {
  const children = Array.isArray(node.children) ? node.children : [];
  if (children.length < 4) {
    return null;
  }

  const bounded = children.filter((child) => child?.bounds);
  if (bounded.length < 4) {
    return null;
  }

  const sorted = [...bounded].sort((left, right) => Number(left.bounds?.y || 0) - Number(right.bounds?.y || 0));
  if (hasHeavyOverlap(sorted)) {
    return null;
  }
  const heights = sorted.map((child) => Number(child.bounds?.height || 0)).filter((value) => value > 0);
  const avgHeight = heights.reduce((sum, value) => sum + value, 0) / (heights.length || 1);
  const threshold = Math.max(80, avgHeight * 0.9);

  const groups = [];
  let current = [];
  let previousCenter = null;

  sorted.forEach((child) => {
    const centerY = Number(child.bounds?.y || 0) + Number(child.bounds?.height || 0) / 2;
    if (previousCenter == null || Math.abs(centerY - previousCenter) <= threshold) {
      current.push(child);
    } else {
      groups.push(current);
      current = [child];
    }
    previousCenter = centerY;
  });

  if (current.length > 0) {
    groups.push(current);
  }

  if (groups.length < 2) {
    return null;
  }

  const hasMeaningfulSplit = groups.some((group) => group.length >= 2);
  if (!hasMeaningfulSplit) {
    return null;
  }

  return groups.map((group, index) => toSectionBandNode(node, group, index));
}

function toSectionBandNode(parent, group, index) {
  const xs = group.map((child) => Number(child.bounds?.x || 0));
  const ys = group.map((child) => Number(child.bounds?.y || 0));
  const rights = group.map((child) => Number(child.bounds?.x || 0) + Number(child.bounds?.width || 0));
  const bottoms = group.map((child) => Number(child.bounds?.y || 0) + Number(child.bounds?.height || 0));

  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const width = Math.max(...rights) - x;
  const height = Math.max(...bottoms) - y;

  return {
    id: `${parent.id}-band-${index + 1}`,
    name: `${parent.name || "Section"} Band ${index + 1}`,
    type: "section",
    role: "section",
    layout: "none",
    bounds: {
      x,
      y,
      width,
      height,
    },
    styles: {},
    semantic: {
      role: "section",
      confidence: 0.85,
      isBackgroundImage: false,
      isDecorative: false,
      hasImageFill: false,
      inferredFrom: ["backend-section-bands"],
    },
    children: group,
  };
}

function buildColumnGroups(node) {
  const children = Array.isArray(node.children) ? node.children : [];
  if (children.length < 3) {
    return null;
  }

  const bounded = children.filter((child) => child?.bounds);
  if (bounded.length < 3) {
    return null;
  }

  const withCenter = bounded
    .map((child) => ({
      child,
      centerX: Number(child.bounds?.x || 0) + Number(child.bounds?.width || 0) / 2,
      width: Number(child.bounds?.width || 0),
    }))
    .sort((left, right) => left.centerX - right.centerX);
  if (hasHeavyOverlap(bounded)) {
    return null;
  }

  const avgWidth = withCenter.reduce((sum, item) => sum + item.width, 0) / withCenter.length || 1;
  const threshold = Math.max(120, avgWidth * 0.85);

  const groups = [];
  let current = [];
  let previousCenter = null;
  withCenter.forEach((item) => {
    if (previousCenter == null || Math.abs(item.centerX - previousCenter) <= threshold) {
      current.push(item.child);
    } else {
      groups.push(current);
      current = [item.child];
    }
    previousCenter = item.centerX;
  });
  if (current.length > 0) {
    groups.push(current);
  }

  if (groups.length < 2 || groups.length > 4) {
    return null;
  }

  const meaningfulColumns = groups.filter((group) => group.length >= 1).length;
  if (meaningfulColumns < 2) {
    return null;
  }

  return groups.map((group, index) => toColumnNode(node, group, index));
}

function toColumnNode(parent, group, index) {
  const xs = group.map((child) => Number(child.bounds?.x || 0));
  const ys = group.map((child) => Number(child.bounds?.y || 0));
  const rights = group.map((child) => Number(child.bounds?.x || 0) + Number(child.bounds?.width || 0));
  const bottoms = group.map((child) => Number(child.bounds?.y || 0) + Number(child.bounds?.height || 0));
  const orderedChildren = [...group].sort((left, right) => Number(left.bounds?.y || 0) - Number(right.bounds?.y || 0));

  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const width = Math.max(...rights) - x;
  const height = Math.max(...bottoms) - y;

  return {
    id: `${parent.id}-col-${index + 1}`,
    name: `${parent.name || "Section"} Column ${index + 1}`,
    type: "section",
    role: "section",
    layout: "vertical",
    bounds: {
      x,
      y,
      width,
      height,
    },
    styles: {},
    semantic: {
      role: "section",
      confidence: 0.84,
      isBackgroundImage: false,
      isDecorative: false,
      hasImageFill: false,
      inferredFrom: ["backend-column-groups"],
    },
    children: orderedChildren,
  };
}

function mapComponentToRole(component) {
  if (component === "background-image") {
    return "image";
  }
  if (component === "section") {
    return "section";
  }
  if (component === "video") {
    return "video";
  }
  return component;
}

function hasHeavyOverlap(children) {
  if (!Array.isArray(children) || children.length < 2) {
    return false;
  }

  let overlapPairs = 0;
  let totalPairs = 0;
  for (let i = 0; i < children.length; i += 1) {
    for (let j = i + 1; j < children.length; j += 1) {
      const left = children[i];
      const right = children[j];
      if (!left?.bounds || !right?.bounds) {
        continue;
      }
      totalPairs += 1;
      if (intersects(left.bounds, right.bounds)) {
        overlapPairs += 1;
      }
    }
  }

  if (totalPairs === 0) {
    return false;
  }

  return overlapPairs / totalPairs >= 0.35;
}

function intersects(a, b) {
  const aLeft = Number(a.x || 0);
  const aTop = Number(a.y || 0);
  const aRight = aLeft + Number(a.width || 0);
  const aBottom = aTop + Number(a.height || 0);

  const bLeft = Number(b.x || 0);
  const bTop = Number(b.y || 0);
  const bRight = bLeft + Number(b.width || 0);
  const bBottom = bTop + Number(b.height || 0);

  return aLeft < bRight && aRight > bLeft && aTop < bBottom && aBottom > bTop;
}

function confidenceFromScore(score) {
  if (score >= 9) {
    return 0.95;
  }
  if (score >= 7) {
    return 0.88;
  }
  if (score >= 5) {
    return 0.8;
  }
  return 0.72;
}

function mergeInferenceReason(reasons, value) {
  const base = Array.isArray(reasons) ? reasons : [];
  if (base.includes(value)) {
    return base;
  }
  return [...base, value];
}

module.exports = {
  reconstructSelection,
};
