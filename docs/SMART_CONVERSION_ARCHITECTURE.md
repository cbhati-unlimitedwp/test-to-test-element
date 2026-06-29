# Smart Figma → Elementor Conversion Architecture

> A hybrid **deterministic + RAG + LLM** conversion intelligence engine.
> This document is the engineering blueprint for evolving the existing pipeline
> (`figmaPayloadToIr → decisionPlanner → elementorMapper → wordpressService`)
> into a system that reasons about *what a section is*, *how to render it*,
> *what it has seen before*, and *how confident it should be*.

Audience: backend engineers extending the converter, and ML/LLM engineers
adding retrieval/planning intelligence.

Companion docs:
- [`CONTRACTS.md`](./CONTRACTS.md) — stable transport contracts (do not break).
- [`IR_SCHEMA.md`](./IR_SCHEMA.md) — IR v1.
- [`CONVERSION_PLANNER.md`](./CONVERSION_PLANNER.md) — current planner schema.
- [`FALLBACK_STRATEGIES.md`](./FALLBACK_STRATEGIES.md), [`SUPPORTED_PATTERNS_V1.md`](./SUPPORTED_PATTERNS_V1.md).

---

## 1. Design philosophy

The system is a **design-understanding engine that emits Elementor**, not just a
flat converter.

Three rules govern every change:

1. **Determinism owns the bytes.** Pixel math, geometry, asset bytes, IR shape,
   and Elementor JSON emission are 100% deterministic. Same payload in → same
   bytes out.
2. **Retrieval owns the memory.** Every prior successful or failed conversion
   becomes a *structured example* available to the planner — never a free-text
   prompt blob.
3. **LLM owns the ambiguous semantics.** The model is only consulted when
   deterministic rules + retrieval can't reach a confident decision. Its output
   is a typed choice from a small enumerated set, never raw JSON or CSS.

If a feature can be reduced to a rule that runs in <50 ms and produces stable
output, it lives in `backend/src/utils/` or `backend/src/planner/`. The LLM is a
last-resort planner consultant, not a generator.

### 1.1 Cost / tooling constraint (locked)

This project must run with **zero paid third-party services**, with one
exception: **Elementor Pro** (the WordPress plugin itself) is permitted because
the customer site already licenses it.

That means:

- **No paid LLM APIs** (OpenAI, Anthropic, Cohere, etc.) shall be required for
  the converter to function at any level of fidelity.
- **No paid embedding APIs** (Voyage, OpenAI embeddings, etc.).
- **No paid vector DBs** (Pinecone, Weaviate Cloud, etc.).
- **No paid SaaS** (Datadog, LangSmith, Sentry, etc.).
- **No paid Figma services beyond a standard Figma account** for the plugin.

Phase A → C ship 100% deterministic, all-local Node.js code — no model, no
API key, no daemon. Phases D–E are gated behind opt-in env flags and, if ever
enabled, must support an **open-weights, locally-runnable alternative**
(`llama.cpp`, `sentence-transformers` via a Python sidecar, `ollama`, or
`transformers.js`) so the core converter still meets the "no paid API" rule.

Concretely, every module under `backend/src/intelligence/` must function with
**no network access**. If a feature requires the network, it must (a) be
disabled by default, (b) fall through silently to the deterministic path when
unavailable, and (c) document a free/local alternative path.

---

## 2. Conceptual layers (1 → 10)

```
 ┌──────────────────────────┐
 │ 1. Figma Structured Export│  figma-plugin/  (code.ts + utils/)
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 2. Normalization          │  pipeline/reconstructSelection.js
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 3. IR                     │  ir/figmaPayloadToIr.js  (irVersion 1.x)
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 4. Section Classification │  planner/sectionTypeClassifier.js + signals
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 5. Retrieval (RAG)        │  intelligence/retrieval/* (new)
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 6. Planner / Reasoning    │  planner/decisionPlanner.js + intelligence/planner/llmPlanner.js
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 7. Elementor Rendering    │  mappers/elementorMapper.js + mappers/proWidgetMapper.js
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 8. WordPress Import       │  services/wordpressService.js
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 9. Visual QA              │  qa/screenshotCompare.js + sectionVisualQa.js
 └─────────────┬────────────┘
               ▼
 ┌──────────────────────────┐
 │ 10. Dataset / Feedback    │  dataset/saveConversionDataset.js + memory writer (new)
 └──────────────────────────┘
```

Layer 5 (retrieval) and the LLM sidecar in layer 6 are the only new layers. All
others already exist — the brief is to harden their contracts, not rewrite
them.

---

## 3. Data flow (single export → published page)

```
Figma plugin POST /api/convert
        │
        ▼
 reconstructSelection(payload)               ─── pipeline/
        │
        ▼
 figmaPayloadToIr(selection)                 ─── ir/      → IrDocument v1.x
        │
        ▼
 enrichIrWithSignals(ir)                     ─── planner/sectionSignals.js (existing)
        │
        ▼
 ──────────── per section (root or stable block) ────────────
 fingerprintSection(irNode)                  ─── intelligence/retrieval/sectionFingerprint.js
        │
        ▼
 retrieveSimilar(fingerprint, opts)          ─── intelligence/retrieval/retriever.js
        │       (k similar prior examples + their outcomes)
        ▼
 classifySectionType(irNode, retrieval)      ─── planner/sectionTypeClassifier.js
        │       (deterministic; retrieval boosts ties only)
        ▼
 selectStrategy(irNode, sectionType,
                retrieval, complexity)        ─── planner/decisionPlanner.js
        │
        │   if (deterministic.confidence < τ) {
        │       choice = llmPlanner.decide({
        │           irNode, sectionType, retrieval, candidates
        │       });                            ─── intelligence/planner/llmPlanner.js
        │   }
        ▼
 buildConversionPlan(sections)               ─── planner/conversionPlanSchema.js
        │
        ▼
 buildElementorPage(selection, plan)         ─── mappers/elementorMapper.js
        │
        ▼
 uploadAssetsAndImport(...)                  ─── services/wordpressService.js
        │
        ▼
 captureWordPressPageWithStatus(...)         ─── services/wpPageScreenshot.js
        │
        ▼
 sectionVisualQa(figmaShot, wpShot, plan)    ─── qa/
        │
        ▼
 saveConversionDataset({                     ─── dataset/
   payload, plan, document, score, notes
 })
        │
        ▼
 indexConversionMemory(saved)                ─── intelligence/memory/indexer.js (new)
```

**Contracts that must remain stable across this flow:**

- `FigmaPayloadV1` → IR input contract (see `CONTRACTS.md`).
- `IrDocument` shape (`irVersion`, `roots[]`, `stats`).
- `ConversionPlan` shape (`version`, `mode`, `summary`, `sections[]`).
- `ElementorDocument` (`version`, `content[]`).
- `DatasetRecord` (defined in §8).

Any new field added by the LLM planner must go on `sections[i].rationale` —
**never** inside `settings` or geometry.

---

## 4. Folder structure (extension of current layout)

The existing layout is kept verbatim. New work lives under
`backend/src/intelligence/` so the core engine stays clean and the
RAG/LLM features are clearly *separable and removable*.

```
figma-elementor/
├── figma-plugin/                       (unchanged)
├── backend/
│   ├── server.js
│   ├── src/
│   │   ├── controllers/                (existing)
│   │   ├── routes/                     (existing)
│   │   ├── middleware/                 (existing)
│   │   ├── services/                   (existing: wordpressService, wpPageScreenshot, …)
│   │   ├── pipeline/                   (existing: reconstructSelection)
│   │   ├── ir/                         (existing: figmaPayloadToIr, patternTaxonomy, …)
│   │   ├── planner/                    (existing: decisionPlanner, sectionTypeClassifier, …)
│   │   ├── mappers/                    (existing: elementorMapper, proWidgetMapper)
│   │   ├── qa/                         (existing: screenshotCompare, sectionVisualQa)
│   │   ├── dataset/                    (existing: saveConversionDataset, redactPayload)
│   │   ├── utils/                      (existing)
│   │   │
│   │   └── intelligence/               ⟵ NEW (all RAG + LLM lives here)
│   │       ├── retrieval/
│   │       │   ├── sectionFingerprint.js        layout/typography/element signature → string[]
│   │       │   ├── sectionEmbedder.js           (optional) dense embedding adapter
│   │       │   ├── retriever.js                 k-NN over sparse signature + dense vector
│   │       │   ├── store/
│   │       │   │   ├── jsonStore.js             dev/CI in-process store
│   │       │   │   └── sqliteStore.js           prod store (sqlite + sqlite-vec)
│   │       │   └── README.md
│   │       ├── memory/
│   │       │   ├── indexer.js                   ingest dataset records into the store
│   │       │   ├── schema.js                    MemoryRecord shape + version
│   │       │   └── compaction.js                drop stale or low-quality memories
│   │       ├── planner/
│   │       │   ├── llmPlanner.js                deterministic prompt → typed choice
│   │       │   ├── prompts/
│   │       │   │   ├── classifySection.md
│   │       │   │   ├── selectStrategy.md
│   │       │   │   └── selectWidgetPlan.md
│   │       │   ├── responseSchema.js            Zod-style validation of LLM JSON
│   │       │   └── llmClient.js                 thin OpenAI/Anthropic adapter w/ retries+budget
│   │       ├── feedback/
│   │       │   ├── qualityScorer.js             merges visual QA + manual notes into a label
│   │       │   └── replay.js                    re-run a prior payload through current engine
│   │       └── evals/
│   │           ├── goldset/                     curated dataset slugs that must not regress
│   │           ├── runEval.js                   batch QA over goldset
│   │           └── report.html                  generated dashboard
│   └── tests/
│       ├── intelligence/                ⟵ NEW
│       │   ├── retrieval.test.js
│       │   ├── llmPlannerContract.test.js
│       │   └── replay.test.js
│       └── …
├── wordpress-plugin/                   (unchanged)
├── baselines/                          (existing)
└── docs/
    ├── SMART_CONVERSION_ARCHITECTURE.md   ⟵ this file
    ├── CONVERSION_PLANNER.md
    ├── IR_SCHEMA.md
    ├── RETRIEVAL_STORE.md                 ⟵ new (RAG schema details, §7)
    └── LLM_PROMPT_CONTRACTS.md            ⟵ new (prompt + response schemas)
```

Hard rule: **`src/intelligence/` may import from `src/`, but `src/` (the core
engine) must never import from `src/intelligence/`.** This guarantees the
deterministic engine still runs if the RAG/LLM layer is removed or disabled.

---

## 5. Module responsibilities (only the new/changed ones)

### 5.1 `intelligence/retrieval/sectionFingerprint.js`
Produces a deterministic, lossy *signature* of an IR section. Output:

```ts
type SectionFingerprint = {
  layoutSig:      string[];   // e.g. ["row", "col2", "ratio_40_60", "h:720", "padding_88"]
  typographySig:  string[];   // e.g. ["h1:60/52/-0.5", "body:18/27/0", "fam:Inter"]
  elementSig:     string[];   // e.g. ["heading", "text-editor", "icon-list", "button", "image"]
  semanticsSig:   string[];   // e.g. ["hero_split", "lhs_text", "rhs_media"]
  geometryHash:   string;     // sha1 of normalized bounds grid
  textHash:       string;     // sha1 of leading copy (after PII redaction)
};
```

All signatures are pure functions of IR. No LLM. The fingerprint is the
deterministic “key” we retrieve on.

### 5.2 `intelligence/retrieval/retriever.js`
Given a query fingerprint, returns the top-k similar `MemoryRecord`s.
Scoring is **two-stage**:

1. **Sparse** Jaccard over `layoutSig ∪ typographySig ∪ elementSig` (fast,
   covers 90% of cases).
2. **Dense** cosine over an optional embedding produced by `sectionEmbedder.js`
   (useful for semantically similar but textually different sections; opt-in).

Returns `{ matches: MemoryMatch[], usedDense: boolean }`.

### 5.3 `intelligence/memory/indexer.js`
After each successful or failed dataset save, write a `MemoryRecord`
(see §8) into the configured store. Idempotent on `datasetSlug + sectionNodeId`.

### 5.4 `intelligence/planner/llmPlanner.js`
The **only** module that talks to an LLM. Public API:

```ts
llmPlanner.classifySection({ irNode, candidates, retrieval })
  → { sectionType: SectionType, confidence: number, rationale: string }

llmPlanner.selectStrategy({ irNode, sectionType, candidates, retrieval, complexity })
  → { strategy: Strategy, confidence: number, rationale: string }

llmPlanner.selectWidgetPlan({ irNode, sectionType, retrieval, freeCandidates, proCandidates, proEnabled })
  → { plan: WidgetPlan, confidence: number, rationale: string }
```

Each call:
- Loads a fixed prompt template from `intelligence/planner/prompts/*.md`.
- Sends only the **structured** payload (no raw Figma JSON):
  IR summary, fingerprint, redacted text snippets, top-k retrieval results.
- Validates the response with `responseSchema.js`. **Invalid output → discard,
  fall back to deterministic path.**
- Caches by `(promptName, inputHash)` to keep cost flat across re-runs.
- Records cost + latency in `logs/llm.jsonl`.

### 5.5 `planner/decisionPlanner.js` (existing — extend)
Existing rule engine remains the default path. New optional step:

```js
const det = decideStrategyRules(...);
if (det.confidence >= τ_high || !intelligence.enabled) return det;
const llm = await llmPlanner.selectStrategy({ ...det, retrieval });
return mergeDecisions(det, llm); // typed merge, never overrides geometry
```

`τ_high` is configurable per pattern in `planner/strategyClassifier.js`.

### 5.6 `intelligence/feedback/replay.js`
Re-runs every saved dataset payload through the **current** engine and writes
a delta report (visual score before/after, widget count diffs, strategy diffs).
This is the unit of progress for the team: ship a change → run replay → confirm
no regressions in the goldset.

### 5.7 `intelligence/evals/runEval.js`
Headless CLI: picks all dataset slugs marked `goldset: true`, re-publishes to
a *disposable* WP site, captures screenshots, runs `sectionVisualQa`, and
writes `report.html`. Wired into CI (smoke tier: 5 slugs; full tier: all).

---

## 6. Rule vs. LLM responsibility matrix

| Concern                                | Owner          | Why |
|----------------------------------------|----------------|-----|
| Reading Figma payload                  | Deterministic  | Stable schema, side-effect free. |
| IR construction                        | Deterministic  | Must be reproducible byte-for-byte. |
| Geometry / column ratios               | Deterministic  | Pure math; LLM cannot help. |
| Asset bytes + upload                   | Deterministic  | Hash-stable; LLM never sees bytes. |
| Pattern *signal* extraction            | Deterministic  | Cheap, runs always. |
| Section *type* classification          | Det. + LLM*    | LLM only when deterministic confidence < τ. |
| Free-vs-Pro widget choice              | Det. + LLM*    | LLM consulted when proEvidence is ambiguous. |
| Editable vs hybrid vs fallback         | Det. + LLM*    | LLM consulted for messy mid-confidence layouts. |
| Rich-text → HTML mapping               | Deterministic  | Existing run-based renderer. |
| Elementor field writing                | Deterministic  | LLM **never** writes settings. |
| Visual QA scoring                      | Deterministic  | Pixel math + structural compare. |
| Memory write/read                      | Deterministic  | Indexer is deterministic; retriever may be ANN. |
| Manual review labelling                | Human          | LLM may *propose* a label; humans confirm. |

`*` = LLM-augmented. The deterministic engine is always the source of truth;
the LLM only **promotes** a decision when it has high-confidence retrieval
evidence and the deterministic confidence is low.

---

## 7. RAG: retrieval store shape

Use a small embedded store now (no infra spin-up), with an interface that
swaps cleanly to a hosted vector DB later.

### 7.1 Store interface (`intelligence/retrieval/store/*`)

```ts
interface MemoryStore {
  upsert(record: MemoryRecord): Promise<void>;
  query(fingerprint: SectionFingerprint, opts: {
    k?: number;
    minSparse?: number;
    requireSuccess?: boolean;
  }): Promise<MemoryMatch[]>;
  remove(id: string): Promise<void>;
  iterate(): AsyncIterable<MemoryRecord>;
}
```

Implementations:
- `jsonStore.js`  — `backend/intelligence-store/memory.json[l]`, dev/CI default.
- `sqliteStore.js` — `better-sqlite3` + `sqlite-vec` (optional dense vectors).
  Tables: `memory(id, slug, section_id, json, success, score, created_at)` and
  `memory_sig(id, term)` for sparse Jaccard.

### 7.2 Sparse retrieval (always on)

Build a single inverted index over the union of
`layoutSig ∪ typographySig ∪ elementSig ∪ semanticsSig`. Score via:

```
sparseScore(query, mem) = |query.terms ∩ mem.terms| / |query.terms ∪ mem.terms|
```

Cheap, no model needed, deterministic, and explains itself (we can show which
terms matched). **This is the default retrieval and is sufficient for ~85% of
sections.**

### 7.3 Dense retrieval (optional second stage)

If `INTELLIGENCE_DENSE=true`, we additionally embed a 200-char *structured*
summary of the section (not raw text) using OpenAI/Voyage/local model.
Rerank top-200 sparse candidates with cosine. Store the embedding next to the
record. Disabled by default; enabled when the goldset shows the sparse path
missing genuinely similar sections.

### 7.4 What gets retrieved

```ts
type MemoryMatch = {
  record: MemoryRecord;       // see §8
  sparseScore: number;        // [0,1]
  denseScore?: number;        // [0,1]
  blendedScore: number;       // weighted
  matchedTerms: string[];     // for debug / "why this matched"
};
```

### 7.5 How retrieval feeds the planner

- Section classifier: pass top-5 `record.sectionType` + their visual scores.
  A clear majority with `score ≥ 0.8` is treated as a strong prior.
- Strategy selector: pass top-5 `record.strategy` + their `score`. If the
  prior winning strategy diverges from the deterministic choice **and** has
  visual score ≥ 0.8, mark this section for LLM tie-break.
- LLM prompts include up to 3 retrieval examples in a **structured, redacted**
  form (signatures + strategy + score), never raw payloads.

---

## 8. Dataset / memory record schema

Single record per *section* (root or stable block), so a page becomes N records.

```ts
type MemoryRecord = {
  // identity
  id: string;                          // sha1(datasetSlug + sectionNodeId + irVersion)
  schemaVersion: "1.0";
  datasetSlug: string;
  sectionNodeId: string;
  irVersion: string;
  createdAt: string;                   // ISO

  // structural memory
  fingerprint: SectionFingerprint;
  irSummary: {                         // compressed, NOT the full IR
    kind: string;
    childKinds: string[];
    bounds: { w: number; h: number };
    layout: { dir: "row" | "column" | "absolute"; gap: number; padding: number[] };
    typography: { heading?: TypoSig; body?: TypoSig };
    palette: string[];                 // top-5 colors as hex
  };

  // decisions
  sectionType: SectionType;
  strategy: "editable_elementor" | "hybrid" | "png_fallback" | "svg_fallback" | "manual_review";
  widgetPlan: { kind: string; widgets: string[] };

  // outcomes
  visualScore: number | null;          // 0..1, null when not measured
  colorScore: number | null;
  structuralScore: number | null;
  needsReview: boolean;
  success:  "pass" | "fail" | "unknown";

  // optional dense vector
  embedding?: number[];                // present iff dense path used

  // human + machine notes
  humanNotes?: string;                 // from dataset/<slug>/human-notes.json
  llmRationale?: string;               // when LLM influenced this decision

  // back-references (not paths; the dataset folder is the source of truth)
  pointers: {
    datasetFolder: string;             // relative to backend/dataset/
    elementorOutputId?: string;        // elementor element id of the section
    figmaPayloadSha?: string;          // sha1 of the redacted payload
  };
};
```

`success` is computed by `intelligence/feedback/qualityScorer.js`:

```
pass   if visualScore ≥ 0.7 AND structuralScore ≥ 0.6 AND humanNotes != "fail"
fail   if visualScore <  0.4 OR humanNotes == "fail"
else   unknown   (and excluded from `requireSuccess` retrieval by default)
```

PII / customer text is **redacted before embedding** via the existing
`dataset/redactPayload.js`.

---

## 9. Section taxonomy (extends the existing `sectionTypeTaxonomy.js`)

The taxonomy file already contains the right list. Treat it as the closed
enum the LLM is **forced** to choose from. To match the asks, the taxonomy
must also expose:

- `comparison_block`           ← add
- `timeline`                   ← add
- `mega_cta`                   ← already as `cta`
- `media_text_split`           ← already as `image_text_split`
- `stacked_sections`           ← used today as a *parent* concept; keep in
  layoutPlan, do **not** make it a leaf type (avoid ambiguity with the
  pattern-recipe layer).

Suggested groupings (used by the LLM prompt for fewer choices):

| Group              | Members |
|--------------------|---------|
| Headers/Nav        | `header`, `nav_bar` |
| Hero               | `hero`, `hero_split`, `hero_bg` |
| Content blocks     | `text_section`, `image_text_split`, `media_text_split`, `cta` |
| Cards & grids      | `feature_grid`, `service_cards`, `icon_cards`, `blog_cards`, `team`, `gallery` |
| Marketing widgets  | `pricing`, `testimonial`, `testimonial_carousel`, `stats`, `comparison_block` |
| Editorial          | `faq`, `timeline`, `video_section`, `legal` |
| Affordances        | `logo_strip`, `form` |
| Footer             | `footer`, `footer_links` |
| Catch-all          | `generic` |

Group key is sent to the LLM first; only when the group is confident do we
ask for the specific leaf. This narrows the choice space and reduces hallucination.

---

## 10. Phased implementation roadmap

> Treat each phase as a 1–3 day delivery with goldset replay as the gate.
> Each phase ends with `node intelligence/evals/runEval.js --tier=smoke` green.

### Phase A — Hardening (no LLM)
**Goal: lock contracts; nothing user-visible.**

- A.1 Freeze IR v1.0 (`docs/IR_SCHEMA.md`). Any new field requires
  `irVersion` bump and a migration in `conversionPlanSchema.js`.
- A.2 Add `MemoryRecord` schema (§8) at `intelligence/memory/schema.js`.
  Versioned with `schemaVersion: "1.0"`.
- A.3 `intelligence/feedback/qualityScorer.js`: deterministic pass/fail label.
- A.4 `intelligence/feedback/replay.js`: re-run every saved dataset through
  the current engine; write a CSV diff.
- A.5 Wire CI smoke job: 5 representative slugs must keep
  `visualScore ≥ saved - 0.05` and 0 widget-count regressions.

### Phase B — Section fingerprinting + sparse RAG
**Goal: deterministic retrieval is online; the planner can *see* prior cases.**

- B.1 `intelligence/retrieval/sectionFingerprint.js` + tests.
- B.2 `intelligence/retrieval/store/jsonStore.js` + `retriever.js` (sparse only).
- B.3 `intelligence/memory/indexer.js` invoked at end of
  `saveConversionDataset()`. Idempotent.
- B.4 Surface retrieval in conversion plan output:
  `sections[i].retrieval = { topMatches: [{ slug, score, sectionType, strategy, visualScore }] }`.
- B.5 No decision change yet — read-only retrieval, used for telemetry only.

### Phase C — Retrieval-boosted classifier
**Goal: the section type classifier uses prior evidence to break ties.**

- C.1 In `sectionTypeClassifier.js`, when top-2 scores are within 10%,
  pick the type that majority retrieval agrees on (only if matches have
  `success: pass`).
- C.2 Add `confidence` to classifier output (currently boolean-ish).
- C.3 Goldset replay must improve avg visual score by ≥ +0.02.

### Phase D — LLM planner (optional, off by default)
**Goal: hard cases get a typed LLM opinion. Behind `INTELLIGENCE_LLM=true`.**

- D.1 `intelligence/planner/llmClient.js` — thin OpenAI/Anthropic adapter,
  60 s timeout, 3 retries with jitter, daily $ budget enforced via
  `LLM_DAILY_BUDGET_USD`.
- D.2 Prompts in `intelligence/planner/prompts/`. Stable filenames + version
  comment header.
- D.3 `responseSchema.js` validates with strict Zod (or hand-rolled). Invalid
  output → fall back silently to deterministic decision; log to
  `logs/llm-rejected.jsonl`.
- D.4 Decision-merge rule: LLM may **override** strategy only when
  `det.confidence < 0.6 AND llm.confidence ≥ 0.85 AND retrieval.support ≥ 0.7`.
- D.5 LLM cost cap per export ($X). Beyond cap → deterministic.

### Phase E — Dense embeddings (optional)
**Goal: semantic match for genuinely-similar-but-textually-different sections.**

- E.1 `sectionEmbedder.js` adapter (OpenAI `text-embedding-3-small` or local
  `bge-small`). Same prompt produces same vector.
- E.2 `sqliteStore.js` (`better-sqlite3` + `sqlite-vec`).
- E.3 Backfill embeddings via `replay.js --reembed`.
- E.4 Enable in retriever only when sparse miss rate on goldset > 15%.

### Phase F — Continuous learning loop
**Goal: every published page silently improves the memory.**

- F.1 After every publish, indexer writes `success` label only after
  `qualityScorer.js` runs. Manual review (UI later) can flip the label.
- F.2 Weekly compaction (`compaction.js`): drop `success: unknown` records older
  than 30 days; deduplicate by `fingerprint.geometryHash`.
- F.3 Quarterly: regenerate dense embeddings if model version changes.

---

## 11. Fidelity-improvement playbook (toward 80–100%)

These are the levers that move the visual score, in order of leverage:

1. **Media-column rendering** *(already shipped)* — image inside a horizontal
   row with text siblings becomes a `container` with `background_image: cover`
   + `min_height = bounds.height`. **Effect: +0.2–0.3 on visual score on
   image-heavy sections.**
2. **Row flex-basis correctness** — `_flex_size: custom` + `_inline_size: %`
   wherever we set a child width (containers and image widgets). Already in
   place. Keep it; never remove.
3. **Icon-list bullets + typography** *(already shipped)* — bullet icon defaults
   to `fa-circle`; propagate typography. **Effect: +0.05–0.1.**
4. **Strip the WP theme chrome before scoring** — `wpPageScreenshot.js` should
   accept `bodyOnly: true` and crop above `<main>` or the first Elementor
   container. Or import as Elementor *Canvas* template via the WP plugin.
   **Effect: +0.05–0.15 depending on theme.**
5. **Auto-layout itemSpacing → container `gap`** — verify the mapper writes
   `gap` from `styles.itemSpacing` for both row and column containers and
   exposes responsive overrides. Audit `shouldUseElementorGap`.
6. **Frame padding → container padding** — already in place; audit that root
   sections do not get `padding: 0` overwritten by site settings.
7. **Typography fidelity for body copy** — `text-editor` already inlines
   `font-family/weight/size/line-height/color`. Add letter-spacing to the
   inline `<span>` style. Verify `headingSize()` returns Elementor preset
   sizes that map to `h1..h6` correctly.
8. **Centered-title wrapper detection** — when a row contains a single heading
   and its center is within 8% of the parent center, force
   `justify_content: center` + `align_items: center` and full-width container.
   Already exists; ensure recipes don’t override it.
9. **Two-column rhythm from auto-layout** — `applyRowSizing` already uses the
   Figma column widths. Ensure children flagged absolute or off-axis are
   skipped (current `isAbsoluteLayoutChild`).
10. **Background fills on outer section** — propagate
    `styles.backgroundColor` and gradients onto the top container so the WP
    capture matches the Figma frame fill.
11. **Section-band visual QA** — `sectionVisualQa.js` already bands the page;
    surface per-section scores in the dataset so we *fix the worst section
    first* on each iteration.
12. **Goldset gate** — every PR must keep `meanVisualScore(goldset) ≥
    baseline - 0.02`. This is the only thing that prevents bit-rot.

---

## 12. Stability & maintainability

- **Versioned contracts**: `irVersion`, `conversionPlan.version`, `document.version`,
  `MemoryRecord.schemaVersion`. Bumping any of them is a one-PR migration.
- **Module-import discipline**: `src/intelligence/*` may import from `src/*`,
  never the reverse. Enforce in CI with a tiny `node:test` that greps for
  the violating import.
- **Feature flags via env**:
  - `INTELLIGENCE_RETRIEVAL=true` (default after Phase B).
  - `INTELLIGENCE_LLM=false` (default; opt-in by client).
  - `INTELLIGENCE_DENSE=false`.
  - `LLM_DAILY_BUDGET_USD=5`.
  - `INTELLIGENCE_STORE=json|sqlite`.
- **Determinism canary test**: random N payloads from `dataset/` → run convert
  twice → bytes must match.
- **No PII to the LLM**: every LLM call goes through `redactPayload.js`
  first; reject the call if redaction touched > 25% of characters (a sign
  that the payload is mostly proprietary text).
- **Cost ceiling**: per-export ≤ 8 LLM calls, ≤ $0.05/page; per-day cap via
  `LLM_DAILY_BUDGET_USD`. Beyond cap → deterministic-only mode.
- **Replay before merge**: `node intelligence/feedback/replay.js --slug=…`
  is the standard PR checklist item for changes to `planner/` or `mappers/`.
- **Decoupled experiments**: prototype models live under
  `intelligence/experiments/` and may not be imported from anywhere else.
  Promote to `intelligence/*` only after a goldset win.

---

## 13. Migration tasks against the current code (concrete)

These are the smallest set of changes to unblock Phase A → B today; none of
them require the LLM.

1. **Add** `backend/src/intelligence/` folder with `README.md` and an empty
   `index.js` that exports a no-op intelligence facade (so `decisionPlanner`
   can call into it under a flag without breaking when disabled).
2. **Add** `MemoryRecord` schema (`intelligence/memory/schema.js`) and
   `qualityScorer.js`.
3. **Extend** `dataset/saveConversionDataset.js` to call
   `intelligence.indexer.indexConversionRun(saved)` after writing files. Wrap
   in `try/catch`; intelligence must never break a save.
4. **Extend** `convertController.js` response with
   `runSummary.retrieval = { matchesPerSection: number, store: "json"|"sqlite" }`
   once Phase B lands. Off by default.
5. **Add** `backend/scripts/replay-goldset.cjs` calling
   `intelligence/feedback/replay.js`. Wire to `npm run eval:smoke`.
6. **Document** the new contracts in `docs/RETRIEVAL_STORE.md` and
   `docs/LLM_PROMPT_CONTRACTS.md`.
7. **Promote** `figma-export-services-v1` to `goldset/services-hero-split.json`
   (just a pointer file). It's the first regression case.

---

## 14. What "done" looks like

A change passes if **all** are true:

- Smoke goldset (5 slugs): `meanVisualScore ≥ baseline - 0.02`.
- Determinism canary: 2× run of 20 random payloads byte-identical.
- No new low-confidence sections in plan summary beyond the baseline.
- LLM cost (if enabled) within per-export and per-day budget.
- `intelligence/feedback/replay.js` report attached to the PR.

Long-term, the system is "good enough for production" when:

- `goldset` (≥ 30 sections across 8+ client files) averages
  `visualScore ≥ 0.80`.
- Median section receives `strategy: editable_elementor` with
  `confidence ≥ 0.8`.
- Manual-review rate < 10% of sections on new client uploads.
- LLM is consulted on < 15% of sections, and overrides are accepted in
  > 70% of those cases (measured via post-publish human review).

---

## 15. TL;DR for engineers joining the project

- The pipeline is already structurally correct: IR → planner → mapper → WP.
- The “smart” part lives in **one new folder**: `backend/src/intelligence/`.
- We retrieve **structured prior examples**, not text blobs. Fingerprints first;
  embeddings only if needed.
- The LLM is a **typed planner consultant**, never a renderer or geometry
  source.
- Every change is gated by a **goldset replay** and a **determinism canary**.
- If you have to choose between “write a rule” and “ask the LLM”, write the
  rule. The LLM is for the cases the rule cannot reasonably enumerate.
