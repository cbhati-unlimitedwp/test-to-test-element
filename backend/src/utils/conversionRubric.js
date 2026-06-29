/**
 * Phase 0 rubric v1 — machine-checkable structural fidelity signals on convert output.
 * Maps to the ~80% definition in ROADMAP.md (structure, diagnostics, responsive honesty).
 */

/**
 * @param {ReturnType<import('../services/figmaTransformService').convertSelectionToElementor>} result
 * @param {object} [expectations]
 */
function evaluateConversionRubric(result, expectations = {}) {
  const checks = [];
  const doc = result?.elementorDocument;
  const diagnostics = result?.diagnostics && typeof result.diagnostics === "object" ? result.diagnostics : {};
  const sanity = diagnostics.documentSanity || {};
  const stats = sanity.stats || {};
  const ir = diagnostics.ir || {};
  const roots = Array.isArray(ir.roots) ? ir.roots : [];
  const responsive = diagnostics.responsive || {};
  const confidence = diagnostics.confidence || {};

  function add(id, pass, message) {
    checks.push({ id, pass: Boolean(pass), message: String(message || "") });
  }

  add("document.content", Array.isArray(doc?.content) && doc.content.length > 0, "Elementor document has root content");
  add("document.sanity", (sanity.errors || []).length === 0, "Document passes sanity validation");
  add("document.nodeCount", Number(stats.nodeCount || 0) > 0, "Tree has at least one node");
  add("document.maxDepth", Number(stats.maxDepth || 0) >= 1, "Tree depth is at least 1");

  if (expectations.minNodeCount != null) {
    add(
      "document.minNodeCount",
      Number(stats.nodeCount || 0) >= Number(expectations.minNodeCount),
      `nodeCount >= ${expectations.minNodeCount}`,
    );
  }

  if (expectations.figmaImportMeta) {
    add("meta.figmaImport", doc?.figmaImport && typeof doc.figmaImport === "object", "figmaImport meta attached");
    add(
      "meta.confidence",
      doc?.figmaImport?.confidence && typeof doc.figmaImport.confidence === "object",
      "figmaImport.confidence present",
    );
  }

  if (expectations.confidenceBands) {
    const bands = confidence.bandCounts || {};
    const total = Number(bands.high || 0) + Number(bands.medium || 0) + Number(bands.low || 0);
    add("confidence.bands", total > 0, "IR confidence band counts recorded");
  }

  if (expectations.responsiveMode) {
    add(
      "responsive.mode",
      String(responsive.mode || "") === String(expectations.responsiveMode),
      `responsive.mode is ${expectations.responsiveMode}`,
    );
  }

  if (expectations.rootPatternKind) {
    const kind = roots[0]?.pattern?.kind || "";
    add(
      "ir.rootPattern",
      String(kind) === String(expectations.rootPatternKind),
      `root pattern.kind is ${expectations.rootPatternKind}`,
    );
  }

  if (expectations.designTokenCss) {
    add(
      "tokens.pageCss",
      Boolean(doc?.page_settings?.custom_css && String(doc.page_settings.custom_css).includes("--figma-")),
      "page_settings.custom_css includes Figma token CSS variables",
    );
  }

  if (expectations.minWidgetCount != null) {
    let widgets = 0;
    function walk(elements) {
      for (const el of elements || []) {
        if (el?.elType === "widget") {
          widgets += 1;
        }
        walk(el.elements);
      }
    }
    walk(doc?.content);
    add(
      "widgets.minCount",
      widgets >= Number(expectations.minWidgetCount),
      `widget count >= ${expectations.minWidgetCount}`,
    );
  }

  const passed = checks.filter((c) => c.pass).length;
  return {
    score: passed,
    maxScore: checks.length,
    pass: passed === checks.length,
    checks,
  };
}

module.exports = {
  evaluateConversionRubric,
};
