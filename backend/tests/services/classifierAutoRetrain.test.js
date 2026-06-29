const test = require("node:test");
const assert = require("node:assert/strict");
const { shouldAutoRetrain } = require("../../src/services/classifierAutoRetrain");

test("shouldAutoRetrain returns false when env flag is off", () => {
  const originalFlag = process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER;
  delete process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER;
  try {
    assert.equal(
      shouldAutoRetrain({
        acceptanceReport: { readyForClientAcceptance: true },
        qualityScore: { passedThreshold: true, trustworthyVisualScore: true },
      }),
      false,
    );
  } finally {
    if (originalFlag !== undefined) process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER = originalFlag;
  }
});

test("shouldAutoRetrain returns false when QA is not trustworthy", () => {
  const originalFlag = process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER;
  process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER = "1";
  try {
    assert.equal(
      shouldAutoRetrain({
        acceptanceReport: { readyForClientAcceptance: true },
        qualityScore: { passedThreshold: true, trustworthyVisualScore: false },
      }),
      false,
    );
  } finally {
    if (originalFlag === undefined) delete process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER;
    else process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER = originalFlag;
  }
});

test("shouldAutoRetrain returns true when flag is on and QA passes", () => {
  const originalFlag = process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER;
  process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER = "1";
  try {
    assert.equal(
      shouldAutoRetrain({
        acceptanceReport: { readyForClientAcceptance: true },
        qualityScore: { passedThreshold: true, trustworthyVisualScore: true },
      }),
      true,
    );
  } finally {
    if (originalFlag === undefined) delete process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER;
    else process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER = originalFlag;
  }
});
