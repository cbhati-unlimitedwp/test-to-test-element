const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { classifySection } = require("../../src/planner/sectionTypeClassifier");
const { convertSelectionToElementor } = require("../../src/services/figmaTransformService");

const SLUG = "figma-export-services-v1";
const DATASET_DIR = path.resolve(__dirname, "..", "..", "dataset", SLUG);

test(
  "services-v1 root section exposes pageSectionRetrievalBoost or stable classification",
  { skip: !fs.existsSync(path.join(DATASET_DIR, "figma-payload.json")) },
  () => {
    const payload = JSON.parse(fs.readFileSync(path.join(DATASET_DIR, "figma-payload.json"), "utf8"));
    delete process.env.INTELLIGENCE_DISABLE;
    process.env.INTELLIGENCE_RETRIEVAL_BOOST = "true";
    process.env.INTELLIGENCE_RETRIEVAL = "true";

    const result = convertSelectionToElementor(payload);
    const roots = (result.diagnostics.conversionPlan.sections || []).filter(
      (s) => String(s.sourceNodeId) === "90:2",
    );
    const root = roots[0] || result.diagnostics.conversionPlan.sections[0];
    assert.ok(root.pageSectionType);
    assert.ok(typeof root.pageSectionConfidence === "number");
    // Phase C metadata when tie-break runs (optional if not tied).
    if (root.pageSectionRetrievalBoost) {
      assert.equal(typeof root.pageSectionRetrievalBoost.applied, "boolean");
    }
  },
);
