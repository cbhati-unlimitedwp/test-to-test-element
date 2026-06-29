# Supported patterns v1 (Phase 0 scope)

Designs that **fit these patterns** are the primary target for the **~80% fidelity** roadmap. Anything else is **best effort**: the pipeline still runs, but structure and styling may need more manual work in Elementor.

## In scope (v1)

| Pattern | Stable id (IR `supportedV1`) | Description | Notes |
|---------|------------------------------|-------------|-------|
| **Stacked sections** | `stacked_sections` | Vertical list of frames/sections (hero, content blocks, footer) | IR: `stacked_sections`; fixture `stacked-sections-input.json` |
| **Header row** | `header_row` | Logo / nav links / CTA in a horizontal row | IR: `single_heading_row` (`simple-heading-input.json`) or `header_mixed_row` (`header-mixed-row-input.json`) |
| **Hero split** | `hero_split` | Two-column or “media + text” hero (image or background + copy + button) | IR: `media_text_split`; fixture `hero-media-text-split-input.json` |
| **Card grid** | `card_grid` | Repeating cards in a row or wrap row | IR: `repeated_cards_row`, `logo_strip`; fixtures `card-grid-row-input.json`, `logo-strip-row-input.json` |
| **Text stack** | `text_stack` | Heading + paragraph + optional list | IR: `text_cluster`, `text_list_column`; fixtures `stacked-content-input.json`, `text-list-column-input.json` |
| **Simple FAQ** | `simple_faq` | Repeated heading + body pairs or short accordions-as-text | IR: `simple_faq`; fixture `simple-faq-input.json`; true accordion widget mapping is future work |
| **Footer columns** | `footer_columns` | Multi-column link groups | IR: `equal_columns_row`; fixture `equal-footer-input.json` |
| **Buttons** | `buttons` | Named or shaped CTA frames with text | IR structural `kind === "button"`; see `header-mixed-row-input.json` (CTA) |
| **Images & video** | `images_and_video` | Raster fills, image nodes, video fills | IR `image` / `video` / `background-image` region; fixtures `hero-media-text-split-input.json`, `logo-strip-row-input.json`, **`video-layer-input.json`**; asset registry + hydration |

Mapping logic: `backend/src/ir/patternTaxonomy.js`. IR fields: [IR_SCHEMA.md](./IR_SCHEMA.md).

## Out of scope for v1 (best effort + flagged in diagnostics)

- **Multi-breakpoint** sibling frames (Desktop / Tablet / Mobile) are merged into responsive flex and visibility where layer names match; complex unmatched structures still need manual Elementor tweaks — see [RESPONSIVE_EXPORT.md](./RESPONSIVE_EXPORT.md)
- **Complex vector illustrations** as editable shapes in Elementor
- **Advanced animation** and **scroll interactions**
- **CMS dynamic fields** (posts, products) — static export only
- **Third-party Figma widgets** that do not resolve to normal layers

## How we extend the list

Add a row here and add **one fixture + tests** per new pattern before calling it “supported” for fidelity scoring.

See [ROADMAP.md](../ROADMAP.md) for phased work after Phase 0.
