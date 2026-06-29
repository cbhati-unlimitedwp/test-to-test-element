# Figma → Elementor converter roadmap

## Why we are doing this

- **Goal:** reliably reach **~80%+ visual and structural fidelity** when converting Figma designs into Elementor (supported patterns first; honest fallbacks elsewhere), without buying third-party conversion products or paid external APIs.
- **Stretch goal (Phase 8+):** for production pages, **visual QA score ≥ 0.80** vs Figma reference screenshots, with **editable text/buttons where safe** and **PNG/SVG fallbacks** where Elementor widgets would break layout.
- **Constraint:** **own the full stack** — Figma plugin, Node backend, WordPress importer, planner, rules, dataset, and tests.

---

## What “~80% result” means (so we can measure it)

We define success in **checkable** terms, not vibes:

| Area | Target for “80% band” |
|------|------------------------|
| **Structure** | Correct section/container hierarchy; hero/header/cards not collapsed into one raster **without planner intent**. |
| **Text** | Correct copy, heading vs body, alignment, size/weight/line-height/case when data exists (full export + runs). |
| **Layout (desktop)** | Row/column direction, gap/padding, major widths; overlapping regions handled (order, z-index, or planned fallback). |
| **Media** | Images/video attached with sensible size/fit; backgrounds where designed as backgrounds. |
| **Visual QA (Phase 8e+)** | Automated compare Figma screenshot vs WordPress (or staged) screenshot; score **≥ 0.80** on accepted baselines. |
| **Honest gaps** | Gradients, blur, animation, CMS — counted separately; may use **fallback** instead of fake flex widgets. |

**How we score today:** golden fixtures + rubric v1 ([docs/RUBRIC_V1.md](./docs/RUBRIC_V1.md), `evaluateConversionRubric`).

**How we score after Phase 8:** rubric + **conversion plan** summary + optional **`quality-score.json`** per dataset slug ([Phase 8 — dataset](#phase-8--conversion-planner-visual-qa--dataset)).

---

## Pipeline (current vs target)

### Current (Phases 0–7 — shipped in repo)

```
Figma selection
  → plugin export (JSON, assets, tokens, raw metadata)
  → backend: reconstructSelection
  → IR + confidence + diagnostics
  → Elementor mapper
  → WordPress import
```

### Target (Phase 8 — planned)

```
Figma selection
  → plugin export (+ fallback PNG/SVG assets where needed)
  → backend: reconstructSelection
  → IR + confidence + mapping/paint/asset diagnostics
  → Local decision planner (rules v1; classifier later)
  → Elementor mapper (strategy-aware)
  → WordPress import
  → QA (screenshot compare, dataset record)
```

**Rule:** the planner **chooses strategy**; it does **not** generate Elementor JSON. Mapping stays in `elementorMapper.js`.

---

## Guiding principles

1. **Plugin exports facts; backend decides meaning** (plugin stays thin; planner + mapper interpret).
2. **One intermediate representation (IR)** between Figma JSON and Elementor JSON ([docs/IR_SCHEMA.md](./docs/IR_SCHEMA.md)).
3. **Confidence + explicit fallback** — never silently force complex Figma into broken flex; prefer **editable widgets when safe**, **raster/SVG when not** ([docs/FALLBACK_STRATEGIES.md](./docs/FALLBACK_STRATEGIES.md), Phase 8).
4. **Planner unifies Phase 5 hints** — map existing `confidence.fallback` (`needs_manual`, `raster_slice_candidate`) into plan strategies; avoid two competing decision systems.
5. **No purchased conversion API** — optional **small local classifier** later, trained only on our `backend/dataset/` (plans in, Elementor out).
6. **Measure on real files** — synthetic fixtures guard regressions; **dataset + visual QA** guard perceived quality.

---

## Phase status summary

| Phase | Engineering | Process / optional |
|-------|-------------|-------------------|
| **0** | ✅ Synthetic baselines + rubric + validator | Real captures under `baselines/captured/real/` |
| **1** | ✅ Export profiles + data-integrity diagnostics | Full vs fast on production exports |
| **2** | ✅ IR v1 | — |
| **3** | ✅ Layout fidelity v2 (gap, z-index, root width, column images) | Block-flow margins from geometry |
| **4** | ✅ Pattern library v1 + fixture gates | New patterns via SUPPORTED_PATTERNS_V1 process |
| **5** | ✅ Confidence + `raster_slice_candidate` flags | **Superseded by Phase 8** for actual PNG/SVG replace |
| **6** | ✅ Kit globals + page CSS vars + REST apply | Kit delta on acceptance site |
| **7** | ✅ Multi-frame merge v6 | Real multi-frame file validation |
| **8a** | ✅ Planner schema + rules + pipeline wire + tests | — |
| **8b** | ✅ Plugin fallback asset export | Full export: `fallback_*` PNG @2x |
| **8c** | ✅ Mapper strategies (png/svg/hybrid/manual) | `png_fallback` → image widget; hybrid → bg + editable |
| **8d** | ✅ Dataset writer (opt-in per convert) | `saveDataset` + `datasetSlug` |
| **8e** | ✅ Screenshot QA + `quality-score.json` | `npm run qa-dataset` |
| **8f** | ✅ Local k-NN classifier (assist layer) | `npm run train-classifier`; enable with `useClassifier: true` |

**Plugin export hardening (parallel):** layout inference aligned with backend row detection; sane `cornerRadius` (mixed corners + clamp) — ship with 8b testing.

---

## What we implement (decision)

### In scope (Phases 0–7 — keep maintaining)

- Full export default, capabilities, IR, patterns, layout heuristics, confidence diagnostics, WordPress import, kit tokens, responsive multi-frame merge.
- Regression tests: synthetic baselines, supportedPatternsV1, responsiveConvention, rubric.

### In scope (Phase 8 — new work, ordered)

| Sub-phase | Deliverable | Why |
|-----------|-------------|-----|
| **8a** | `decisionPlanner.js`, `complexityScoring.js`, `conversionPlanSchema.js`; integrate in `figmaTransformService.js`; attach plan to `diagnostics` + `figmaImport` | Single source of truth for **strategy** before mapping |
| **8b** | Plugin: PNG export for planned nodes; optional SVG with PNG fallback; `fallbackAssets` / `assetRef` in payload | Mapper cannot fallback without bytes |
| **8c** | Mapper: `editable_elementor`, `png_fallback`, `svg_fallback`, `hybrid`, `manual_review` (+ class `figma-manual-review`) | Visual match on hard regions |
| **8d** | Opt-in dataset capture under `backend/dataset/<slug>/` | Training + acceptance history |
| **8e** | `screenshotCompare.js` + quality score 0–1 | Enforce “≥ 0.80” objectively |
| **8f** | Small classifier (strategy prediction only) | Only after dataset exists |

### Explicitly out of scope (v1 planner)

- ML model that **generates** Elementor JSON end-to-end.
- Full multi-breakpoint **pixel** parity (tablet/mobile merge stays partial; planner may flag `manual_review`).
- Figma blur, video playback, scroll animation, CMS dynamic content.
- Blocking convert API on QA failure (QA runs async / CLI first).
- SaaS or paid layout APIs.

### Deferred (nice-to-have after 8c)

- Block-flow margins from absolute geometry (Phase 3 note).
- Opt-in replace `raster_slice_candidate` containers with plugin PNG **automatically** without full planner (folded into 8c).
- In-editor Figma screenshot inside plugin UI for QA (use exported PNG + WP capture).

---

## Phase 0 — Lock scope and baseline

**Status: engineering complete.**

- [docs/SUPPORTED_PATTERNS_V1.md](./docs/SUPPORTED_PATTERNS_V1.md), [docs/BASELINE_CAPTURE.md](./docs/BASELINE_CAPTURE.md), [MAPPING_RULES.md](./MAPPING_RULES.md)
- **Process:** add real captures to `baselines/captured/real/` and mirror key slugs into `backend/dataset/` once Phase 8d exists.

---

## Phase 1 — Data completeness

**Status: done.** [docs/PAYLOAD_LIMITS.md](./docs/PAYLOAD_LIMITS.md).

---

## Phase 2 — Intermediate representation (IR) v1

**Status: done.** [docs/IR_SCHEMA.md](./docs/IR_SCHEMA.md).

---

## Phase 3 — Layout fidelity engine

**Status: v2 done.** Root boxed width, gap, z-index, column image caps.

**Future:** block-flow margins from geometry.

---

## Phase 4 — Pattern library

**Status: v1 done.** Extend via doc + fixture + `supportedPatternsV1.test.js`.

**Planner tie-in:** `supportedV1` + `pattern.kind` → strong prior for `editable_elementor` when complexity is low.

---

## Phase 5 — Confidence, diagnostics, and fallbacks

**Status: v2 done (flags only).** `confidenceScoring.js`, `rasterSliceFallback.js`, CSS class `figma-raster-slice-candidate`.

**Phase 8 replaces “flags only” with assets + mapper behavior:**

| Phase 5 | Phase 8 strategy |
|---------|------------------|
| `needs_manual` | `manual_review` (best-effort map + class) |
| `raster_slice_candidate` | `png_fallback` or `hybrid` (partial raster) |
| high band + supportedV1 | `editable_elementor` |

---

## Phase 6 — WordPress / Elementor alignment

**Status: v4 done.** [docs/ELEMENTOR_KIT.md](./docs/ELEMENTOR_KIT.md), [docs/DESIGN_TOKENS.md](./docs/DESIGN_TOKENS.md).

**Phase 8:** minimal WP plugin changes if fallbacks are embedded as image widgets; extend `_figma_elementor_import` meta with plan summary + QA score when available.

---

## Phase 7 — Responsive multi-frame

**Status: v6 done.** [docs/RESPONSIVE_EXPORT.md](./docs/RESPONSIVE_EXPORT.md).

**Planner tie-in:** responsive frame mismatch → `manual_review` or warning in `conversionPlan.warnings`.

---

## Phase 8 — Conversion planner, visual QA, dataset

**Status: Phase 8 (8a–8f) shipped in repo.** Spec: [docs/CONVERSION_PLANNER.md](./docs/CONVERSION_PLANNER.md). Retrain classifier as `backend/dataset/<slug>/` grows.

### 8a — Planner core ✅

**Modules**

- `backend/src/planner/conversionPlanSchema.js` — validate plan shape, version `1.0`
- `backend/src/planner/complexityScoring.js` — `hasVectors`, gradients, effects, overlap, mask, absolute children (reuse `raw.paint` / `raw.layout` / IR)
- `backend/src/planner/decisionPlanner.js` — rule engine; modes: `hybrid` (default), `editable`, `perfect_match`

**Inputs:** reconstructed selection, IR roots, confidence, mapping diagnostics, design tokens, responsive/asset diagnostics.

**Output:** `conversionPlan` JSON (sections[], summary counts, warnings).

**Integration:** `figmaTransformService.js` calls planner after IR; passes plan into mapper options; attaches summary to `diagnostics` and `figmaImport`.

**Tests:** fixture payloads → expected strategies per section; no mapper fallback required yet.

### 8b — Plugin fallback assets

**Changes:** `figma-plugin/utils/exporter.ts` (+ UI note).

- Export **PNG** for nodes/sections flagged by backend plan preview or heuristic pre-pass (v1: export PNG for nodes planner will need — coordinated via `planHints` in payload or post-plan re-export in v1.1).
- **SVG** where API allows; on failure → PNG + diagnostic flag.
- Register assets in `assets` map with `assetRef` (same as images).

**Note:** First integration may use **backend-only planning** on first convert; **two-pass export** (plan → re-export with asset list) is acceptable for v1 if single-pass is too heavy.

### 8c — Strategy-aware Elementor mapper

**Changes:** `backend/src/mappers/elementorMapper.js`

| Strategy | Behavior |
|----------|----------|
| `editable_elementor` | Current mapping |
| `png_fallback` | Single image widget or background container; skip non-essential children |
| `svg_fallback` | Image widget from SVG asset; PNG if SVG missing |
| `hybrid` | Editable text/buttons; fallback assets for listed child ids |
| `manual_review` | Best-effort map + `figma-manual-review` class |

### 8d — Dataset layout

```
backend/dataset/<slug>/
  figma-payload.json
  figma-screenshot.png          # from Figma export or manual
  conversion-plan.json
  elementor-output.json
  wordpress-screenshot.png      # manual or 8e automation
  quality-score.json
  human-notes.json
```

**Trigger:** opt-in flag on convert API / plugin (`saveDataset: true`, `datasetSlug`).

**Training labels (future 8f):** `sectionType`, `strategy`, `confidence`, `fallbackNeed`, `manualReviewNeed`.

### 8e — Visual QA

**Module:** `backend/src/qa/screenshotCompare.js`

- Compare Figma vs WordPress screenshots (layout/color similarity proxy → score 0–1).
- Write `quality-score.json`; surface in diagnostics.

**Acceptance gate (recommended):**

- `visualScore >= 0.80` on signed-off baselines
- No top-level **editable** section with confidence &lt; 0.5 unless strategy is fallback/manual
- Important copy remains in text/heading widgets when plan says `editable` or `hybrid`

### 8f — Local classifier (later)

- Features from complexity + confidence + pattern + flags.
- Predict **strategy** only; rules remain fallback and explainability layer.
- **Do not start** until ≥10–20 rows in `backend/dataset/`.

---

## Planner decision rules (summary)

| Situation | Strategy |
|-----------|----------|
| Simple text / heading / paragraph / button / simple image | `editable_elementor` |
| Background image + editable text | `hybrid` |
| Icon / decorative vector group | `svg_fallback` or `png_fallback` |
| Complex gradient / effects / mask / blur / rotation | `png_fallback` |
| Heavy overlap or absolute layout (untrusted flex) | `hybrid` or `png_fallback` |
| Confidence &lt; 0.5 | `manual_review` or fallback |
| Supported V1 + high confidence + low complexity | `editable_elementor` |
| Unsupported pattern + high complexity | fallback |
| Responsive frame mismatch | `manual_review` + warning |

**Modes:** `editable` (maximize widgets), `perfect_match` (maximize fallbacks), `hybrid` (default).

---

## How we move step by step

1. **Maintain 0–7** — run `npm test` in `backend/` and `npm run build` in `figma-plugin/` after changes.
2. **Implement 8a** — planner + tests + diagnostics; mapper unchanged except reading plan metadata.
3. **Implement 8b + 8c** — assets + mapper strategies (real visual win).
4. **Implement 8d** — dataset on real exports (e.g. MinimallyInvasive, Services sections).
5. **Implement 8e** — QA scores on dataset slugs.
6. **Real baselines** — `baselines/captured/real/` + dataset mirror for acceptance.
7. **8f** — only when dataset is large enough.

**First implementation command (suggested):** *“Implement Phase 8a only.”*

---

## Out of scope for “no third party”

- **Elementor** and **WordPress** are the host platform.
- **Figma Plugin API** is required to read designs.
- **Buying** SaaS conversion APIs is out of scope; **self-hosted OSS** (e.g. Playwright for QA) is allowed and does not replace owned IR + planner + rules.

---

## Related docs

| Doc | Topic |
|-----|--------|
| [docs/CONVERSION_PLANNER.md](./docs/CONVERSION_PLANNER.md) | Phase 8 spec (plan schema, integration, QA) |
| [docs/DIVERSE_CLIENT_DESIGNS.md](./docs/DIVERSE_CLIENT_DESIGNS.md) | Varied client Figma files (messiness, planner modes) |
| [docs/FALLBACK_STRATEGIES.md](./docs/FALLBACK_STRATEGIES.md) | Phase 5 flags → Phase 8 strategies |
| [docs/SUPPORTED_PATTERNS_V1.md](./docs/SUPPORTED_PATTERNS_V1.md) | In-scope patterns |
| [docs/RESPONSIVE_EXPORT.md](./docs/RESPONSIVE_EXPORT.md) | Multi-frame convention |
| [docs/RUBRIC_V1.md](./docs/RUBRIC_V1.md) | Structural rubric |
| [MAPPING_RULES.md](./MAPPING_RULES.md) | Capabilities and mapping |
