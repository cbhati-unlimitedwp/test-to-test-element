# Recommended Elementor kit (Phase 6)

Imports from this converter set **per-widget typography** and **container flex** from Figma. A neutral or heavily themed Elementor **Site Settings** kit can still shift spacing, global colors, and default fonts. Use this checklist so acceptance tests match the roadmap **~80% desktop** target.

## Site Settings → Layout

| Setting | Recommendation | Why |
|---------|----------------|-----|
| **Content width** | **1200px** (or your Figma desktop frame width) | Reduces mismatch when containers use `content_width: full` inside a narrow kit. |
| **Widgets spacing** | **20px** default, or match your design system | Affects nested widget gaps not overridden by Figma `itemSpacing`. |
| **Page title selector** | Leave default | Does not affect imported pages when title is hidden in template. |

## Site Settings → Typography

| Setting | Recommendation | Why |
|---------|----------------|-----|
| **Primary / secondary font** | Match Figma **body** family, or **inherit** | Heading widgets set `typography_font_family` from export; globals still affect widgets without custom typography. |
| **Body & heading scales** | Disable aggressive global size overrides during QA | Compare import on a **duplicate kit** labeled “Figma import QA”. |

## Site Settings → Colors

| Setting | Recommendation | Why |
|---------|----------------|-----|
| **Primary / text** | Align with Figma text colors, or neutral grays | Text widgets set `title_color` / `text_color` when exported; links and theme CSS may still apply. |

## After import

1. Open **Site Settings** side-by-side with the Figma file.
2. In WP admin, open the page → **Figma import QA** sidebar (band counts + low-confidence Figma layer ids). A **warning admin notice** appears when top-level sections need review.
3. Post meta **`_figma_elementor_import`** (JSON) mirrors the same **`confidence`** snapshot for automation or REST.
4. Sections flagged **low** in the plugin summary or meta should be checked first in the Elementor editor (flex direction, column widths, absolute children).

## Measuring kit delta

1. Import the same JSON twice: once on a **stock Hello Elementor** kit, once on this recommended kit.
2. Note differences in default section padding, heading size, and button styles.
3. Record the delta in your baseline notes ([BASELINE_CAPTURE.md](./BASELINE_CAPTURE.md)).

Exported **design tokens** are listed in `figmaImport.designTokens` and the plugin payload — see [DESIGN_TOKENS.md](./DESIGN_TOKENS.md). Use them to set Site Settings; auto-apply to Elementor globals is a future sub-phase.
