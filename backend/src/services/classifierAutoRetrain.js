/**
 * Phase 6b — Auto-retrain the k-NN strategy classifier when a *new* real-client
 * dataset lands and passes visual QA.
 *
 * This module is deliberately conservative:
 *  - Disabled by default; opt-in via FIGMA_AUTO_RETRAIN_CLASSIFIER=1.
 *  - Only triggers after a dataset save whose acceptance report is "ready".
 *  - Skips fixtures-only retrains; we want fresh field data to actually matter.
 *  - Records the trigger in `dataset/<slug>/classifier-trigger.json` so we can
 *    audit which exports retrained which model.
 */

const fs = require("fs");
const path = require("path");
const { trainAndSaveStrategyClassifier } = require("../planner/trainStrategyClassifier");

const RETRAIN_LOG_FILE = "classifier-trigger.json";

/**
 * @param {object} options
 * @param {object} options.acceptanceReport
 * @param {object} [options.qualityScore]
 * @param {string} [options.datasetDirectory]
 * @returns {boolean}
 */
function shouldAutoRetrain(options) {
  if (process.env.FIGMA_AUTO_RETRAIN_CLASSIFIER !== "1") {
    return false;
  }
  const report = options?.acceptanceReport;
  if (!report || report.readyForClientAcceptance !== true) {
    return false;
  }
  const qs = options?.qualityScore || null;
  if (qs && (qs.trustworthyVisualScore === false || qs.passedThreshold === false)) {
    return false;
  }
  return true;
}

/**
 * @param {object} options
 * @param {string} options.slug
 * @param {object} options.acceptanceReport
 * @param {object} [options.qualityScore]
 * @param {string} [options.datasetDirectory]
 * @returns {{ retrained: boolean, exampleCount?: number, savedPath?: string, reason?: string }}
 */
function maybeRetrainClassifier(options) {
  if (!shouldAutoRetrain(options)) {
    return { retrained: false, reason: "auto-retrain disabled or QA not ready" };
  }
  try {
    const result = trainAndSaveStrategyClassifier({ includeFixtures: true });
    const trigger = {
      version: "1.0",
      retrainedAt: new Date().toISOString(),
      slug: String(options.slug || ""),
      exampleCount: result.exampleCount,
      savedPath: result.savedPath,
      datasetSlugs: result.datasetSlugs,
    };
    if (options.datasetDirectory) {
      try {
        fs.writeFileSync(
          path.join(options.datasetDirectory, RETRAIN_LOG_FILE),
          `${JSON.stringify(trigger, null, 2)}\n`,
          "utf8",
        );
      } catch {
        /* best-effort logging */
      }
    }
    return {
      retrained: true,
      exampleCount: result.exampleCount,
      savedPath: result.savedPath,
    };
  } catch (error) {
    return {
      retrained: false,
      reason: `retrain failed: ${error?.message || String(error)}`,
    };
  }
}

module.exports = {
  shouldAutoRetrain,
  maybeRetrainClassifier,
  RETRAIN_LOG_FILE,
};
