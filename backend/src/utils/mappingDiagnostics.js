const { isAbsoluteLayoutChild } = require("./layoutSizing");

function walkNodes(nodes, visitor) {
  if (!Array.isArray(nodes)) {
    return;
  }

  nodes.forEach((node) => {
    if (!node || typeof node !== "object") {
      return;
    }
    visitor(node);
    walkNodes(node.children, visitor);
  });
}

function readExportedImageScaleMode(node) {
  if (node?.image?.scaleMode) {
    return String(node.image.scaleMode);
  }

  const fills = node?.raw?.paint?.fills;
  if (!Array.isArray(fills)) {
    return null;
  }

  const paint = fills.find((item) => item && item.type === "IMAGE" && item.visible !== false && item.scaleMode);
  return paint?.scaleMode ? String(paint.scaleMode) : null;
}

/**
 * Summarizes Figma → Elementor mapping-relevant facts for diagnostics and warnings.
 * @param {unknown[]} nodes
 */
function collectMappingDiagnostics(nodes) {
  let absoluteLayoutChildCount = 0;
  let nodesWithStrokeWeight = 0;
  let nodesWithTypographyTextCase = 0;
  let figmaVideoLayerCount = 0;
  const imageScaleModeHistogram = {};

  walkNodes(nodes, (node) => {
    if (isAbsoluteLayoutChild(node)) {
      absoluteLayoutChildCount += 1;
    }

    if (Number(node?.styles?.strokeWeight || 0) > 0) {
      nodesWithStrokeWeight += 1;
    }

    const textCase = node?.styles?.textCase;
    if (textCase && String(textCase).toUpperCase() !== "ORIGINAL") {
      nodesWithTypographyTextCase += 1;
    }

    const scaleMode = readExportedImageScaleMode(node);
    if (scaleMode) {
      imageScaleModeHistogram[scaleMode] = (imageScaleModeHistogram[scaleMode] || 0) + 1;
    }

    if (node.video || node.semantic?.hasVideoFill) {
      figmaVideoLayerCount += 1;
    }
  });

  return {
    absoluteLayoutChildCount,
    nodesWithStrokeWeight,
    nodesWithTypographyTextCase,
    figmaVideoLayerCount,
    imageScaleModeHistogram,
  };
}

function buildMappingDiagnosticWarnings(diagnostics) {
  if (!diagnostics) {
    return [];
  }

  const warnings = [];
  if (diagnostics.absoluteLayoutChildCount > 0) {
    warnings.push(
      `${diagnostics.absoluteLayoutChildCount} layer(s) use Figma absolute positioning in auto-layout; parents use position:relative and children use custom offsets — verify on all breakpoints.`,
    );
  }

  if (diagnostics.nodesWithStrokeWeight > 0) {
    warnings.push(
      `${diagnostics.nodesWithStrokeWeight} layer(s) have vector strokes; solid strokes use Elementor borders, gradient strokes use border-image (applied on the live site via the importer plugin).`,
    );
  }

  const modes = Object.keys(diagnostics.imageScaleModeHistogram || {});
  if (modes.includes("FIT") || modes.includes("TILE")) {
    warnings.push(
      "Some image fills use FIT or TILE scale modes; object-fit mapping is approximate — spot-check raster crops.",
    );
  }

  if (diagnostics.nodesWithTypographyTextCase > 0) {
    warnings.push(
      `${diagnostics.nodesWithTypographyTextCase} text layer(s) use Figma text case; review uppercase/lowercase in the live theme fonts.`,
    );
  }

  if (Number(diagnostics.figmaVideoLayerCount || 0) > 0) {
    warnings.push(
      `${diagnostics.figmaVideoLayerCount} video layer(s) map to Elementor self-hosted video with a PNG poster only — set the MP4/WebM URL in the widget (Figma does not expose video bytes to plugins).`,
    );
  }

  return warnings;
}

function compactMappingDiagnostics(diagnostics) {
  if (!diagnostics || typeof diagnostics !== "object") {
    return {
      absoluteLayoutChildCount: 0,
      nodesWithStrokeWeight: 0,
      nodesWithTypographyTextCase: 0,
      figmaVideoLayerCount: 0,
      imageScaleModeKindCount: 0,
    };
  }

  return {
    absoluteLayoutChildCount: Number(diagnostics.absoluteLayoutChildCount || 0),
    nodesWithStrokeWeight: Number(diagnostics.nodesWithStrokeWeight || 0),
    nodesWithTypographyTextCase: Number(diagnostics.nodesWithTypographyTextCase || 0),
    figmaVideoLayerCount: Number(diagnostics.figmaVideoLayerCount || 0),
    imageScaleModeKindCount: Object.keys(diagnostics.imageScaleModeHistogram || {}).length,
  };
}

module.exports = {
  collectMappingDiagnostics,
  buildMappingDiagnosticWarnings,
  compactMappingDiagnostics,
};
