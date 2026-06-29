/**
 * Section fingerprint from Figma + IR (plan-time, before Elementor exists).
 *
 * Used by Phase C retrieval-boosted classification. Mirrors the term vocabulary
 * of `memory/fingerprint.js` where possible so sparse retrieval aligns with
 * stored memory records.
 */

const { sha1 } = require("../memory/schema");
const {
  bandHeight,
  bandTypo,
  ratioBand,
} = require("../memory/fingerprint");
const {
  collectRoleCounts,
  collectTextStats,
  positionInPage,
  isNodeRenderable,
} = require("../../planner/sectionSignals");

/**
 * @param {object} figmaNode
 * @param {object} irNode
 * @param {object} [pageContext]
 * @param {string[]} [candidateTypes]  top classifier votes (tie-break hint)
 * @returns {object} SectionFingerprint
 */
function buildIrSectionFingerprint({ figmaNode, irNode, pageContext, candidateTypes }) {
  const layoutSig = new Set();
  const layout = String(figmaNode?.layout || "").toLowerCase();
  if (layout === "horizontal") layoutSig.add("dir:row");
  else if (layout === "vertical") layoutSig.add("dir:column");
  else layoutSig.add("dir:unknown");

  const children = Array.isArray(figmaNode?.children)
    ? figmaNode.children.filter((c) => isNodeRenderable(c))
    : [];
  layoutSig.add(`cols:${children.length}`);

  const parentW = Number(figmaNode?.bounds?.width || figmaNode?.styles?.width || 0);
  if (children.length === 2 && parentW > 0) {
    const cw = children.map((c) => Number(c.bounds?.width || c.styles?.width || 0));
    const total = cw[0] + cw[1];
    if (total > 0) layoutSig.add(ratioBand(cw[0], total));
  }

  const h = Number(figmaNode?.bounds?.height || figmaNode?.styles?.height || 0);
  layoutSig.add(bandHeight(h));

  if (irNode?.kind) layoutSig.add(`ir:${irNode.kind}`);
  const patternKind = irNode?.pattern?.kind || irNode?.pattern?.id;
  if (patternKind) layoutSig.add(`pattern:${patternKind}`);

  const roleCounts = collectRoleCounts(figmaNode);
  const elementSig = new Set();
  if (roleCounts.headings > 0) elementSig.add(`role:heading:n${Math.min(roleCounts.headings, 9)}`);
  if (roleCounts.textBlocks > 0) elementSig.add(`role:text:n${Math.min(roleCounts.textBlocks, 9)}`);
  if (roleCounts.images > 0) elementSig.add("has:image");
  if (roleCounts.buttons > 0) elementSig.add("has:button");
  if (roleCounts.icons > 0) elementSig.add("has:icon");
  if (roleCounts.videos > 0) elementSig.add("has:video");
  if (roleCounts.vectors > 0) elementSig.add("has:vector");

  const typographySig = new Set();
  const textStats = collectTextStats(figmaNode);
  let maxFontSize = 0;
  function walkTypo(n) {
    if (!isNodeRenderable(n)) return;
    const fs = Number(n.styles?.fontSize || 0);
    if (fs > maxFontSize) maxFontSize = fs;
    for (const c of Array.isArray(n.children) ? n.children : []) walkTypo(c);
  }
  walkTypo(figmaNode);
  if (maxFontSize > 0) typographySig.add(`max:${bandTypo(maxFontSize)}`);
  const fam = String(figmaNode?.styles?.fontFamily || "").trim();
  if (fam) typographySig.add(`fam:${fam}`);

  const semanticsSig = new Set();
  const position = positionInPage(figmaNode, pageContext || {});
  semanticsSig.add(`pos:${position}`);
  if (Array.isArray(candidateTypes)) {
    for (const t of candidateTypes.slice(0, 3)) {
      if (t) semanticsSig.add(`cand:${t}`);
    }
  }

  const geometryHashInput = JSON.stringify({
    cols: children.length,
    h: Math.round(h),
    w: Math.round(parentW),
    roles: roleCounts,
  });
  const textHash = sha1(String(textStats.longest || figmaNode?.name || "").slice(0, 240)).slice(0, 16);

  return {
    layoutSig: [...layoutSig].sort(),
    typographySig: [...typographySig].sort(),
    elementSig: [...elementSig].sort(),
    semanticsSig: [...semanticsSig].sort(),
    geometryHash: sha1(geometryHashInput).slice(0, 16),
    textHash,
  };
}

module.exports = {
  buildIrSectionFingerprint,
};
