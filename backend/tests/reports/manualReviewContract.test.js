const test = require("node:test");
const assert = require("node:assert/strict");
const { buildManualReviewContract } = require("../../src/reports/manualReviewContract");

test("buildManualReviewContract groups sections by support level", () => {
  const contract = buildManualReviewContract({
    mode: "hybrid",
    supportSummary: { supported: 1, hybrid: 1, manual_review: 1, unsupported: 0, total: 3 },
    sections: [
      {
        sourceNodeId: "1",
        name: "Hero",
        pageSectionType: "hero_split",
        strategy: "editable_elementor",
        support: "supported",
        confidence: 0.9,
        children: [],
      },
      {
        sourceNodeId: "2",
        name: "FAQ",
        pageSectionType: "faq",
        strategy: "hybrid",
        support: "hybrid",
        confidence: 0.7,
        children: [],
      },
      {
        sourceNodeId: "3",
        name: "Messy",
        pageSectionType: "generic",
        strategy: "manual_review",
        support: "manual_review",
        confidence: 0.4,
        children: [],
      },
    ],
  });

  assert.equal(contract.version, "1.0");
  assert.equal(contract.counts.total, 3);
  assert.equal(contract.supportedSections.length, 1);
  assert.equal(contract.hybridSections.length, 1);
  assert.equal(contract.manualAdjustmentSections.length, 1);
  assert.ok(contract.requiresAttention >= 1);
});
