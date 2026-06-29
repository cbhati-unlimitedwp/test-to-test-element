# Responsive export convention (Phase 7 v1)

Desktop-first Elementor mapping with optional **multi-frame** Figma exports.

## Frame naming

Tag top-level frames by breakpoint using names the plugin and backend recognize (case-insensitive):

| Breakpoint | Example frame names |
|------------|---------------------|
| **Desktop** | `Desktop`, `Home — Desktop`, `dt`, `web`, `lg` |
| **Tablet** | `Tablet`, `Home — Tablet`, `tab`, `ipad`, `md` |
| **Mobile** | `Mobile`, `Phone`, `mobi`, `sm` |

## How to export

1. Select **one** frame → converted as today (heuristic mobile stack hints still apply inside that frame).
2. Select **Desktop + Tablet + Mobile** siblings → backend maps **Desktop** to Elementor and merges **row → column** differences from tablet/mobile onto matching containers (same **layer names** inside each frame). Other responsive gaps remain manual.

Priority when multiple breakpoints are present: **desktop → tablet → mobile**.

## Diagnostics

- **`diagnostics.responsive.mode`**: `single` or `multi_frame_v1`
- **`diagnostics.responsive.frames`**: id, name, inferred breakpoint per root
- **`diagnostics.responsive.omittedBreakpoints`**: breakpoints not used for Elementor output

## IR

Root IR nodes may include **`breakpoint`** when the plugin sets it on export.

## Merged responsive settings (v2–v3)

When `diagnostics.responsive.mode` is `multi_frame_v1` and layer names align across frames:

| Signal | Elementor keys |
|--------|----------------|
| Row on desktop → column on sibling | `flex_direction_tablet`, `flex_direction_mobile` |
| Different `itemSpacing` on sibling (≥2px) | `gap_tablet`, `gap_mobile` |
| Different child width ratios in a desktop **row** (≥4pt) | `width_tablet`, `width_mobile` (`%` size) |

| Layer on desktop, missing on sibling (matched parent) | `hide_tablet` / `hide_mobile` = `hidden` |
| Layer only on tablet/mobile sibling (same parent name) | Injected duplicate at sibling **order index** with `hide_desktop` (+ `hide_tablet` when mobile-only) |

Diagnostics: `mergedResponsiveContainerCount`, `mergedFlexDirectionOverrideCount`, `mergedGapOverrideCount`, `mergedWidthOverrideCount`, `mergedHideOverrideCount`, `alternateOnlyInjectedCount`.

Fixtures: `multi-breakpoint-gap-input.json`, `multi-breakpoint-visibility-input.json`, `multi-breakpoint-three-frame-input.json` (desktop + tablet + mobile).

See [ROADMAP.md](../ROADMAP.md) Phase 7.
