/**
 * CI-only structural PNG (128×128) for reference datasets when no real frame capture exists.
 * Not a substitute for client acceptance — still flagged via human-notes / acceptPlaceholderScreenshots.
 */

const { PNG } = require("pngjs");

const STRUCTURAL_REFERENCE_WIDTH = 128;
const STRUCTURAL_REFERENCE_HEIGHT = 128;

let cachedBase64 = null;

/**
 * @returns {string} base64 PNG (no data: prefix)
 */
function structuralReferencePngBase64() {
  if (cachedBase64) {
    return cachedBase64;
  }
  const png = new PNG({ width: STRUCTURAL_REFERENCE_WIDTH, height: STRUCTURAL_REFERENCE_HEIGHT });
  for (let y = 0; y < STRUCTURAL_REFERENCE_HEIGHT; y += 1) {
    for (let x = 0; x < STRUCTURAL_REFERENCE_WIDTH; x += 1) {
      const idx = (STRUCTURAL_REFERENCE_WIDTH * y + x) << 2;
      png.data[idx] = 40 + Math.floor((x / STRUCTURAL_REFERENCE_WIDTH) * 80);
      png.data[idx + 1] = 60 + Math.floor((y / STRUCTURAL_REFERENCE_HEIGHT) * 60);
      png.data[idx + 2] = 100;
      png.data[idx + 3] = 255;
    }
  }
  cachedBase64 = PNG.sync.write(png).toString("base64");
  return cachedBase64;
}

module.exports = {
  structuralReferencePngBase64,
  STRUCTURAL_REFERENCE_WIDTH,
  STRUCTURAL_REFERENCE_HEIGHT,
};
