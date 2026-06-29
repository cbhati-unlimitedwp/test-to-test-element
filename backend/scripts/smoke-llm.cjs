#!/usr/bin/env node
/**
 * Smoke-test Ollama / LLM client (Phase D). Safe on Windows — no shell quoting.
 *
 * Usage: npm run smoke:llm
 * Requires: Ollama running, model pulled (OLLAMA_MODEL in .env).
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { completeJson, resolveProvider } = require("../src/intelligence/planner/llmClient");

const prompt = [
  "Reply with JSON only (no markdown):",
  JSON.stringify({
    strategy: "editable_elementor",
    confidence: 0.9,
    rationale: "smoke test",
  }),
].join(" ");

async function main() {
  const provider = resolveProvider();
  const model = process.env.OLLAMA_MODEL || process.env.LLM_OPENAI_MODEL || "(default)";
  console.log(`[smoke:llm] provider=${provider} model=${model}`);
  console.log(`[smoke:llm] OLLAMA_BASE_URL=${process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434"}`);

  const result = await completeJson(prompt, { promptName: "smoke" });
  if (!result.ok) {
    console.error("[smoke:llm] FAIL:", result.error);
    console.error("[smoke:llm] Is Ollama running? Try: ollama list");
    process.exit(1);
  }
  console.log("[smoke:llm] OK:", result.text.slice(0, 300));
  process.exit(0);
}

main().catch((e) => {
  console.error("[smoke:llm] FAIL:", e?.message || e);
  process.exit(1);
});
