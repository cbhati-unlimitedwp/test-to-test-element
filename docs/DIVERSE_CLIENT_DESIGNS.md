# Diverse client Figma files

Clients use different naming, hierarchy, and auto-layout habits. The converter is built to **not** depend on one template.

## What we use (client-agnostic)

| Signal | Source |
|--------|--------|
| Layout direction | Figma auto-layout **or** geometry / constraints (`reconstructSelection`) |
| Widget roles | Score-based semantics (`componentRules`) — names are a **weak** hint only |
| Section strategy | IR confidence + **complexity** + **design messiness** + planner mode |
| Visual parity | PNG/SVG fallbacks when flex/widgets would lie |

## Planner modes (Figma plugin)

- **Hybrid (default)** — best for mixed client files: editable text where safe, raster where not.
- **Editable** — more widgets; use only when the file is clean auto-layout.
- **Perfect match** — more fallbacks; use for marketing comps with heavy effects/vectors.

## Messiness score

`scoreDesignMessiness()` (backend) raises hybrid/png/manual_review when:

- No Figma auto-layout on a busy frame
- Many absolute or overlapping children
- Generic pattern / unsupported V1
- Low IR confidence

This is exposed on `diagnostics.meta.designMessiness` after convert.

## Your acceptance workflow

1. Export **full fidelity** (Fast mode off).
2. Use **Hybrid** unless you know the file is simple.
3. Enable **Save dataset** + slug per client page.
4. Compare `npm run qa-dataset` when both screenshots exist.
5. Add real pairs under `baselines/captured/real/` for regressions (per client slug).

See [ROADMAP.md](../ROADMAP.md) and [CONVERSION_PLANNER.md](./CONVERSION_PLANNER.md).

## One-time setup (no git required)

```bash
cd backend
npm run bootstrap-reference-data
npm run prepare-reference-qa
npm run validate-qa-acceptance
npm run train-classifier
npm run setup-playwright
```

Replace `reference-*` rows with real client exports:

```bash
npm run capture-real-baseline -- --slug client-acme-home --payload path/to/export.json --dataset
```
