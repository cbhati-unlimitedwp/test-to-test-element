const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzePage, PAGE_TYPES } = require("../../src/planner/pageAnalyzer");
const { SECTION_TYPES } = require("../../src/planner/sectionTypeTaxonomy");

test("analyzePage detects single_section for one root", () => {
  const result = analyzePage({
    sections: [{ pageSectionType: SECTION_TYPES.HERO_SPLIT, name: "Hero" }],
    selection: [{ bounds: { width: 1440 }, visible: true }],
  });
  assert.equal(result.pageType, PAGE_TYPES.SINGLE_SECTION);
  assert.equal(result.pageContext.sectionCount, 1);
});

test("analyzePage detects landing_page when pricing + faq present", () => {
  const result = analyzePage({
    sections: [
      { pageSectionType: SECTION_TYPES.HEADER },
      { pageSectionType: SECTION_TYPES.HERO_SPLIT },
      { pageSectionType: SECTION_TYPES.PRICING },
      { pageSectionType: SECTION_TYPES.FAQ },
      { pageSectionType: SECTION_TYPES.FOOTER },
    ],
    selection: [],
  });
  assert.equal(result.pageType, PAGE_TYPES.LANDING_PAGE);
  assert.equal(result.pageContext.hasHeader, true);
  assert.equal(result.pageContext.hasFooter, true);
  assert.equal(result.pageContext.pricingCount, 1);
  assert.equal(result.pageContext.faqCount, 1);
});

test("analyzePage reads pageWidth from selection roots", () => {
  const result = analyzePage({
    sections: [{ pageSectionType: SECTION_TYPES.GENERIC }],
    selection: [{ bounds: { width: 1280 }, styles: { width: 1280 }, visible: true }],
  });
  assert.equal(result.pageContext.pageWidth, 1280);
});
