# Figma -> Elementor Mapping Rules

Small reference for how design properties flow through this project.

## Roadmap, fidelity target, and scope

- **Converter roadmap and phases:** [ROADMAP.md](./ROADMAP.md) (goal: **~80%+** fidelity on supported patterns, fully owned stack).
- **Supported layout/content patterns (v1):** [docs/SUPPORTED_PATTERNS_V1.md](./docs/SUPPORTED_PATTERNS_V1.md).
- **Intermediate representation (IR v1):** [docs/IR_SCHEMA.md](./docs/IR_SCHEMA.md) — **`pattern`**, **`recipe`**, **`confidence`** (`confidenceScoring.js`), **`supportedV1`**, compact counts; **`diagnostics.confidence`** and Elementor **`figmaImport.confidence`** for QA.
- **How to save regression baselines:** [docs/BASELINE_CAPTURE.md](./docs/BASELINE_CAPTURE.md).
- **Recommended Elementor kit (theme alignment):** [docs/ELEMENTOR_KIT.md](./docs/ELEMENTOR_KIT.md).
- **Responsive multi-frame export:** [docs/RESPONSIVE_EXPORT.md](./docs/RESPONSIVE_EXPORT.md).
- **Payload size / export profiles:** [docs/PAYLOAD_LIMITS.md](./docs/PAYLOAD_LIMITS.md).

## Export payload: `capabilities` (plugin → backend)

The plugin sends a `capabilities` array on the export payload. **`contractVersion`** should be **`2.0`** for this contract.

### Full fidelity (default in the plugin UI: Fast mode **off**)

The plugin also sends **`exportProfile`: `"full"`** on the payload (alongside the capability list) so the backend can correlate behavior if needed.

Includes:

| Capability | Unlocks |
|------------|---------|
| `raw-geometry` | Extra geometry signals for reconstruction |
| `raw-layout` | Auto-layout metadata (`layoutMode`, positioning, sizing, wrap) |
| `raw-appearance` | Opacity, blend mode, etc. |
| `raw-paint-effects-v1` | Serialized fills/strokes/effects for diagnostics and border/shadow fidelity paths |
| `raw-text-runs` | Per-run text styles and list-like structure in `raw.text.runs` |
| `raw-component-metadata` | Component/instance metadata where present |
| `asset-registry-v1` | Deduplicated images via `assetRef` + `assets` map |

### Fast mode (optional: Fast mode **on**)

The plugin sends **`exportProfile`: `"fast"`** and omits **`raw-paint-effects-v1`** and **`raw-text-runs`**. Smaller payload, but the backend will warn about reduced fidelity for **paint-effects** and **rich-text-runs**.

## Ownership by Layer

- `figma-plugin`: extract and send data (raw geometry, style, hierarchy, images, auto-layout metadata).
- `backend`: infer structure and map to Elementor JSON (main logic lives here).
- `wordpress-plugin`: validate and store Elementor JSON in WordPress/Elementor meta.

## Core Mapping Rules

- **Frame/Group/Component/Instance** -> Elementor `container`
  - `settings.flex_direction` from resolved layout direction (`row`/`column`)
  - `settings.gap` from item spacing when enabled by backend rule
  - `settings.padding` from Figma padding object
- **Text (heading-like)** -> Elementor `widgetType: "heading"`
  - `settings.title` from text content
  - `settings.align` from text alignment
  - typography values from font style/size/weight/line-height/letter-spacing
- **Text (body-like)** -> Elementor `widgetType: "text-editor"`
  - `settings.editor` from sanitized rich text output
  - typography and color mapped from text styles
- **Image / image-fill node** -> Elementor `widgetType: "image"` (or background image container by rule)
  - image data exported as base64 and assigned to `settings.image.url`
- **Button-like group** -> Elementor `widgetType: "button"`
  - text from node text or text child
  - visual style from background/text/font/radius/padding

## Alignment Mapping (Important)

Auto-layout alignment from Figma should drive container alignment in Elementor.

- Figma `primaryAxisAlignItems`:
  - `MIN` -> `justify_content: "flex-start"`
  - `CENTER` -> `justify_content: "center"`
  - `MAX` -> `justify_content: "flex-end"`
  - `SPACE_BETWEEN` -> `justify_content: "space-between"`
- Figma `counterAxisAlignItems`:
  - `MIN` -> `align_items: "flex-start"`
  - `CENTER` -> `align_items: "center"`
  - `MAX` -> `align_items: "flex-end"`

Current flow:

- Plugin exports `styles.primaryAxisAlignItems` and `styles.counterAxisAlignItems`.
- Backend uses those fields in layout/alignment resolution.
- Fallback geometric centering logic is used when metadata is missing.

## Spacing and Size Rules

### Phase 3 layout fidelity (v1)

- **Z-index:** `raw.geometry.zIndex` on nodes exported with geometry is applied to **absolute** children as Elementor `settings.z_index` (clamped to Elementor’s range). See `backend/src/utils/layoutSizing.js` (`readFigmaZIndex`, `buildAbsolutePositionSettings`).
- **Gap:** `settings.gap` is set when the parent is **flex** with **two or more** children and either **`layout.itemSpacing`** or inferred **`layout.gap`** is positive (`shouldUseElementorGap` in `backend/src/mappers/elementorMapper.js`).
- **Column images:** in vertical stacks (column direction, flex or block), **image** widgets can get **`max_width` in px** from the child frame width so images do not always stretch to 100% (`applyColumnImageIntrinsicMaxWidth` in `elementorMapper.js`; skipped when sizing heuristics apply).

- Prefer container `padding` + `gap` over per-widget margins where possible.
- For row layouts, child widths are normalized to percentages in backend.
- Image widgets in row layouts also receive percentage `width` and `max_width`.
- Very large root containers avoid forced fixed widths/heights when rule says full-width behavior.

## Rule Design Principles

- Keep plugin simple: export facts, avoid smart guessing.
- Keep backend deterministic: all inference/mapping rules in one place.
- Add new mapping rules in backend first; plugin changes only if data is missing.
- Preserve backward compatibility in Elementor JSON keys whenever possible.

## Quick Checklist for New Mapping Changes

- Confirm source property exists in plugin export JSON.
- Add or update backend mapping rule.
- Test at least:
  - one auto-layout frame
  - one non-auto-layout frame
  - one mixed image+text section
- Verify generated Elementor structure in editor panel (`justify_content`, `align_items`, `flex_direction`, widths).
