# LLM planner (Phase D)

Optional consultant for **rendering strategy** when deterministic rules are uncertain.

## Cost model

- **Default: Ollama on localhost** — no API key, no per-token billing.
- **Optional:** OpenAI-compatible endpoint if you set `LLM_OPENAI_API_KEY` and `LLM_PROVIDER=openai_compat`.

The converter runs fully without the LLM. Set `INTELLIGENCE_LLM=true` only when you want consultative overrides.

## Enable locally (Ollama)

1. Install [Ollama](https://ollama.com/) and pull a model:

   ```bash
   ollama pull llama3.2
   ```

2. In `backend/.env`:

   ```env
   INTELLIGENCE_LLM=true
   LLM_PROVIDER=ollama
   OLLAMA_BASE_URL=http://127.0.0.1:11434
   OLLAMA_MODEL=llama3.2
   ```

3. Export from Figma as usual. The convert API uses `convertSelectionToElementorAsync`, which may re-render Elementor if the LLM overrides a section strategy.

## What the LLM is allowed to do

- Choose one of: `editable_elementor`, `hybrid`, `png_fallback`, `svg_fallback`, `manual_review`
- Return `confidence` and a short `rationale`

## What it must never do

- Write Elementor JSON or widget settings
- Change geometry, spacing, or asset bytes
- Override unless retrieval memory supports the choice (see `SMART_CONVERSION_ARCHITECTURE.md`)

## Observability

- `conversionPlan.sections[].llmPlanner` — per-section consult/apply metadata
- `diagnostics.llmPlanner` — run summary
- `logs/llm-rejected.jsonl` — invalid JSON or failed calls
