# Baseline capture (Phase 0 regression set)

Use this so the team can compare **before/after** when changing the converter and stay aligned on the **~80%** goal.

## What to store (per design)

For each of **2–3** reference Figma files (one **simple**, one **complex** landing page, optional third “stress” file):

1. **Figma export payload** — JSON from the plugin after **Export Selection** (full fidelity: **Fast mode unchecked**). The payload includes **`exportProfile`** (`"full"` or `"fast"`) and **`capabilities`**. Save as:
   - `baselines/captured/<slug>-payload.json`
2. **Backend conversion output** — full `POST /convert` response (or at least `elementorDocument` + `diagnostics`). Save as:
   - `baselines/captured/<slug>-elementor-response.json`

Optional: screenshot of Figma frame + Elementor canvas for human diff.

## How to capture

1. Open the Figma file; select the **top-level frame** (or the section you standardize on).
2. Run the plugin; confirm **Fast mode** is **off**.
3. Export; copy the JSON from the result panel **or** save from your backend if the plugin posts there first.
4. Call your backend convert endpoint with the same payload; save the JSON response.

Naming examples:

- `baselines/captured/marketing-landing-simple-payload.json`
- `baselines/captured/marketing-landing-simple-elementor-response.json`

## Until real files are added

**Synthetic baselines** already exist as backend test fixtures under `backend/tests/fixtures/` and golden projections under `backend/tests/golden/`. Treat those as the **minimum** regression set; add real captures when ready.

Regenerate synthetic Elementor responses from all `*-input.json` fixtures:

```bash
cd backend
node scripts/snapshot-fixtures.mjs
```

Outputs land in `baselines/captured/synthetic/` with an `index.json` manifest and per-fixture `*-fingerprint.json` files (safe to commit; no secrets). CI runs `syntheticBaselines.test.js` to detect regressions; after intentional converter changes, run `npm run snapshot-baselines` in `backend/` and commit updated fingerprints.

## `baselines/captured/real/` (structural smoke)

Pairs named `<slug>-payload.json` and `<slug>-elementor-response.json` are checked by `npm run validate-real-baselines` (lightweight JSON shape checks). To seed three pairs from existing test fixtures (not a substitute for real Figma exports, but useful in CI):

```bash
cd backend
npm run bootstrap-reference-data
npm run validate-real-baselines
```

Capture a **true** client export (plugin JSON file):

```bash
npm run capture-real-baseline -- --slug client-acme-home --payload path/to/export.json --dataset
```

Visual QA gate (when both screenshots exist under `backend/dataset/<slug>/`):

```bash
npm run validate-qa-acceptance
```

Reference fixture rows in `acceptance-manifest.json` may set `acceptPlaceholderScreenshots: true` (CI only). **Client slugs must not** — both PNGs need width and height ≥ 100px or the gate fails even when `visualScore` is 1.0.

## Real client acceptance (visual proof)

Use this after architecture work is done — not more planner/mapper changes until one real page passes:

1. In Figma: **Full mode** (Fast off), planner **Hybrid**, export selection.
2. Import to WordPress (plugin or `POST /convert` + publish).
3. Capture **full-size** Figma frame PNG (plugin export) and WordPress front screenshot (`FIGMA_AUTO_WP_SCREENSHOT=1` + `npm run setup-playwright`, or manual PNG).
4. Save dataset: `npm run capture-real-baseline -- --slug client-acme-home --payload path/to/export.json --dataset`
5. Confirm files are not ~70 bytes: `figma-screenshot.png` and `wordpress-screenshot.png` under `backend/dataset/client-acme-home/`.
6. Run: `npm run qa-dataset -- --slug client-acme-home` then `npm run validate-qa-acceptance`.
7. Trust `quality-score.json` only when `trustworthyVisualScore` is true and `details.figmaSize` / `wordpressSize` match your frame (e.g. 1440×900), not `1×1`.

Target **3–5** such slugs under `baselines/captured/real/` (without `acceptPlaceholderScreenshots`). Keep `reference-*` rows for structural CI only.

## Exit checklist (Phase 0)

- [ ] Simple real file: payload + response stored (or explicitly deferred with date)
- [ ] Complex real file: payload + response stored (or deferred)
- [ ] Team knows where `baselines/captured/` lives and naming convention

Do **not** commit secrets, WordPress passwords, or customer-private designs without policy review. Redact if needed.

See also [PAYLOAD_LIMITS.md](./PAYLOAD_LIMITS.md) for size and profile trade-offs. Automated structural scoring: [RUBRIC_V1.md](./RUBRIC_V1.md). Kit comparison worksheet: [baselines/captured/kit-delta-template.md](../baselines/captured/kit-delta-template.md).
