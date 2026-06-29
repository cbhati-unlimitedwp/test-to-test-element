# API & schema contracts

Versioned contracts between Figma plugin export, backend IR/planner, and WordPress import.

## Plugin export payload (`contractVersion`)

| Version | Status | Notes |
|---------|--------|-------|
| `1.0` | Legacy | Basic selection export |
| `2.0` | Current | Capabilities array, design tokens, responsive frames |

Optional Phase 9 fields:

```json
{
  "assetStrategy": "upload",
  "tokenStrategy": "global"
}
```

### `assetStrategy`

| Value | Behavior |
|-------|----------|
| `upload` | Upload selection images to WP media (default) |
| `inline` | Keep base64 in document; skip selection media upload |
| `fallback_only` | Skip selection uploads; inline data URIs still upload for hybrid backgrounds |
| `skip_decorative` | Skip icon/small decorative assets |

### `tokenStrategy`

| Value | Behavior |
|-------|----------|
| `global` | Page CSS variables + optional kit globals on import |
| `page_only` | Page `page_settings.custom_css` only |
| `preview` | Return `kitGlobalsPreview` in diagnostics; no WP kit write |
| `skip` | No token CSS or kit patch |

## Conversion plan (`version: "1.0"`)

Per-section fields (Phase 9):

- `support`: `supported` | `hybrid` | `manual_review` | `unsupported`
- `supportReason`: human-readable explanation
- `componentCapability`: `{ coverage, notes }`
- `widgetPlan`, `layoutPlan`, `responsivePlan`, `pageSectionType`, …

Plan-level:

- `supportSummary`: counts by support level

## `/convert` response (Phase 9)

Top-level additions:

```json
{
  "manualReviewContract": {
    "version": "1.0",
    "requiresAttention": 2,
    "counts": { "supported": 3, "hybrid": 2, "manual_review": 1 },
    "lowConfidenceSections": [],
    "fallbackHeavySections": [],
    "hybridSections": [],
    "manualAdjustmentSections": [],
    "unsupportedSections": [],
    "sections": []
  },
  "exportStrategies": {
    "assetStrategy": "upload",
    "tokenStrategy": "global",
    "applyKitGlobals": true
  }
}
```

## Breaking change policy

- Bump `contractVersion` for plugin export shape changes.
- Bump conversion plan `version` when required plan fields change.
- Bump `manualReviewContract.version` when plugin UI contract changes.
