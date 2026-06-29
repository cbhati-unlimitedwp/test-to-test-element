# IR schema v1 (`irVersion: "1.0"`)

Intermediate representation between **reconstructed Figma selection** and future **Elementor recipes**. Built by `figmaPayloadToIr()` in `backend/src/ir/figmaPayloadToIr.js`. **Parity pass:** mirrors tree shape and inferred roles; it does **not** replace `elementorMapper` yet.

## Top-level document

| Field | Type | Meaning |
|-------|------|---------|
| `irVersion` | string | Schema version; currently **`"1.0"`**. Bump when fields or semantics change. |
| `roots` | array | One entry per root node in the selection (post-reconstruction). |
| `stats` | object | `rootCount`, `totalNodes` (IR nodes including descendants). |

## Node object

| Field | Type | Meaning |
|-------|------|---------|
| `id` | string | Stable id from Figma export (`node.id`). |
| `kind` | string | **`stack`**, **`row`**, **`region`**, **`text`**, **`image`**, **`video`**, **`button`**. |
| `pattern` | object | Inferred layout pattern for this node (same source as Elementor `inferPattern`); see **Pattern object** below. |
| `recipe` | object | Elementor layout recipe for this node (`{ id }`); from `patternRecipes.js` — same table the mapper uses. |
| `confidence` | object | Subtree fidelity estimate: **`score`** (0–1), **`band`** (`high` \| `medium` \| `low`), optional **`flags`**, **`fallback`** (`needs_manual` when low). See `confidenceScoring.js`. |
| `breakpoint` | string? | On **roots** only when Phase 7 convention applies: `desktop` \| `tablet` \| `mobile`. |
| `supportedV1` | string[] | Stable Phase 0 pattern ids for this node (union of **infer-pattern → doc** mapping and structural kinds); see **Supported v1 ids** below. Empty when no tag applies. |
| `source` | object | Traceability: `figmaType`, `type`, `role`, `semanticRole`, `componentGuess` (from `detectComponent`). |
| `layout` | object | `mode`: `flex` \| `absolute` \| `unknown`; `flexDirection`: `row` \| `column` \| null; `bounds`; `zIndex` (from `raw.geometry.zIndex` when present). |
| `textVariant` | string? | For `kind === "text"`: **`heading`** or **`body`**. |
| `regionFlavor` | string? | For `kind === "region"`: e.g. **`background-image`** when that component wins. |
| `textPreview` | string? | Truncated copy for `text` nodes (max 500 chars). |
| `children` | array | Nested IR nodes (empty for leaves). |

## Kind rules (v1)

- **`detectComponent`** drives leaf kinds (`button`, `image`, `video`, `heading`→`text`+variant, `text`→`text`+body).
- **Containers:** `layout === "vertical"` → `stack`; `horizontal` → `row`; else **`region`**. `background-image` → **`region`** + `regionFlavor`.
- **`overlay`** is reserved for a later phase (absolute stacking hints may appear in `layout.mode` first).

## Pattern object (`pattern`)

Aligned with `inferPattern()` in `backend/src/utils/patternMatcher.js` (shared with `elementorMapper`). Stored on **every** IR node; leaves typically show `kind: "generic"`.

| Field | Type | Meaning |
|-------|------|---------|
| `kind` | string | e.g. **`generic`**, **`single_heading_row`**, **`header_mixed_row`**, **`media_text_split`**, **`simple_faq`**, **`repeated_cards_row`**, **`logo_strip`**, **`text_list_column`**, **`equal_columns_row`**, **`stacked_sections`**, **`text_cluster`**. |
| `mediaIndex` | number? | For **`media_text_split`**: child index of the media side. |
| `textIndex` | number? | For **`media_text_split`**: child index of the text stack. |
| `repeatedCount` | number? | For row/column repeat patterns when applicable. **`logo_strip`** also counts images discovered via **single-child wrappers** (matches post-reconstruct column groups). |

Heavy fields from `inferPattern` (`roleCounts`, `childComponents`, pixel sizes) are **not** duplicated on IR nodes; read them from the mapper path if needed later.

## Supported v1 ids (`supportedV1`)

Stable snake_case ids aligned with [SUPPORTED_PATTERNS_V1.md](./SUPPORTED_PATTERNS_V1.md). Source table: `backend/src/ir/patternTaxonomy.js` (`INFER_KIND_TO_SUPPORTED_V1` plus structural rules for buttons / images / video / background-image regions).

| Id | Typical source |
|----|----------------|
| `hero_split` | `pattern.kind === "media_text_split"` |
| `card_grid` | `repeated_cards_row`, `logo_strip` |
| `footer_columns` | `equal_columns_row` |
| `stacked_sections` | `stacked_sections` (≥2 section children, vertical column, `itemSpacing` ≥ 40) |
| `text_stack` | `text_cluster`, `text_list_column` |
| `simple_faq` | `simple_faq` (vertical column with two+ adjacent heading→text pairs, no media) |
| `header_row` | `single_heading_row`, **`header_mixed_row`** (horizontal: logo + two text links or text + CTA; see `inferMixedHeaderRow`) |
| `buttons` | IR `kind === "button"` |
| `images_and_video` | IR `kind` is `image` or `video`, or `regionFlavor === "background-image"` |

## Diagnostics

- **Full** `diagnosticsMode`: full `ir` tree under `diagnostics.ir`.
- **Compact**: `diagnostics.ir` contains `irVersion`, `stats`, **`kindCounts`**, **`patternCounts`**, **`supportedV1Counts`**, **`recipeCounts`**, and **`confidenceBandCounts`** (no `roots`). **`diagnostics.confidence`** holds band counts and low-confidence root ids (no `lowConfidenceNodes` list).

## Recipe ids (`recipe.id`)

Defined in `backend/src/ir/patternRecipes.js`. Examples: **`header_centered_title`**, **`header_mixed_row`**, **`hero_media_text_split`**, **`card_row_equal`**, **`logo_strip_row`**, **`footer_equal_columns`**, **`flex_default`** (fallback).

See [ROADMAP.md](../ROADMAP.md) Phase 2 and [MAPPING_RULES.md](../MAPPING_RULES.md).
