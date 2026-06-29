const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { indexConversionRun } = require("../../src/intelligence/memory/indexer");
const { readAll, clear } = require("../../src/intelligence/memory/jsonStore");
const { SCHEMA_VERSION } = require("../../src/intelligence/memory/schema");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fe-mem-"));
}

function writeFixture(dir) {
  fs.writeFileSync(
    path.join(dir, "conversion-plan.json"),
    JSON.stringify({
      version: "1.0",
      mode: "editable",
      sections: [
        {
          sourceNodeId: "90:2",
          elementorElementId: "el-1",
          sectionType: "image_text_split",
          strategy: "editable_elementor",
          confidence: 0.91,
        },
      ],
    }),
  );
  fs.writeFileSync(
    path.join(dir, "elementor-output.json"),
    JSON.stringify({
      version: "0.4",
      content: [
        {
          id: "el-1",
          elType: "container",
          settings: { flex_direction: "row", min_height: { size: 720 } },
          elements: [
            {
              elType: "container",
              settings: { width: { size: 40 }, _inline_size: { size: 40 } },
              elements: [
                { widgetType: "heading", settings: { typography_font_size: { size: 36 }, title: "T" } },
                { widgetType: "text-editor", settings: { typography_font_size: { size: 16 }, editor: "Body" } },
              ],
            },
            {
              elType: "container",
              settings: { width: { size: 60 }, _inline_size: { size: 60 }, background_image: { url: "x" } },
            },
          ],
        },
      ],
    }),
  );
  fs.writeFileSync(
    path.join(dir, "quality-score.json"),
    JSON.stringify({ visualScore: 0.62, details: { structuralScore: 0.6, colorScore: 0.59 } }),
  );
  fs.writeFileSync(path.join(dir, "human-notes.json"), JSON.stringify({ acceptanceStatus: "pending" }));
}

test("indexConversionRun writes one record per section into the json store", () => {
  const storeDir = makeTempDir();
  const datasetDir = makeTempDir();
  writeFixture(datasetDir);

  // Direct upsert-path uses the default store dir; we override via env-less
  // injection by calling readAll/clear with our temp dir.
  clear({ storeDir });
  process.env.INTELLIGENCE_STORE_DIR = storeDir;
  try {
    const saved = { slug: "tmp-fixture", directory: datasetDir };
    const result = indexConversionRun(saved, { storeDir });
    assert.equal(result.indexed, true, `indexer reason: ${result.reason}`);
    assert.equal(result.recordIds.length, 1);

    const all = readAll({ storeDir });
    assert.equal(all.length, 1);
    assert.equal(all[0].schemaVersion, SCHEMA_VERSION);
    assert.equal(all[0].sectionType, "image_text_split");
    assert.equal(all[0].strategy, "editable_elementor");
    assert.equal(all[0].widgetPlan.widgets.includes("heading"), true);
    assert.equal(all[0].widgetPlan.widgets.includes("text-editor"), true);
    assert.equal(all[0].visualScore, 0.62);
  } finally {
    delete process.env.INTELLIGENCE_STORE_DIR;
  }
});

test("indexConversionRun returns a reason and never throws on missing inputs", () => {
  const result = indexConversionRun({ directory: "/nope/does/not/exist" });
  assert.equal(result.indexed, false);
  assert.ok(typeof result.reason === "string");
});
