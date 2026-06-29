# Real Figma baselines (Phase 0)

Store team-approved captures here:

- `<slug>-payload.json` — plugin export (full profile)
- `<slug>-elementor-response.json` — backend convert response
- `acceptance-manifest.json` — slugs for QA gate (`npm run validate-qa-acceptance`)

## Capture from a real Figma export

```bash
cd backend
npm run capture-real-baseline -- --slug client-acme-home --payload ../exports/latest-export.json --dataset
```

`--dataset` also writes `backend/dataset/<slug>/` (payload, plan, Elementor JSON, Figma screenshot).

Add `wordpress-screenshot.png` to the dataset folder (or enable auto WP screenshot + Playwright), then:

```bash
npm run qa-dataset -- --slug client-acme-home
npm run validate-qa-acceptance
```

## Bootstrap reference rows (until real client files are added)

```bash
cd backend
npm run bootstrap-reference-data
npm run validate-real-baselines
```

This creates `reference-*` pairs and dataset folders from representative fixtures. **Replace** those with true client exports when ready.

See [docs/BASELINE_CAPTURE.md](../../docs/BASELINE_CAPTURE.md) and [docs/DIVERSE_CLIENT_DESIGNS.md](../../docs/DIVERSE_CLIENT_DESIGNS.md).
