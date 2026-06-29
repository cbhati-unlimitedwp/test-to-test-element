const test = require("node:test");
const assert = require("node:assert/strict");

const {
  SCHEMA_VERSION,
  makeRecordId,
  validateMemoryRecord,
} = require("../../src/intelligence/memory/schema");

function baseRecord() {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: makeRecordId("services-v1", "90:2", "1.0"),
    datasetSlug: "services-v1",
    sectionNodeId: "90:2",
    irVersion: "1.0",
    createdAt: "2026-05-27T10:00:00.000Z",
    fingerprint: {
      layoutSig: ["dir:row", "cols:2"],
      typographySig: ["heading:t:h2", "body:t:body"],
      elementSig: ["widget:heading", "widget:image"],
      semanticsSig: ["conf:high"],
      geometryHash: "abc123",
      textHash: "def456",
    },
    irSummary: {
      kind: "row",
      childKinds: ["region", "image"],
      layout: { dir: "row", mode: "flex" },
      bounds: { w: 1920, h: 720 },
    },
    sectionType: "image_text_split",
    strategy: "editable_elementor",
    widgetPlan: { kind: "image_text_split", widgets: ["heading", "image"] },
    visualScore: 0.6,
    colorScore: 0.55,
    structuralScore: 0.62,
    needsReview: false,
    success: "unknown",
    pointers: { datasetFolder: "services-v1" },
  };
}

test("makeRecordId is deterministic and short", () => {
  const a = makeRecordId("slug", "90:2", "1.0");
  const b = makeRecordId("slug", "90:2", "1.0");
  assert.equal(a, b);
  assert.equal(a.length, 24);
  assert.notEqual(a, makeRecordId("slug", "90:3", "1.0"));
  assert.notEqual(a, makeRecordId("slug", "90:2", "1.1"));
});

test("validateMemoryRecord accepts a fully populated record", () => {
  const errors = validateMemoryRecord(baseRecord());
  assert.deepEqual(errors, []);
});

test("validateMemoryRecord rejects bad strategy", () => {
  const r = baseRecord();
  r.strategy = "not-a-strategy";
  const errors = validateMemoryRecord(r);
  assert.ok(errors.some((e) => e.includes("strategy must be one of")));
});

test("validateMemoryRecord rejects missing fingerprint fields", () => {
  const r = baseRecord();
  delete r.fingerprint.layoutSig;
  const errors = validateMemoryRecord(r);
  assert.ok(errors.some((e) => e.includes("fingerprint.layoutSig")));
});

test("validateMemoryRecord rejects bad numeric scores", () => {
  const r = baseRecord();
  r.visualScore = "high";
  const errors = validateMemoryRecord(r);
  assert.ok(errors.some((e) => e.includes("visualScore")));
});
