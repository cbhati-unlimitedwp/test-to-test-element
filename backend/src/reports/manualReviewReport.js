/**
 * Manual review report — flatten a conversion plan and pull out every section
 * that needs human attention in Elementor (strategy: manual_review, png_fallback,
 * hybrid with low confidence, or warnings).
 *
 * Used by scripts/manual-review-report.cjs to produce a per-slug markdown checklist.
 */

const MANUAL_STRATEGIES = new Set(["manual_review", "png_fallback", "svg_fallback", "hybrid"]);

/**
 * @param {{ children?: Array, [key: string]: any }} section
 * @param {Array<object>} acc
 * @param {Array<string>} parentPath
 */
function walkSections(section, acc, parentPath) {
  if (!section || typeof section !== "object") {
    return;
  }
  const here = parentPath.concat(section.name || section.sectionType || section.sourceNodeId || "?");
  if (MANUAL_STRATEGIES.has(section.strategy)) {
    acc.push({
      path: here,
      sourceNodeId: section.sourceNodeId || "",
      elementorElementId: section.elementorElementId || "",
      name: section.name || "",
      sectionType: section.sectionType || "generic",
      strategy: section.strategy,
      confidence: Number(section.confidence) || 0,
      messinessScore: Number(section.complexity?.messinessScore) || 0,
      reason: section.reason || "",
      fallbackAssetRef: section.fallbackAssetRef || null,
      fallbackSvgAssetRef: section.fallbackSvgAssetRef || null,
    });
  }
  if (Array.isArray(section.children)) {
    for (const child of section.children) {
      walkSections(child, acc, here);
    }
  }
}

/**
 * @param {object} plan conversion plan (from quality-score sibling conversion-plan.json or diagnostics)
 * @returns {{ slug?: string, mode?: string, total: number, items: Array<object>, summary: object }}
 */
function buildManualReviewReport(plan) {
  if (!plan || typeof plan !== "object") {
    return { mode: "", total: 0, items: [], summary: {} };
  }
  const items = [];
  const sections = Array.isArray(plan.sections) ? plan.sections : [];
  for (const section of sections) {
    walkSections(section, items, []);
  }
  const summary = items.reduce((acc, item) => {
    acc[item.strategy] = (acc[item.strategy] || 0) + 1;
    return acc;
  }, {});
  return {
    mode: String(plan.mode || ""),
    total: items.length,
    items,
    summary,
  };
}

/**
 * @param {string} slug
 * @param {ReturnType<typeof buildManualReviewReport>} report
 * @param {{ qualityScore?: object | null }} [extras]
 * @returns {string}
 */
function renderManualReviewMarkdown(slug, report, extras = {}) {
  const lines = [];
  lines.push(`# Manual review checklist — ${slug}`);
  lines.push("");
  lines.push(`Planner mode: \`${report.mode || "unknown"}\``);
  lines.push(`Items needing review: **${report.total}**`);
  if (report.total > 0) {
    const counts = Object.entries(report.summary)
      .map(([k, v]) => `${k}=${v}`)
      .join(", ");
    lines.push(`By strategy: ${counts}`);
  }
  if (extras.qualityScore) {
    const qs = extras.qualityScore;
    lines.push(
      `Visual QA: visualScore=${qs.visualScore} trustworthy=${qs.trustworthyVisualScore !== false} threshold=${qs.threshold}`
    );
  }
  lines.push("");

  if (report.total === 0) {
    lines.push("No manual-review items in this plan. The conversion is fully editable in Elementor (per planner).");
    return `${lines.join("\n")}\n`;
  }

  lines.push("| # | Path | Strategy | Section | Confidence | Messiness | Reason |");
  lines.push("|---|------|----------|---------|------------|-----------|--------|");
  report.items.forEach((item, idx) => {
    const breadcrumb = item.path.join(" / ").replace(/\|/g, "\\|");
    lines.push(
      `| ${idx + 1} | ${breadcrumb} | \`${item.strategy}\` | ${item.sectionType} | ${item.confidence.toFixed(
        2
      )} | ${item.messinessScore.toFixed(2)} | ${(item.reason || "").replace(/\|/g, "\\|")} |`
    );
  });
  lines.push("");
  lines.push("## What to check in Elementor");
  lines.push("");
  lines.push("- [ ] `manual_review` sections render in the right position (look for `.figma-manual-review` class).");
  lines.push("- [ ] `png_fallback` blocks are not stretched or pixelated; replace with editable copy if simple.");
  lines.push("- [ ] `svg_fallback` icons load (not broken images); inspect SVG markup if needed.");
  lines.push("- [ ] `hybrid` sections show editable text on top of the background as expected.");
  lines.push("- [ ] Spacing, font, and color match the Figma reference (use figma-screenshot.png).");
  lines.push("");
  return `${lines.join("\n")}\n`;
}

module.exports = {
  buildManualReviewReport,
  renderManualReviewMarkdown,
};
