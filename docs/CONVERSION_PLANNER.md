# Conversion planner (Phase 8)

Local **decision layer** between IR/confidence analysis and Elementor mapping. Plans **how** to convert each section; does **not** generate Elementor JSON.

See [ROADMAP.md](../ROADMAP.md) for phase order (8a → 8f).

---

## Pipeline position

```
reconstructSelection
  → figmaPayloadToIr + confidence + mapping/paint/asset diagnostics
  → decisionPlanner({ mode, ...inputs })
  → buildElementorPage(selection, { conversionPlan })
  → WordPress import (+ optional QA / dataset)
```

---

## Plan schema (v1.0)

```json
{
  "version": "1.0",
  "mode": "hybrid",
  "pageId": "figma_export",
  "summary": {
    "editableCount": 0,
    "svgFallbackCount": 0,
    "pngFallbackCount": 0,
    "hybridCount": 0,
    "manualReviewCount": 0
  },
  "sections": [
    {
      "sourceNodeId": "91:323",
      "elementorElementId": "<sha1-16 of sourceNodeId>",
      "name": "MinimallyInvasive",
      "sectionType": "hero_split",
      "strategy": "hybrid",
      "confidence": 0.88,
      "complexity": {
        "hasVectors": true,
        "hasGradient": false,
        "hasEffects": true,
        "hasOverlap": false,
        "hasMask": false,
        "hasAbsoluteChildren": false
      },
      "fallbackAssetRef": null,
      "fallbackFormat": null,
      "preserveEditableChildIds": ["91:329"],
      "reason": "Text and button editable; decorative vectors use fallback.",
      "children": []
    }
  ],
  "warnings": []
}
```

**Modes:** `editable` | `perfect_match` | `hybrid` (default).

**Strategies:** `editable_elementor` | `svg_fallback` | `png_fallback` | `hybrid` | `manual_review`.

---

## Modules

| File | Role |
|------|------|
| `backend/src/planner/conversionPlanSchema.js` | Validate/normalize plan |
| `backend/src/planner/complexityScoring.js` | Per-node complexity flags |
| `backend/src/planner/decisionPlanner.js` | Rule engine → plan |
| `backend/src/planner/strategyClassifier.js` | k-NN strategy assist (Phase 8f) |
| `backend/src/planner/trainStrategyClassifier.js` | Train from dataset + fixtures |
| `backend/src/qa/screenshotCompare.js` | Visual score 0–1 (Phase 8e) |

---

## Integration points

| File | Change |
|------|--------|
| `figmaTransformService.js` | Build plan after IR; pass to mapper; attach to `diagnostics.conversionPlan` and `figmaImport.conversionPlan` |
| `elementorMapper.js` | Honor `strategy` per planned node id |
| `figma-plugin/utils/fallbackExport.ts` | Fallback PNG assets (`fallback_*` keys, Full export) |
| `backend/src/mappers/elementorMapper.js` | Strategy-aware mapping (Phase 8c) |
| `wordpressService.js` | No change required if fallbacks are image widgets |
| `figma-elementor-importer.php` | Optional: store plan summary + `qualityScore` in import meta |

---

## Relation to Phase 5

| `confidence.fallback` | Planner strategy |
|---------------------|------------------|
| (none) + high band | `editable_elementor` |
| `needs_manual` | `manual_review` |
| `raster_slice_candidate` | `png_fallback` or `hybrid` |

Planner **reads** confidence; mapper **executes** strategy.

---

## Dataset (Phase 8d)

```
backend/dataset/<slug>/
  figma-payload.json
  figma-screenshot.png
  conversion-plan.json
  elementor-output.json
  wordpress-screenshot.png
  quality-score.json
  human-notes.json
```

Enable with convert flag `saveDataset: true` and `datasetSlug`.

---

## Strategy classifier (Phase 8f)

**Train** (fixtures bootstrap + any `backend/dataset/<slug>/conversion-plan.json` labels):

```bash
cd backend
npm run train-classifier
```

Writes `backend/dataset/classifier-model.json` (k-NN, 20 features).

**Use** on convert: `useClassifier: true` in payload (plugin checkbox). Rules run first; classifier may override when confident (e.g. lift `manual_review` → `hybrid`). Plan sections include optional `classifier: { strategy, confidence }`.

**Improve labels:** edit `conversion-plan.json` in a dataset slug after human review, then re-run `npm run train-classifier`.

---

## Acceptance (Phase 8e)

- `quality-score.json` → `visualScore` in **[0, 1]**
- Target **≥ 0.80** on approved slugs
- Editable copy preserved when plan strategy is `editable_elementor` or `hybrid` with `preserveEditableChildIds`

---

## Implementation order

1. **8a** — schema + complexity + planner + wire + tests (no mapper fallback yet)
2. **8b** — plugin assets ✅
3. **8c** — mapper strategies ✅
4. **8d** — dataset writer ✅
5. **8e** — screenshot compare ✅
6. **8f** — classifier ✅ (`npm run train-classifier`, then `useClassifier: true` on convert)
