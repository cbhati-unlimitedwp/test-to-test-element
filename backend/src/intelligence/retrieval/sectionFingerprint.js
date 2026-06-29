/**
 * Public retrieval-layer entry for section fingerprints.
 * Implementation lives in memory/fingerprint.js (Phase A).
 */

const { buildSectionFingerprint, bandWidth, bandHeight, bandTypo, ratioBand } = require("../memory/fingerprint");

module.exports = {
  buildSectionFingerprint,
  bandWidth,
  bandHeight,
  bandTypo,
  ratioBand,
};
