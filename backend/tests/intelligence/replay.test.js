const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { replayDatasetSlug } = require("../../src/intelligence/feedback/replay");

const SLUG = "figma-export-services-v1";
const DATASET_DIR = path.resolve(__dirname, "..", "..", "dataset", SLUG);

test(`replay of ${SLUG} is deterministic and structurally stable`, { skip: !fs.existsSync(DATASET_DIR) }, () => {
  const r = replayDatasetSlug(SLUG);
  assert.equal(r.ok, true, `replay failed: ${r.reason}`);
  assert.equal(r.deterministic, true, "second pass must be byte-identical");
  assert.ok(r.summary.sectionsAfter >= 1, "replay should produce at least one section");

  // Drift sanity: widget counts shouldn't explode. We allow zero drift for the
  // current saved baseline; future PRs that knowingly improve fidelity can
  // re-save the dataset to update the baseline.
  assert.ok(
    r.widgetDiff.totalAbsDelta <= 0,
    `widget drift detected: ${JSON.stringify(r.widgetDiff.perWidget)}`,
  );
});
