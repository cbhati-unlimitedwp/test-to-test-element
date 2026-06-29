/**
 * Phase 8 — per-request telemetry and run summaries.
 */

const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const { summarizePlanSections } = require("../planner/conversionPlanSchema");

const LOGS_DIR = path.resolve(__dirname, "../../logs");
const TELEMETRY_FILE = path.join(LOGS_DIR, "convert-telemetry.jsonl");
const RUNS_INDEX_FILE = path.join(LOGS_DIR, "runs.json");

/**
 * @returns {string}
 */
function createRunId() {
  return randomUUID();
}

/**
 * @param {object[]} selection
 * @returns {{ nodeCount: number, maxDepth: number }}
 */
function countSelectionStats(selection) {
  let nodeCount = 0;
  let maxDepth = 0;

  function walk(node, depth) {
    if (!node || typeof node !== "object") return;
    nodeCount += 1;
    maxDepth = Math.max(maxDepth, depth);
    for (const child of node.children || []) {
      walk(child, depth + 1);
    }
  }

  for (const root of Array.isArray(selection) ? selection : []) {
    walk(root, 1);
  }
  return { nodeCount, maxDepth };
}

/**
 * @param {object} assets
 * @returns {number}
 */
function countPayloadAssets(assets) {
  if (!assets || typeof assets !== "object") {
    return 0;
  }
  return Object.keys(assets).length;
}

/**
 * @param {object | null} plan
 * @returns {object}
 */
function summarizeStrategies(plan) {
  const summary = plan ? summarizePlanSections(plan.sections || []) : null;
  if (!summary) {
    return {
      editable: 0,
      hybrid: 0,
      png_fallback: 0,
      svg_fallback: 0,
      manual_review: 0,
    };
  }
  return {
    editable: summary.editableCount || 0,
    hybrid: summary.hybridCount || 0,
    png_fallback: summary.pngFallbackCount || 0,
    svg_fallback: summary.svgFallbackCount || 0,
    manual_review: summary.manualReviewCount || 0,
  };
}

/**
 * @param {object} input
 */
function appendTelemetryLine(input) {
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    fs.appendFileSync(TELEMETRY_FILE, `${JSON.stringify(input)}\n`, "utf8");
  } catch {
    /* best-effort */
  }
}

/**
 * @param {object} runSummary
 */
function appendRunSummary(runSummary) {
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    const runsDir = path.join(LOGS_DIR, "runs");
    fs.mkdirSync(runsDir, { recursive: true });

    fs.writeFileSync(
      path.join(runsDir, `${runSummary.runId}.json`),
      `${JSON.stringify(runSummary, null, 2)}\n`,
      "utf8",
    );

    let index = { version: "1.0", runs: [] };
    if (fs.existsSync(RUNS_INDEX_FILE)) {
      try {
        index = JSON.parse(fs.readFileSync(RUNS_INDEX_FILE, "utf8"));
      } catch {
        index = { version: "1.0", runs: [] };
      }
    }
    if (!Array.isArray(index.runs)) {
      index.runs = [];
    }
    index.runs.unshift({
      runId: runSummary.runId,
      at: runSummary.at,
      success: runSummary.success,
      visualScore: runSummary.visualScore,
      pageId: runSummary.wordpress?.pageId,
      datasetSlug: runSummary.datasetSlug,
      durationMs: runSummary.timings?.totalMs,
    });
    index.runs = index.runs.slice(0, 500);
    fs.writeFileSync(RUNS_INDEX_FILE, `${JSON.stringify(index, null, 2)}\n`, "utf8");
  } catch {
    /* best-effort */
  }
}

/**
 * @param {object} params
 * @returns {object}
 */
function finalizeRunRecord(params) {
  const {
    runId,
    startedAt,
    req,
    success,
    error,
    result,
    wordpress,
    dataset,
    qualityScore,
    sectionVisualQa,
    uploadedMediaIds,
    wpRollback,
  } = params;

  const endedAt = Date.now();
  const selection = Array.isArray(req?.body?.selection) ? req.body.selection : [];
  const selectionStats = countSelectionStats(selection);
  const plan = result?.diagnostics?.conversionPlan || null;
  const strategies = summarizeStrategies(plan);

  const payloadBytes = Number(req?.headers?.["content-length"]) || 0;
  const fallbackCount =
    strategies.png_fallback + strategies.svg_fallback + (strategies.manual_review || 0);

  const telemetry = {
    version: "1.0",
    runId,
    at: new Date(startedAt).toISOString(),
    durationMs: endedAt - startedAt,
    success: Boolean(success),
    error: error ? String(error).slice(0, 500) : null,
    payloadBytes,
    selectionNodeCount: selectionStats.nodeCount,
    selectionMaxDepth: selectionStats.maxDepth,
    assetCount: countPayloadAssets(req?.body?.assets),
    exportProfile: req?.body?.exportProfile || null,
    plannerMode: req?.body?.plannerMode || plan?.mode || null,
    strategies,
    fallbackCount,
    elementorProEnabled: Boolean(plan?.elementorProEnabled),
    timings: params.timings || {},
    wordpress: wordpress
      ? {
          mode: wordpress.mode || "create",
          pageId: wordpress.pageId || wordpress.page?.pageId,
          partialFailure: Boolean(wpRollback?.attempted),
          rolledBackMediaCount: wpRollback?.deletedCount || 0,
        }
      : null,
    qualityScore: qualityScore
      ? {
          visualScore: qualityScore.visualScore,
          passedThreshold: qualityScore.passedThreshold,
        }
      : null,
    sectionVisualQa: sectionVisualQa
      ? {
          pageVisualScore: sectionVisualQa.pageVisualScore,
          failedSectionCount: sectionVisualQa.failedSectionCount,
        }
      : null,
    manualReviewCount: strategies.manual_review,
    datasetSlug: dataset?.slug || req?.body?.datasetSlug || null,
    uploadedMediaCount: Array.isArray(uploadedMediaIds) ? uploadedMediaIds.length : 0,
  };

  appendTelemetryLine(telemetry);

  const runSummary = {
    runId,
    at: telemetry.at,
    success: telemetry.success,
    error: telemetry.error,
    timings: telemetry.timings,
    visualScore: qualityScore?.visualScore ?? sectionVisualQa?.pageVisualScore ?? null,
    manualReviewCount: telemetry.manualReviewCount,
    fallbackCount: telemetry.fallbackCount,
    datasetSlug: telemetry.datasetSlug,
    wordpress: telemetry.wordpress,
    strategies,
    selectionNodeCount: telemetry.selectionNodeCount,
    payloadBytes: telemetry.payloadBytes,
  };

  appendRunSummary(runSummary);

  return { telemetry, runSummary };
}

module.exports = {
  LOGS_DIR,
  TELEMETRY_FILE,
  RUNS_INDEX_FILE,
  createRunId,
  countSelectionStats,
  finalizeRunRecord,
};
