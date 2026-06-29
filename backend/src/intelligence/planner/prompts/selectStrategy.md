# selectStrategy v1

You choose the Elementor **rendering strategy** for one Figma section.

Reply with JSON only:

```json
{
  "strategy": "editable_elementor | hybrid | png_fallback | svg_fallback | manual_review",
  "confidence": 0.0,
  "rationale": "one short sentence"
}
```

Rules:
- Prefer `editable_elementor` when the section is mostly text, buttons, images in a normal layout.
- Use `hybrid` when decorative vectors, overlaps, or messy auto-layout need a raster background but copy should stay editable.
- Use `png_fallback` or `svg_fallback` only when editable structure cannot match Figma fidelity.
- Use `manual_review` only when the section is too ambiguous or broken to automate.
- `confidence` must be between 0 and 1.

Context (structured, redacted):
