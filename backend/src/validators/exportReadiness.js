const { PNG } = require("pngjs");
const { isPlaceholderScreenshotSize, MIN_REAL_SCREENSHOT_DIMENSION } = require("../qa/screenshotCompare");

/**
 * @param {string} base64
 * @returns {{ width: number, height: number } | null}
 */
function pngDimensionsFromBase64(base64) {
  if (!base64) return null;
  try {
    const buf = Buffer.from(String(base64).replace(/^data:image\/\w+;base64,/, ""), "base64");
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height };
  } catch {
    return null;
  }
}

/**
 * @param {object} payload
 * @returns {{ ok: boolean, errors: string[], warnings: string[], checks: object }}
 */
function validateExportReadiness(payload) {
  const errors = [];
  const warnings = [];
  const checks = {};

  if (!payload || typeof payload !== "object") {
    return { ok: false, errors: ["payload must be an object"], warnings, checks };
  }

  const profile = String(payload.exportProfile || payload.export?.profile || "unknown").toLowerCase();
  checks.exportProfile = profile;
  if (profile === "fast") {
    errors.push('exportProfile is "fast" — use Full export (Fast mode off) for 80%+ fidelity.');
  } else if (profile !== "full" && profile !== "unknown") {
    warnings.push(`Unrecognized exportProfile "${profile}" — expected "full".`);
  } else if (profile === "unknown") {
    warnings.push("exportProfile missing — confirm Fast mode is off in the Figma plugin.");
  }

  const selection = Array.isArray(payload.selection) ? payload.selection : [];
  checks.selectionCount = selection.length;
  if (selection.length === 0) {
    errors.push("payload.selection is empty.");
  }

  const caps = Array.isArray(payload.capabilities) ? payload.capabilities : [];
  checks.capabilities = caps;
  if (caps.length === 0) {
    warnings.push("capabilities[] empty — plugin may be on an older build.");
  }

  const plannerMode = String(payload.plannerMode || payload.planner?.mode || "hybrid");
  checks.plannerMode = plannerMode;

  let figmaDims = null;
  if (payload.figmaScreenshot?.base64) {
    figmaDims = pngDimensionsFromBase64(payload.figmaScreenshot.base64);
  }
  if (!figmaDims && payload.assets && typeof payload.assets === "object") {
    for (const asset of Object.values(payload.assets)) {
      if (asset?.format === "png" && asset.base64) {
        figmaDims = pngDimensionsFromBase64(asset.base64);
        if (figmaDims) break;
      }
    }
  }
  checks.figmaScreenshotSize = figmaDims;
  if (!figmaDims) {
    warnings.push("No figmaScreenshot or PNG fallback asset — visual QA will need a manual frame capture.");
  } else if (isPlaceholderScreenshotSize(figmaDims)) {
    errors.push(
      `Figma screenshot is placeholder size (${figmaDims.width}x${figmaDims.height}); need >= ${MIN_REAL_SCREENSHOT_DIMENSION}px.`
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    checks,
  };
}

module.exports = {
  validateExportReadiness,
  pngDimensionsFromBase64,
};
