/**
 * LLM client — local-first (Ollama), optional OpenAI-compatible HTTP.
 *
 * No SDK required. Default provider is Ollama on localhost (free).
 * Cloud APIs are opt-in via env only; the converter runs without them.
 */

const fs = require("fs");
const path = require("path");
const { appendUsage } = require("./llmBudget");

const REJECT_LOG = path.resolve(__dirname, "..", "..", "..", "logs", "llm-rejected.jsonl");

function envInt(key, fallback) {
  const raw = process.env[key];
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function resolveProvider() {
  const explicit = String(process.env.LLM_PROVIDER || "").toLowerCase();
  if (explicit === "ollama" || explicit === "openai_compat") {
    return explicit;
  }
  if (process.env.LLM_OPENAI_BASE_URL || process.env.LLM_OPENAI_API_KEY) {
    return "openai_compat";
  }
  return "ollama";
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logRejected(entry) {
  try {
    fs.mkdirSync(path.dirname(REJECT_LOG), { recursive: true });
    fs.appendFileSync(REJECT_LOG, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, "utf8");
  } catch {
    /* ignore */
  }
}

/**
 * @param {string} prompt
 * @param {object} [opts]
 * @returns {Promise<{ ok: true, text: string, provider: string } | { ok: false, error: string }>}
 */
async function completeJson(prompt, opts = {}) {
  const provider = opts.provider || resolveProvider();
  const timeoutMs = envInt("LLM_TIMEOUT_MS", 60000);
  const maxRetries = envInt("LLM_MAX_RETRIES", 3);

  let lastError = "unknown";
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    try {
      const result =
        provider === "openai_compat"
          ? await completeOpenAiCompat(prompt, timeoutMs)
          : await completeOllama(prompt, timeoutMs);

      if (result.ok) {
        appendUsage({
          provider,
          promptName: opts.promptName || "unknown",
          estimatedUsd: provider === "openai_compat" ? Number(process.env.LLM_ESTIMATED_USD_PER_CALL || 0.01) : 0,
        });
        return result;
      }
      lastError = result.error;
    } catch (e) {
      lastError = e?.message || String(e);
    }
    await sleep(200 + attempt * 400);
  }

  logRejected({ provider, promptName: opts.promptName, error: lastError });
  return { ok: false, error: lastError };
}

/**
 * @param {string} prompt
 * @param {number} timeoutMs
 */
async function completeOllama(prompt, timeoutMs) {
  const base = String(process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = String(process.env.OLLAMA_MODEL || "llama3.2");
  const url = `${base}/api/chat`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        messages: [
          {
            role: "system",
            content:
              "You are a Figma-to-Elementor conversion planner. Reply with a single JSON object only. No markdown.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, error: `ollama HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    const data = await res.json();
    const text = String(data?.message?.content || "").trim();
    if (!text) {
      return { ok: false, error: "ollama empty response" };
    }
    return { ok: true, text, provider: "ollama" };
  } catch (e) {
    if (e?.name === "AbortError") {
      return { ok: false, error: "ollama timeout" };
    }
    return { ok: false, error: e?.message || "ollama request failed" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {string} prompt
 * @param {number} timeoutMs
 */
async function completeOpenAiCompat(prompt, timeoutMs) {
  const base = String(process.env.LLM_OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const apiKey = String(process.env.LLM_OPENAI_API_KEY || "");
  const model = String(process.env.LLM_OPENAI_MODEL || "gpt-4o-mini");
  if (!apiKey) {
    return { ok: false, error: "LLM_OPENAI_API_KEY not set" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a Figma-to-Elementor conversion planner. Reply with JSON only.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, error: `openai_compat HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    const data = await res.json();
    const text = String(data?.choices?.[0]?.message?.content || "").trim();
    if (!text) {
      return { ok: false, error: "openai_compat empty response" };
    }
    return { ok: true, text, provider: "openai_compat" };
  } catch (e) {
    if (e?.name === "AbortError") {
      return { ok: false, error: "openai_compat timeout" };
    }
    return { ok: false, error: e?.message || "openai_compat request failed" };
  } finally {
    clearTimeout(timer);
  }
}

function isLlmConfigured() {
  const provider = resolveProvider();
  if (provider === "ollama") {
    return true;
  }
  return Boolean(process.env.LLM_OPENAI_API_KEY);
}

module.exports = {
  completeJson,
  resolveProvider,
  isLlmConfigured,
  logRejected,
};
