/**
 * Local call budget for LLM planner (Phase D).
 *
 * Ollama/local providers have zero dollar cost; we still cap calls per export
 * and per calendar day so a runaway loop cannot hammer the machine.
 */

const fs = require("fs");
const path = require("path");

const LOG_DIR = path.resolve(__dirname, "..", "..", "..", "logs");
const USAGE_LOG = path.join(LOG_DIR, "llm-usage.jsonl");

function envInt(key, fallback) {
  const raw = process.env[key];
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function readTodayUsage() {
  if (!fs.existsSync(USAGE_LOG)) {
    return { calls: 0, estimatedUsd: 0 };
  }
  const day = todayKey();
  let calls = 0;
  let estimatedUsd = 0;
  const lines = fs.readFileSync(USAGE_LOG, "utf8").split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (row.day !== day) continue;
      calls += 1;
      estimatedUsd += Number(row.estimatedUsd || 0);
    } catch {
      /* skip */
    }
  }
  return { calls, estimatedUsd };
}

/**
 * @param {object} entry
 */
function appendUsage(entry) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  fs.appendFileSync(
    USAGE_LOG,
    `${JSON.stringify({ day: todayKey(), at: new Date().toISOString(), ...entry })}\n`,
    "utf8",
  );
}

/**
 * @param {{ exportCallCount?: number }} state
 * @returns {{ allowed: boolean, reason?: string }}
 */
function checkBudget(state = {}) {
  const maxPerExport = envInt("LLM_MAX_CALLS_PER_EXPORT", 8);
  const maxPerDay = envInt("LLM_MAX_CALLS_PER_DAY", 200);
  const dailyBudgetUsd = Number(process.env.LLM_DAILY_BUDGET_USD || 0);

  const exportCalls = Number(state.exportCallCount || 0);
  if (exportCalls >= maxPerExport) {
    return { allowed: false, reason: "export-call-cap" };
  }

  const today = readTodayUsage();
  if (today.calls >= maxPerDay) {
    return { allowed: false, reason: "daily-call-cap" };
  }

  if (dailyBudgetUsd > 0 && today.estimatedUsd >= dailyBudgetUsd) {
    return { allowed: false, reason: "daily-usd-cap" };
  }

  return { allowed: true };
}

module.exports = {
  LOG_DIR,
  USAGE_LOG,
  checkBudget,
  appendUsage,
  readTodayUsage,
};
