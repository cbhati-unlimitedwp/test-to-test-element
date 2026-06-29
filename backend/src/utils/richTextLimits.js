const MAX_RICH_RUNS = 400;
const MAX_RICH_TEXT_LENGTH = 2e4;

function evaluateRichRuns(runs) {
  if (!Array.isArray(runs) || runs.length === 0) {
    return {
      wouldTruncate: false,
      runCount: 0,
      totalLength: 0,
      droppedRuns: 0,
      droppedChars: 0,
    };
  }

  const runCount = runs.length;
  const totalLength = runs.reduce((sum, run) => sum + String(run?.text || "").length, 0);
  const droppedRuns = Math.max(0, runCount - MAX_RICH_RUNS);
  const allowedRuns = runs.slice(0, MAX_RICH_RUNS);
  const allowedLength = allowedRuns.reduce((sum, run) => sum + String(run?.text || "").length, 0);
  const droppedChars = Math.max(0, totalLength - Math.min(allowedLength, MAX_RICH_TEXT_LENGTH));
  const wouldTruncate = droppedRuns > 0 || totalLength > MAX_RICH_TEXT_LENGTH;

  return {
    wouldTruncate,
    runCount,
    totalLength,
    droppedRuns,
    droppedChars,
  };
}

module.exports = {
  MAX_RICH_RUNS,
  MAX_RICH_TEXT_LENGTH,
  evaluateRichRuns,
};
