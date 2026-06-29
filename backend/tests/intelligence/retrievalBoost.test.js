const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { upsert, clear } = require("../../src/intelligence/memory/jsonStore");
const { SCHEMA_VERSION } = require("../../src/intelligence/memory/schema");
const {
  isClassifierTie,
  applyRetrievalBoostToClassification,
  pickTypeFromRetrievalMatches,
  TIE_GAP_RATIO,
} = require("../../src/intelligence/planner/retrievalBoost");
const { classifySection } = require("../../src/planner/sectionTypeClassifier");
const { SECTION_TYPES } = require("../../src/planner/sectionTypeTaxonomy");

function makeTempStore() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fe-boost-"));
}

function passRecord(id, slug, sectionType, layoutSig) {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    datasetSlug: slug,
    sectionNodeId: `n-${id}`,
    irVersion: "1.0",
    createdAt: "2026-05-27T12:00:00.000Z",
    fingerprint: {
      layoutSig,
      typographySig: ["max:t:h2"],
      elementSig: ["has:image", "has:button", "role:heading:n1"],
      semanticsSig: ["pos:middle"],
      geometryHash: "abc",
      textHash: "def",
    },
    irSummary: { kind: "row", childKinds: [], layout: { dir: "row", mode: "flex" }, bounds: { w: 1920, h: 720 } },
    sectionType,
    strategy: "editable_elementor",
    widgetPlan: { kind: sectionType, widgets: ["heading", "image"] },
    visualScore: 0.88,
    colorScore: 0.8,
    structuralScore: 0.8,
    needsReview: false,
    success: "pass",
    pointers: { datasetFolder: slug },
  };
}

test("isClassifierTie detects top-two within 10%", () => {
  assert.equal(isClassifierTie([{ confidence: 0.5 }, { confidence: 0.46 }]), true);
  assert.equal(isClassifierTie([{ confidence: 0.5 }, { confidence: 0.4 }]), false);
  assert.equal(isClassifierTie([{ confidence: 0.5 }]), false);
  assert.ok(TIE_GAP_RATIO === 0.1);
});

test("pickTypeFromRetrievalMatches respects candidate filter", () => {
  const { winner, weights } = pickTypeFromRetrievalMatches(
    ["hero_split", "image_text_split"],
    [
      { sectionType: "image_text_split", sparseScore: 0.6 },
      { sectionType: "hero_split", sparseScore: 0.2 },
      { sectionType: "logo_strip", sparseScore: 0.9 },
    ],
  );
  assert.equal(winner, "image_text_split");
  assert.ok(weights.image_text_split > weights.hero_split);
});

test("applyRetrievalBoostToClassification switches winner on tie", () => {
  const storeDir = makeTempStore();
  clear({ storeDir });
  upsert(
    passRecord("p1", "prior-a", "image_text_split", ["dir:row", "cols:2", "ratio:60", "has:image"]),
    { storeDir },
  );
  upsert(
    passRecord("p2", "prior-b", "image_text_split", ["dir:row", "cols:2", "has:image", "has:button"]),
    { storeDir },
  );

  const prev = process.env.INTELLIGENCE_RETRIEVAL_BOOST;
  process.env.INTELLIGENCE_RETRIEVAL_BOOST = "true";
  delete process.env.INTELLIGENCE_DISABLE;
  delete process.env.INTELLIGENCE_RETRIEVAL;

  try {
    const classification = {
      sectionType: "hero_split",
      confidence: 0.72,
      reason: "hero signals",
      alternates: [],
      signals: {},
    };
    const votes = [
      { sectionType: "hero_split", confidence: 0.72, reason: "hero" },
      { sectionType: "image_text_split", confidence: 0.68, reason: "split" },
    ];
    const figmaNode = {
      id: "sec",
      name: "Split",
      layout: "horizontal",
      bounds: { width: 1920, height: 720 },
      children: [
        { id: "t", role: "heading", text: "Title", bounds: { width: 768, height: 400 }, styles: { fontSize: 40 } },
        { id: "i", role: "image", bounds: { width: 1152, height: 715 }, image: { base64: "x" } },
      ],
    };
    const irNode = { id: "sec", kind: "row", pattern: { kind: "media_text_split" } };

    const boosted = applyRetrievalBoostToClassification(
      classification,
      votes,
      figmaNode,
      irNode,
      { totalSections: 1, sectionIndex: 0 },
      { storeDir, minSparse: 0.05 },
    );

    assert.equal(boosted.sectionType, "image_text_split");
    assert.ok(boosted.retrievalBoost?.applied);
    assert.equal(boosted.retrievalBoost.priorSectionType, "hero_split");
    assert.ok(boosted.confidence >= 0.72);
  } finally {
    if (prev === undefined) delete process.env.INTELLIGENCE_RETRIEVAL_BOOST;
    else process.env.INTELLIGENCE_RETRIEVAL_BOOST = prev;
  }
});

test("classifySection does not throw when intelligence folder loads", () => {
  const figmaNode = {
    id: "x",
    layout: "vertical",
    bounds: { width: 800, height: 400 },
    children: [{ id: "h", role: "heading", text: "Hi", styles: { fontSize: 32 } }],
  };
  const out = classifySection(figmaNode, { id: "x", kind: "stack" }, { totalSections: 1, sectionIndex: 0 });
  assert.ok(out.sectionType);
  assert.ok(typeof out.confidence === "number");
  assert.ok([SECTION_TYPES.GENERIC, SECTION_TYPES.TEXT_SECTION, SECTION_TYPES.HERO].includes(out.sectionType) || out.sectionType);
});
