const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const {
  countSelectionStats,
  finalizeRunRecord,
  LOGS_DIR,
} = require("../../src/services/conversionTelemetry");

test("countSelectionStats counts nested nodes", () => {
  const stats = countSelectionStats([
    { id: "1", children: [{ id: "2", children: [{ id: "3", children: [] }] }] },
  ]);
  assert.equal(stats.nodeCount, 3);
  assert.equal(stats.maxDepth, 3);
});

test("finalizeRunRecord writes telemetry and run files", () => {
  const runId = `test-${Date.now()}`;
  const startedAt = Date.now();
  const result = finalizeRunRecord({
    runId,
    startedAt,
    req: {
      headers: { "content-length": "1200" },
      body: {
        selection: [{ id: "1:1", children: [] }],
        exportProfile: "full",
      },
    },
    success: true,
    result: {
      diagnostics: {
        conversionPlan: {
          mode: "hybrid",
          sections: [{ strategy: "hybrid", children: [] }],
        },
      },
    },
    timings: { convertMs: 10, totalMs: 20 },
  });

  assert.equal(result.runSummary.runId, runId);
  const runFile = path.join(LOGS_DIR, "runs", `${runId}.json`);
  assert.ok(fs.existsSync(runFile));
  fs.unlinkSync(runFile);
});
