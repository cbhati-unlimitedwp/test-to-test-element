# Design tokens export (Phase 6 v2)

Optional **`designTokens`** on the Figma export payload and on **`figmaImport`** after conversion.

## Payload shape

```json
{
  "capabilities": ["design-tokens-v1", "..."],
  "designTokens": {
    "version": "1.0",
    "colors": [{ "id": "color-1", "hex": "#111111", "roles": ["text"] }],
    "typography": [{ "id": "type-1", "fontFamily": "Inter", "fontSize": 24, "fontWeight": 700 }]
  }
}
```

## How tokens are built

1. **Plugin** (`designTokens.ts`) scans the exported selection for `textColor`, `backgroundColor`, and font styles; dedupes by value.
2. **Backend** re-derives from the reconstructed desktop tree if the payload omits tokens; **`mergeDesignTokens`** prefers an explicit payload when present.
3. **WordPress** stores a compact summary on **`_figma_elementor_import`** (`colorCount`, `typographyCount`) for the Figma import QA meta box.

## Applying in Elementor

On convert, tokens are written to the page **`page_settings.custom_css`** block as `:root { --figma-* }` CSS variables (Phase 6 v3). Use them in custom CSS or copy values into [ELEMENTOR_KIT.md](./ELEMENTOR_KIT.md) Site Settings.

### Kit globals patch (Phase 6 v4)

The converter also builds **`figmaImport.kitGlobalsPatch`** — Elementor kit repeater rows (`custom_colors`, `custom_typography`) with stable ids prefixed `figma_`.

To merge into the active Site Settings kit on import:

```http
POST /wp-json/figma-elementor/v1/import
{
  "applyKitTokens": true,
  "document": { ... }
}
```

Upserts by `_id` only for `figma_*` rows; existing kit colors are preserved. Response includes `kitGlobals: { applied, colorCount, typographyCount }`.

## Capability

`design-tokens-v1` is included in full and fast export capability lists from the plugin.
