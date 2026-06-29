/**
 * Phase 5 — per-section visual QA by comparing vertical bands of the full-page
 * Figma and WordPress screenshots. Section Y-ranges come from Figma bounds on
 * the conversion plan (not hardcoded layout).
 */

const { PNG } = require("pngjs");
const {
  comparePngImages,
  readPngBuffer,
  isPlaceholderScreenshotSize,
  VISUAL_SCORE_THRESHOLD,
} = require("./screenshotCompare");
/**
 * @param {object[]} selection
 * @param {string} nodeId
 * @returns {object | null}
 */
function findNodeById(selection, nodeId) {
  const target = String(nodeId || "");
  if (!target) return null;
  function walk(node) {
    if (!node || typeof node !== "object") return null;
    if (String(node.id || "") === target) return node;
    for (const child of Array.isArray(node.children) ? node.children : []) {
      const hit = walk(child);
      if (hit) return hit;
    }
    return null;
  }
  for (const root of Array.isArray(selection) ? selection : []) {
    const hit = walk(root);
    if (hit) return hit;
  }
  return null;
}

/**
 * @param {object[]} selection
 * @returns {{ pageY: number, pageHeight: number }}
 */
function resolvePageBounds(selection) {
  let minY = Number.POSITIVE_INFINITY;
  let maxY = 0;
  for (const root of Array.isArray(selection) ? selection : []) {
    const y = Number(root?.bounds?.y || 0);
    const h = Number(root?.bounds?.height || root?.styles?.height || 0);
    if (!Number.isFinite(y) || h <= 0) continue;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y + h);
  }
  if (!Number.isFinite(minY) || maxY <= minY) {
    return { pageY: 0, pageHeight: 1 };
  }
  return { pageY: minY, pageHeight: maxY - minY };
}

/**
 * @param {import('pngjs').PNG} png
 * @param {number} yStartRatio 0..1
 * @param {number} yEndRatio 0..1
 * @returns {import('pngjs').PNG}
 */
function cropPngVerticalBand(png, yStartRatio, yEndRatio) {
  const y0 = Math.max(0, Math.floor(png.height * Math.max(0, Math.min(1, yStartRatio))));
  const y1 = Math.min(png.height, Math.ceil(png.height * Math.max(0, Math.min(1, yEndRatio))));
  const bandHeight = Math.max(1, y1 - y0);
  const out = new PNG({ width: png.width, height: bandHeight });
  for (let row = 0; row < bandHeight; row += 1) {
    const srcRow = y0 + row;
    const srcStart = (png.width * srcRow) << 2;
    const dstStart = (png.width * row) << 2;
    png.data.copy(out.data, dstStart, srcStart, srcStart + (png.width << 2));
  }
  return out;
}

/**
 * Build normalized vertical bands for top-level plan sections.
 *
 * @param {object[]} planSections
 * @param {object[]} selection
 * @returns {Array<{ sourceNodeId: string, name: string, pageSectionType: string, yStartRatio: number, yEndRatio: number }>}
 */
function buildSectionBands(planSections, selection) {
  const { pageY, pageHeight } = resolvePageBounds(selection);
  const bands = [];

  for (const section of Array.isArray(planSections) ? planSections : []) {
    const node = findNodeById(selection, section.sourceNodeId);
    if (!node?.bounds) continue;
    const y = Number(node.bounds.y || 0);
    const h = Number(node.bounds.height || 0);
    if (h <= 0) continue;
    const yStartRatio = (y - pageY) / pageHeight;
    const yEndRatio = (y - pageY + h) / pageHeight;
    bands.push({
      sourceNodeId: String(section.sourceNodeId || ""),
      name: String(section.name || ""),
      pageSectionType: String(section.pageSectionType || "generic"),
      strategy: String(section.strategy || ""),
      yStartRatio: Math.max(0, Math.min(1, yStartRatio)),
      yEndRatio: Math.max(0, Math.min(1, yEndRatio)),
    });
  }

  if (bands.length === 0 && Array.isArray(selection) && selection.length > 0) {
    bands.push({
      sourceNodeId: String(selection[0]?.id || ""),
      name: String(selection[0]?.name || "Page"),
      pageSectionType: "generic",
      strategy: "",
      yStartRatio: 0,
      yEndRatio: 1,
    });
  }

  return bands;
}

/**
 * @param {Buffer} figmaBuffer
 * @param {Buffer} wordpressBuffer
 * @param {object} conversionPlan
 * @param {object[]} selection
 * @param {{ threshold?: number }} [options]
 */
function compareSectionsVisualQa(figmaBuffer, wordpressBuffer, conversionPlan, selection, options = {}) {
  const threshold = Number.isFinite(options.threshold) ? options.threshold : VISUAL_SCORE_THRESHOLD;
  const figmaPng = readPngBuffer(figmaBuffer);
  const wpPng = readPngBuffer(wordpressBuffer);

  const placeholderScreenshot =
    isPlaceholderScreenshotSize({ width: figmaPng.width, height: figmaPng.height }) ||
    isPlaceholderScreenshotSize({ width: wpPng.width, height: wpPng.height });

  const topSections = Array.isArray(conversionPlan?.sections) ? conversionPlan.sections : [];
  const bands = buildSectionBands(topSections, selection);

  const sectionScores = bands.map((band) => {
    const figmaBand = cropPngVerticalBand(figmaPng, band.yStartRatio, band.yEndRatio);
    const wpBand = cropPngVerticalBand(wpPng, band.yStartRatio, band.yEndRatio);
    const comparison = comparePngImages(figmaBand, wpBand);
    const passed = comparison.visualScore >= threshold && !placeholderScreenshot;
    return {
      sourceNodeId: band.sourceNodeId,
      name: band.name,
      pageSectionType: band.pageSectionType,
      strategy: band.strategy,
      yStartRatio: round3(band.yStartRatio),
      yEndRatio: round3(band.yEndRatio),
      visualScore: comparison.visualScore,
      colorScore: comparison.colorScore,
      structuralScore: comparison.structuralScore,
      passedThreshold: passed,
      needsReview: !passed,
      details: {
        figmaBandSize: { width: figmaBand.width, height: figmaBand.height },
        wordpressBandSize: { width: wpBand.width, height: wpBand.height },
      },
    };
  });

  const pageComparison = comparePngImages(figmaPng, wpPng);
  const worst = sectionScores.length
    ? sectionScores.reduce((a, b) => (a.visualScore <= b.visualScore ? a : b))
    : null;

  return {
    version: "1.0",
    threshold,
    placeholderScreenshot,
    trustworthy: !placeholderScreenshot,
    pageVisualScore: pageComparison.visualScore,
    pageColorScore: pageComparison.colorScore,
    pageStructuralScore: pageComparison.structuralScore,
    sectionCount: sectionScores.length,
    sectionScores,
    failedSectionCount: sectionScores.filter((s) => s.needsReview).length,
    worstSection: worst
      ? {
          sourceNodeId: worst.sourceNodeId,
          name: worst.name,
          visualScore: worst.visualScore,
          pageSectionType: worst.pageSectionType,
        }
      : null,
    comparedAt: new Date().toISOString(),
  };
}

/**
 * Attach section QA onto plan sections (top-level + flat lookup).
 *
 * @param {object} plan
 * @param {object} sectionQaResult
 */
function attachSectionQaToPlan(plan, sectionQaResult) {
  if (!plan || typeof plan !== "object" || !sectionQaResult) {
    return plan;
  }
  const byId = new Map(
    (sectionQaResult.sectionScores || []).map((s) => [String(s.sourceNodeId), s]),
  );

  function walk(section) {
    if (!section || typeof section !== "object") return;
    const hit = byId.get(String(section.sourceNodeId || ""));
    if (hit) {
      section.visualQa = {
        visualScore: hit.visualScore,
        colorScore: hit.colorScore,
        structuralScore: hit.structuralScore,
        passedThreshold: hit.passedThreshold,
        needsReview: hit.needsReview,
      };
    }
    for (const child of section.children || []) {
      walk(child);
    }
  }

  for (const section of plan.sections || []) {
    walk(section);
  }

  plan.visualQa = {
    version: sectionQaResult.version,
    pageVisualScore: sectionQaResult.pageVisualScore,
    threshold: sectionQaResult.threshold,
    failedSectionCount: sectionQaResult.failedSectionCount,
    worstSection: sectionQaResult.worstSection,
    comparedAt: sectionQaResult.comparedAt,
  };

  return plan;
}

function round3(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

module.exports = {
  buildSectionBands,
  cropPngVerticalBand,
  compareSectionsVisualQa,
  attachSectionQaToPlan,
  resolvePageBounds,
  findNodeById,
};
