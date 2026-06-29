const test = require("node:test");
const assert = require("node:assert/strict");

const { scoreQuality } = require("../../src/intelligence/feedback/qualityScorer");

test("pass when visual >= 0.7 and structural OK", () => {
  const out = scoreQuality({
    qualityScore: { visualScore: 0.82, details: { structuralScore: 0.7 } },
  });
  assert.equal(out.success, "pass");
});

test("fail when visual < 0.4", () => {
  const out = scoreQuality({ qualityScore: { visualScore: 0.31 } });
  assert.equal(out.success, "fail");
});

test("unknown when visual sits in the middle", () => {
  const out = scoreQuality({
    qualityScore: { visualScore: 0.55, details: { structuralScore: 0.5 } },
  });
  assert.equal(out.success, "unknown");
});

test("human override forces fail", () => {
  const out = scoreQuality({
    qualityScore: { visualScore: 0.95 },
    humanNotes: { acceptanceStatus: "fail" },
  });
  assert.equal(out.success, "fail");
  assert.ok(out.reasons.includes("human-rejected"));
});

test("unknown when no visual score", () => {
  const out = scoreQuality({});
  assert.equal(out.success, "unknown");
});

test("pass downgraded to unknown when structural fidelity is too low", () => {
  const out = scoreQuality({
    qualityScore: { visualScore: 0.75, details: { structuralScore: 0.4 } },
  });
  assert.equal(out.success, "unknown");
});
