const test = require("node:test");
const assert = require("node:assert/strict");

const { jaccardSimilarity, scoreSparseMatch, fingerprintTerms } = require("../../src/intelligence/retrieval/sparseScore");

test("jaccardSimilarity is 1 for identical sets", () => {
  assert.equal(jaccardSimilarity(["a", "b", "c"], ["a", "b", "c"]), 1);
});

test("jaccardSimilarity is 0 for disjoint sets", () => {
  assert.equal(jaccardSimilarity(["a"], ["b"]), 0);
});

test("jaccardSimilarity handles partial overlap", () => {
  const score = jaccardSimilarity(["a", "b"], ["b", "c"]);
  assert.ok(Math.abs(score - 1 / 3) < 0.001);
});

test("fingerprintTerms unions signature arrays", () => {
  const terms = fingerprintTerms({
    layoutSig: ["dir:row"],
    typographySig: ["heading:t:h2"],
    elementSig: ["widget:image"],
    semanticsSig: ["conf:high"],
  });
  assert.equal(terms.length, 4);
  assert.ok(terms.includes("dir:row"));
});

test("scoreSparseMatch returns matched term list", () => {
  const { sparseScore, matchedTerms } = scoreSparseMatch(
    ["dir:row", "widget:image"],
    ["dir:row", "widget:heading"],
  );
  assert.ok(sparseScore > 0 && sparseScore < 1);
  assert.deepEqual(matchedTerms, ["dir:row"]);
});
