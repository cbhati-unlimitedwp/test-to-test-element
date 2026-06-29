const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { attachRetrievalToPlan } = require("../../src/intelligence/retrieval/planRetrieval");
const { convertSelectionToElementor } = require("../../src/services/figmaTransformService");

const SLUG = "figma-export-services-v1";
const DATASET_DIR = path.resolve(__dirname, "..", "..", "dataset", SLUG);

test("attachRetrievalToPlan adds retrieval block without changing strategy", () => {
  const plan = {
    version: "1.0",
    mode: "hybrid",
    sections: [
      {
        sourceNodeId: "90:2",
        elementorElementId: "root-el",
        sectionType: "image_text_split",
        strategy: "editable_elementor",
        confidence: 0.9,
        children: [],
      },
    ],
  };
  const doc = {
    content: [
      {
        id: "root-el",
        elType: "container",
        settings: { flex_direction: "row", min_height: { size: 720 } },
        elements: [
          {
            elType: "container",
            settings: { width: { size: 40 }, _inline_size: { size: 40 } },
            elements: [{ widgetType: "heading", settings: { title: "Hi", typography_font_size: { size: 36 } } }],
          },
          {
            elType: "container",
            settings: { width: { size: 60 }, background_image: { url: "data:image/png;base64,x" } },
          },
        ],
      },
    ],
  };

  const beforeStrategy = plan.sections[0].strategy;
  const stats = attachRetrievalToPlan(plan, doc, { minSparse: 0 });
  assert.equal(plan.sections[0].strategy, beforeStrategy);
  assert.ok(plan.retrieval);
  assert.equal(plan.retrieval.readOnly, true);
  assert.ok(plan.sections[0].retrieval);
  assert.ok(Array.isArray(plan.sections[0].retrieval.queryTerms));
  assert.equal(stats.sectionsProcessed, 1);
});

test(
  "live convert attaches retrieval telemetry on services-v1 dataset",
  { skip: !fs.existsSync(path.join(DATASET_DIR, "figma-payload.json")) },
  () => {
    const payload = JSON.parse(fs.readFileSync(path.join(DATASET_DIR, "figma-payload.json"), "utf8"));
    const prev = process.env.INTELLIGENCE_RETRIEVAL;
    process.env.INTELLIGENCE_RETRIEVAL = "true";
    delete process.env.INTELLIGENCE_DISABLE;
    try {
      const result = convertSelectionToElementor(payload);
      const plan = result.diagnostics.conversionPlan;
      assert.ok(plan.retrieval?.enabled);
      const withMatches = (plan.sections || []).filter((s) => s.retrieval?.topMatches?.length > 0);
      assert.ok(result.diagnostics.retrieval?.attached);
      // Store may be empty on fresh CI — telemetry block must still exist.
      assert.ok(Array.isArray(plan.sections[0]?.retrieval?.topMatches));
    } finally {
      if (prev === undefined) delete process.env.INTELLIGENCE_RETRIEVAL;
      else process.env.INTELLIGENCE_RETRIEVAL = prev;
    }
  },
);
