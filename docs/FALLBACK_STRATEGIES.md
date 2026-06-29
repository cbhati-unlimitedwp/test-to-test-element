# Fallback strategies (Phase 5)

## Confidence bands

Each IR subtree gets `confidence.score` (0–1) and `confidence.band` (`high` | `medium` | `low`).

## Low-confidence fallbacks

When `band === "low"`, the converter sets `confidence.fallback`:

| Value | Meaning |
|-------|---------|
| `needs_manual` | Low confidence but still reasonable to edit as flex/widgets in Elementor. |
| `raster_slice_candidate` | Structural risk — absolute children, unsupported patterns, complex paint, or large inferred generic groups. Prefer a raster export or manual rebuild instead of trusting flex mapping. |

Trigger flags are defined in `backend/src/ir/rasterSliceFallback.js`.

## Elementor output

Containers for `raster_slice_candidate` nodes receive CSS class `figma-raster-slice-candidate` so theme/CSS or QA can target them.

Import meta (`figmaImport.fallback`) includes `rasterSliceCandidateRootCount` and `rasterSliceCandidateCount` when any candidates exist.

## Diagnostics

- `diagnostics.confidence.rasterSliceCandidateRootCount`
- Warning: `N section(s) flagged raster_slice_candidate — consider replacing with a raster export...`
- Figma plugin summary: `N section(s) suggest raster export`

## Phase 8 (planned)

Phase 5 flags are upgraded by the **conversion planner** into executable strategies (`png_fallback`, `hybrid`, etc.) with real assets from the plugin. See [CONVERSION_PLANNER.md](./CONVERSION_PLANNER.md) and [ROADMAP.md](../ROADMAP.md) Phase 8.

## Future (before Phase 8c ships)

Opt-in replacement of flagged subtrees with plugin-exported PNG slices (flags exist today; mapper replacement is Phase 8c).
