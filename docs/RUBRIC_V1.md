# Conversion rubric v1 (Phase 0)

Maps the roadmap **~80%** table to checks we can run in CI today. Full visual parity still needs human review on real Figma files.

## Automated checks (`evaluateConversionRubric`)

| Roadmap area | Rubric signal |
|--------------|----------------|
| **Structure** | `document.content`, sanity validation, `minNodeCount`, optional `rootPatternKind` |
| **Text / widgets** | `minWidgetCount` (headings, text-editor, etc. present) |
| **Honest gaps** | `confidence.bands`, `figmaImport` meta on document |
| **Responsive** | `responsive.mode` when multi-frame payload (`multi_frame_v1`) |

Run via `backend/tests/conversionRubric.test.js`. Every `convertSelectionToElementor` response includes **`diagnostics.rubric`** (`pass`, `score`, `maxScore`); the Figma plugin summary shows rubric pass/review.

## Manual checklist (real Figma baselines)

When capturing [BASELINE_CAPTURE.md](./BASELINE_CAPTURE.md) files, score each import 0–1 per row:

| Check | Pass when |
|-------|-----------|
| Section hierarchy | Major frames → containers, not one flattened image |
| Hero / header | Logo, nav, CTA land in plausible flex rows |
| Typography | Heading vs body size/weight roughly match Figma |
| Desktop layout | Row/column direction, gap, major column widths |
| Responsive (if multi-frame) | Mobile stack / hide rules match sibling frames |
| Low-confidence areas | Plugin + WP meta flag sections for manual edit |

Record scores in baseline notes. Target **≥80%** average on the manual rows for “exit” on a given template.

## Kit delta (Phase 6)

Compare stock Hello Elementor vs [ELEMENTOR_KIT.md](./ELEMENTOR_KIT.md) recommended settings on the **same** JSON. Note global font/size/padding drift — not covered by this rubric.
