const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildManualReviewReport,
  renderManualReviewMarkdown,
} = require("../../src/reports/manualReviewReport");

test("buildManualReviewReport flattens nested manual_review/png/hybrid sections", () => {
  const plan = {
    mode: "hybrid",
    sections: [
      {
        sourceNodeId: "1:1",
        name: "Hero",
        sectionType: "hero",
        strategy: "editable_elementor",
        confidence: 0.9,
        complexity: { messinessScore: 0.1 },
        children: [
          {
            sourceNodeId: "1:2",
            name: "Decorative blob",
            sectionType: "decorative",
            strategy: "png_fallback",
            confidence: 0.6,
            complexity: { messinessScore: 0.3 },
            reason: "rotation + gradient",
          },
        ],
      },
      {
        sourceNodeId: "2:1",
        name: "Pricing",
        sectionType: "pricing",
        strategy: "manual_review",
        confidence: 0.3,
        complexity: { messinessScore: 0.7 },
        reason: "responsive frame mismatch",
        children: [],
      },
    ],
  };

  const report = buildManualReviewReport(plan);
  assert.equal(report.mode, "hybrid");
  assert.equal(report.total, 2);
  assert.deepEqual(report.summary, { png_fallback: 1, manual_review: 1 });
  assert.equal(report.items[0].path[report.items[0].path.length - 1], "Decorative blob");
  assert.equal(report.items[1].sourceNodeId, "2:1");
});

test("renderManualReviewMarkdown produces a checklist when items exist", () => {
  const plan = {
    mode: "perfect_match",
    sections: [
      {
        sourceNodeId: "9:1",
        name: "Stats",
        sectionType: "stats",
        strategy: "hybrid",
        confidence: 0.4,
        complexity: { messinessScore: 0.5 },
        reason: "overlap + gradient",
      },
    ],
  };
  const md = renderManualReviewMarkdown("client-acme", buildManualReviewReport(plan));
  assert.match(md, /Manual review checklist — client-acme/);
  assert.match(md, /Planner mode: `perfect_match`/);
  assert.match(md, /\| 1 \|/);
  assert.match(md, /What to check in Elementor/);
});

test("renderManualReviewMarkdown notes a clean plan", () => {
  const plan = {
    mode: "editable",
    sections: [
      {
        sourceNodeId: "1:1",
        name: "Header",
        sectionType: "header",
        strategy: "editable_elementor",
        confidence: 0.95,
        complexity: { messinessScore: 0.05 },
      },
    ],
  };
  const md = renderManualReviewMarkdown("clean-slug", buildManualReviewReport(plan));
  assert.match(md, /No manual-review items/);
});
