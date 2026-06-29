# Intelligence module

> Phase A scaffolding (deterministic-only, no network, no models).

This folder hosts the **smart, learning, and retrieval-augmented** parts of the
Figma → Elementor engine. Everything here is **optional, isolated, and
removable** — if `backend/src/intelligence/` is deleted, the deterministic
converter still runs unchanged.

See [`docs/SMART_CONVERSION_ARCHITECTURE.md`](../../../docs/SMART_CONVERSION_ARCHITECTURE.md)
for the long-form architecture.

## Hard rules

1. **No paid third-party APIs.** Anything in this folder must run with no
   network access. The only paid product we depend on across the project is
   Elementor Pro (the WordPress plugin itself).
2. **No imports from `src/` into `src/intelligence/` happen the wrong way.**
   `src/intelligence/*` may depend on `src/*`, but `src/*` must never import
   from `src/intelligence/*`. The core engine stays buildable without this
   folder.
3. **Try/catch at every entry point.** Intelligence failures must never break
   a conversion, a save, or a publish. Always degrade silently to the
   deterministic path.

## What ships in Phase A

- `index.js` — facade with safe no-op defaults.
- `memory/schema.js` — `MemoryRecord` v1.0 shape + validator.
- `memory/jsonStore.js` — local JSONL store under
  `backend/intelligence-store/memory.jsonl`. No network. Append-only.
- `memory/indexer.js` — extracts a `MemoryRecord` from a saved dataset run.
- `feedback/qualityScorer.js` — deterministic `pass / fail / unknown` label.
- `feedback/replay.js` — re-runs a dataset payload through the **current**
  engine; compares planner + Elementor output against the saved one.
- `goldset/` — pointer files (just `{ "datasetSlug": "..." }`) marking which
  datasets are the regression gate.

## Phase B (shipped)

- `retrieval/sparseScore.js` — Jaccard over fingerprint terms (no embeddings).
- `retrieval/retriever.js` — `retrieveSimilar(fingerprint)` against `intelligence-store/memory.jsonl`.
- `retrieval/planRetrieval.js` — `attachRetrievalToPlan(plan, elementorDocument)` (read-only telemetry).
- Wired in `figmaTransformService` after Elementor render; does **not** change strategies.

Env flags:

- `INTELLIGENCE_DISABLE=true` — turns off memory + retrieval.
- `INTELLIGENCE_RETRIEVAL=false` — skip retrieval attach only.
- `INTELLIGENCE_RETRIEVAL_K=5` — top matches per section.
- `INTELLIGENCE_RETRIEVAL_MIN_SCORE=0.12` — minimum Jaccard score.

Populate memory from saved datasets:

```
npm run intelligence:index
```

## Phase C (shipped)

- `planner/retrievalBoost.js` — when top-2 classifier scores are within **10%**, break ties using
  `success: pass` records from the memory store.
- `retrieval/irFingerprint.js` — plan-time fingerprint (Figma + IR, no Elementor yet).
- Wired in `sectionTypeClassifier.js` + `decisionPlanner.js` as `pageSectionRetrievalBoost` on each section.

Env:

- `INTELLIGENCE_RETRIEVAL_BOOST=false` — disable tie-break only (retrieval telemetry still runs unless `INTELLIGENCE_RETRIEVAL=false`).

## Phase D (shipped, opt-in)

- `planner/llmClient.js` — **Ollama by default** (`http://127.0.0.1:11434`), optional OpenAI-compatible HTTP.
- `planner/llmPlanner.js` — strategy consultant with strict JSON validation.
- `planner/planLlmEnrichment.js` — async post-pass on the conversion plan.
- `convertSelectionToElementorAsync` + convert controller uses it when `INTELLIGENCE_LLM=true`.

Enable (local, free):

```env
INTELLIGENCE_LLM=true
LLM_PROVIDER=ollama
OLLAMA_MODEL=llama3.2
```

Override gates (only when **all** pass):

- IR/plan confidence &lt; `0.6`
- LLM confidence ≥ `0.85`
- Retrieval support for chosen strategy ≥ `0.7` (from Phase B memory)

Caps: `LLM_MAX_CALLS_PER_EXPORT=8`, `LLM_MAX_CALLS_PER_DAY=200`, `LLM_TIMEOUT_MS=60000`.

Logs: `backend/logs/llm-usage.jsonl`, `backend/logs/llm-rejected.jsonl`.

## What is *not* here yet

- Dense embeddings (Phase E, optional, must support a local model).

## Run

```
npm run eval:smoke     # replay every goldset slug; non-zero exit on regression
```
