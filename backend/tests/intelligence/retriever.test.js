const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { upsert, clear, readLatest } = require("../../src/intelligence/memory/jsonStore");
const { retrieveSimilar } = require("../../src/intelligence/retrieval/retriever");
const { SCHEMA_VERSION } = require("../../src/intelligence/memory/schema");

function makeTempStore() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fe-retrieval-"));
}

function sampleRecord(id, slug, sectionType, layoutSig, visualScore, success) {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    datasetSlug: slug,
    sectionNodeId: `node-${id}`,
    irVersion: "1.0",
    createdAt: "2026-05-27T12:00:00.000Z",
    fingerprint: {
      layoutSig,
      typographySig: ["heading:t:h2"],
      elementSig: ["widget:heading", "widget:image"],
      semanticsSig: ["conf:high"],
      geometryHash: "abc",
      textHash: "def",
    },
    irSummary: { kind: "row", childKinds: [], layout: { dir: "row", mode: "flex" }, bounds: { w: 1920, h: 720 } },
    sectionType,
    strategy: "editable_elementor",
    widgetPlan: { kind: sectionType, widgets: ["heading", "image"] },
    visualScore,
    colorScore: 0.6,
    structuralScore: 0.6,
    needsReview: false,
    success,
    pointers: { datasetFolder: slug },
  };
}

test("retrieveSimilar ranks closer fingerprint higher", () => {
  const storeDir = makeTempStore();
  clear({ storeDir });
  upsert(
    sampleRecord("r1", "client-a", "image_text_split", ["dir:row", "cols:2", "ratio:60"], 0.85, "pass"),
    { storeDir },
  );
  upsert(
    sampleRecord("r2", "client-b", "logo_strip", ["dir:row", "cols:5"], 0.4, "fail"),
    { storeDir },
  );
  upsert(
    sampleRecord("r3", "client-c", "image_text_split", ["dir:row", "cols:2"], 0.72, "pass"),
    { storeDir },
  );

  const query = {
    layoutSig: ["dir:row", "cols:2", "ratio:60", "type:image_text_split"],
    typographySig: ["heading:t:h2"],
    elementSig: ["widget:heading", "widget:image"],
    semanticsSig: [],
    geometryHash: "x",
    textHash: "y",
  };

  const result = retrieveSimilar(query, { storeDir, k: 3, minSparse: 0.05 });
  assert.equal(readLatest({ storeDir }).length, 3);
  assert.ok(result.matches.length >= 2);
  assert.equal(result.matches[0].datasetSlug, "client-a");
  assert.ok(result.matches[0].sparseScore >= result.matches[1].sparseScore);
  assert.ok(result.usedDense === false);
});

test("retrieveSimilar requireSuccess filters failures", () => {
  const storeDir = makeTempStore();
  clear({ storeDir });
  const sig = ["dir:row", "widget:image"];
  upsert(sampleRecord("f1", "fail-slug", "hero_split", sig, 0.2, "fail"), { storeDir });
  upsert(sampleRecord("p1", "pass-slug", "hero_split", sig, 0.9, "pass"), { storeDir });

  const query = {
    layoutSig: sig,
    typographySig: [],
    elementSig: ["widget:image"],
    semanticsSig: [],
    geometryHash: "a",
    textHash: "b",
  };

  const all = retrieveSimilar(query, { storeDir, minSparse: 0.05 });
  const passed = retrieveSimilar(query, { storeDir, minSparse: 0.05, requireSuccess: true });
  assert.ok(all.matches.some((m) => m.success === "fail"));
  assert.ok(passed.matches.every((m) => m.success === "pass"));
});
