const { walkPlanSections } = require("./planWalk");

/**
 * @param {object} assets
 * @param {string} ref
 * @returns {object | null}
 */
function resolveAsset(assets, ref) {
  if (!ref || !assets || typeof assets !== "object") return null;
  return assets[ref] || null;
}

/**
 * @param {object} asset
 * @returns {boolean}
 */
function isUsableSvgAsset(asset) {
  if (!asset?.base64) return false;
  const format = String(asset.format || "").toLowerCase();
  if (format === "svg") return true;
  const decoded = Buffer.from(String(asset.base64).replace(/^data:[^;]+;base64,/, ""), "base64")
    .toString("utf8", 0, 200)
    .trim();
  return decoded.startsWith("<svg") || decoded.startsWith("<?xml");
}

/**
 * @param {object} plan
 * @param {object} [assets]
 * @param {object} [elementorDocument]
 * @returns {{ ok: boolean, errors: string[], warnings: string[], items: Array<object> }}
 */
function validateSvgFallbackReadiness(plan, assets = {}, elementorDocument = null) {
  const errors = [];
  const warnings = [];
  const items = [];

  const sections = walkPlanSections(plan).filter((s) => s.strategy === "svg_fallback");
  if (sections.length === 0) {
    return {
      ok: true,
      errors,
      warnings: ["No svg_fallback sections in plan — skip SVG-specific Elementor checks for this export."],
      items,
      total: 0,
    };
  }

  const widgetHasSvgClass = elementorDocument
    ? JSON.stringify(elementorDocument).includes("figma-svg-fallback")
    : null;

  for (const section of sections) {
    const svgRef = section.fallbackSvgAssetRef || section.fallbackAssetRef;
    const svgAsset = resolveAsset(assets, svgRef);
    const pngRef = section.fallbackAssetRef;
    const pngAsset = pngRef && pngRef !== svgRef ? resolveAsset(assets, pngRef) : null;

    const item = {
      sourceNodeId: section.sourceNodeId,
      name: section.name,
      sectionType: section.sectionType,
      fallbackSvgAssetRef: svgRef || null,
      fallbackAssetRef: pngRef || null,
      hasSvgBytes: isUsableSvgAsset(svgAsset),
      hasPngFallback: Boolean(pngAsset?.base64),
      reason: section.reason || "",
    };
    items.push(item);

    if (!svgRef) {
      errors.push(`svg_fallback section "${section.name || section.sourceNodeId}" has no fallbackSvgAssetRef.`);
    } else if (!isUsableSvgAsset(svgAsset)) {
      if (pngAsset?.base64) {
        warnings.push(
          `Section "${section.name || section.sourceNodeId}": SVG asset missing; PNG fallback present — verify image widget in Elementor.`
        );
      } else {
        errors.push(
          `Section "${section.name || section.sourceNodeId}": svg_fallback planned but no SVG/PNG bytes in payload.assets[${svgRef}].`
        );
      }
    }
  }

  if (elementorDocument && sections.length > 0 && widgetHasSvgClass === false) {
    warnings.push("Elementor document has no figma-svg-fallback class — mapper may have skipped SVG widgets.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    items,
    total: sections.length,
  };
}

module.exports = {
  validateSvgFallbackReadiness,
  isUsableSvgAsset,
};
