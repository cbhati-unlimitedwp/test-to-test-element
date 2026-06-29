/**
 * Phase 1: verify declared payload capabilities match actual node data
 * (catches mis-tagged exports, hand-edited JSON, or plugin/backend drift).
 */

function visitNodes(nodes, visitor) {
  if (!Array.isArray(nodes)) {
    return;
  }
  nodes.forEach((node) => {
    if (!node || typeof node !== "object") {
      return;
    }
    visitor(node);
    visitNodes(node.children, visitor);
  });
}

function layerHasExportableText(node) {
  const content = String(node.text || "").trim();
  if (!content) {
    return false;
  }
  if (String(node.figmaType || "") === "TEXT") {
    return true;
  }
  const role = String(node.role || "").toLowerCase();
  const type = String(node.type || "").toLowerCase();
  return role === "heading" || role === "text" || type === "text";
}

function hasRawPaintBlock(node) {
  return node?.raw && typeof node.raw.paint === "object" && node.raw.paint !== null;
}

function collectCapabilityDataIntegrityDiagnostics(selection, capabilities) {
  const caps = Array.isArray(capabilities) ? capabilities : [];
  const hasTextRunsCap = caps.includes("raw-text-runs");
  const hasPaintCap = caps.includes("raw-paint-effects-v1");
  const hasDesignTokensCap = caps.includes("design-tokens-v1");
  /** Current plugin sends both when export profile is full (non-fast). */
  const impliedFullPluginExport = hasTextRunsCap && hasPaintCap;

  let totalNodes = 0;
  let textMissingRuns = 0;
  let anyPaintPresent = false;

  visitNodes(selection, (node) => {
    totalNodes += 1;
    if (hasRawPaintBlock(node)) {
      anyPaintPresent = true;
    }
    if (hasTextRunsCap && layerHasExportableText(node)) {
      const runs = node.raw?.text?.runs;
      if (!Array.isArray(runs) || runs.length === 0) {
        textMissingRuns += 1;
      }
    }
  });

  return {
    totalNodes,
    textMissingRuns,
    anyPaintPresent,
    designTokensCapabilityDeclared: hasDesignTokensCap,
    textRunsCapabilityMismatch: hasTextRunsCap && textMissingRuns > 0,
    paintCapabilityMismatch: impliedFullPluginExport && !anyPaintPresent && totalNodes >= 1,
  };
}

function buildCapabilityDataIntegrityWarnings(diagnostics) {
  if (!diagnostics || typeof diagnostics !== "object") {
    return [];
  }
  const warnings = [];
  if (diagnostics.textRunsCapabilityMismatch) {
    warnings.push(
      `Data integrity: ${diagnostics.textMissingRuns} text layer(s) have visible copy but no raw.text.runs while "raw-text-runs" is declared; rich text mapping may be incomplete. Re-export with full fidelity (plugin: Fast mode off) or fix the exporter.`,
    );
  }
  if (diagnostics.paintCapabilityMismatch) {
    warnings.push(
      `Data integrity: "raw-paint-effects-v1" and "raw-text-runs" are declared (full export) but no layer includes raw.paint; paint/effect fidelity may be incomplete. Re-export with the current plugin or verify the payload was not stripped.`,
    );
  }
  return warnings;
}

module.exports = {
  collectCapabilityDataIntegrityDiagnostics,
  buildCapabilityDataIntegrityWarnings,
};
