# Plugin readiness checklist (80% → 100%)

This file maps **every remaining acceptance point** to a single, runnable command. Engineering phases 0–8 are already complete in the repo; what is left is **validation on real designs**.

- `[ ]` = not yet proven on a real client file.
- All commands run from `backend/` unless noted.

---

## Quick-start (one slug, end-to-end)

When you have a real Figma plugin export JSON and either a WordPress URL or a WordPress PNG:

```bash
cd backend
npm run run-real-slug -- \
  --slug client-acme-home \
  --payload ../exports/acme-home.json \
  --wp-url https://staging.acme.test/home \
  --threshold 0.8
```

What this single command does:

1. Loads the real Figma payload.
2. Runs the converter (planner + mapper).
3. Captures the WordPress page screenshot via Playwright (or uses `--wp-screenshot ./file.png`).
4. Writes `backend/dataset/<slug>/` with payload, plan, Elementor output, both PNGs, `quality-score.json`, `human-notes.json`.
5. Writes `baselines/captured/real/<slug>-payload.json` + `-elementor-response.json` and upserts the acceptance manifest.
6. Exits **non-zero** if screenshots are placeholder (< 100px) or `visualScore < threshold`.

Then:

```bash
npm run check-export-payload -- --payload ../exports/acme-home.json
npm run validate-svg-fallback -- --slug client-acme-home
npm run validate-responsive-export -- --slug client-acme-home
npm run validate-qa-acceptance -- --min-real-clients 1
npm run retrain-if-ready
```

`run-real-slug` also writes `acceptance-report.json` and `manual-review.md` under the dataset folder automatically.

---

## Must-do (6 points — the 80% bar)

### 1. Real visual QA (no 1×1 PNGs)

- [ ] Confirm `backend/dataset/<slug>/figma-screenshot.png` ≥ ~100 KB and not 1×1.
- [ ] Confirm `backend/dataset/<slug>/quality-score.json` has `trustworthyVisualScore: true`.

```bash
node -e "console.log(JSON.parse(require('fs').readFileSync('dataset/<slug>/quality-score.json','utf8')).details)"
```

### 2. At least one real client slug end-to-end

- [ ] `npm run run-real-slug -- --slug <client-slug> --payload ... --wp-url ...` exits **0**.

### 3. 3–5 real client baselines

- [ ] Repeat point 2 for 3–5 different designs (simple, complex, messy layout).

Confirm:

```bash
npm run validate-qa-acceptance -- --min-real-clients 3
```

### 4. Live WordPress screenshot via Playwright

- [ ] One-time: `npm run setup-playwright` (installs Chromium).
- [ ] Set `.env` `WORDPRESS_BASE_URL=https://staging.your-site.com` and `FIGMA_AUTO_WP_SCREENSHOT=1`.
- [ ] `--wp-url` path in `run-real-slug` returns a full-page PNG (not 1×1).

### 5. Phase 0 simple + complex real files stored

- [ ] `baselines/captured/real/<simple-slug>-payload.json` and `-elementor-response.json` exist.
- [ ] Same for one **complex** layout (hero with cards / multi-section page).

Run `npm run validate-real-baselines` to confirm shape.

### 6. Acceptance gate enforced

- [ ] CI / pre-release runs:

```bash
npm run validate-qa-acceptance -- --min-real-clients 3
```

The gate fails when:

- Any client slug has placeholder screenshots.
- Fewer than 3 real client slugs pass `visualScore ≥ threshold`.

---

## Should-do (4 points — 80% repeatable across clients)

### 7. SVG fallback on real vectors

- [ ] Pick a client export with icons / logos / vector groups (e.g. SVGs in nav, decorative shapes).
- [ ] Run `run-real-slug`; open Elementor and confirm SVG widgets render (no broken images).
- [ ] Check `manual-review.json`: items with `strategy: "svg_fallback"` should not include critical text.

```bash
npm run validate-svg-fallback -- --slug client-acme-home
# or before dataset exists:
npm run validate-svg-fallback -- --payload ../exports/acme-home.json --convert
```

### 8. Responsive multi-frame on a real file

- [ ] Export desktop + tablet + mobile frames in one selection.
- [ ] Run `run-real-slug` and inspect `conversion-plan.json` for `manual_review` warnings on mismatched frames.
- [ ] Verify breakpoints in Elementor preview match what the planner reported.

```bash
npm run validate-responsive-export -- --slug client-acme-home
# fixture smoke (no real file needed):
npm run validate-responsive-export -- --fixture multi-breakpoint-three-frame-input
```

### 9. Retrain classifier on real data

After 3+ real-client datasets exist:

```bash
npm run train-classifier
```

- [ ] Output shows real client slugs in `datasetSlugs[]`, not only `reference-*`.

### 10. Production export discipline

```bash
npm run check-export-payload -- --payload ../exports/acme-home.json --strict
```

- [ ] Plugin **Fast mode** off (Full export) for every client job.
- [ ] Planner mode **Hybrid** is the default; switch to **Editable** only on clean auto-layout files; switch to **Perfect match** only when the client wants screenshot fidelity.
- [ ] Run kit delta check on the acceptance site once per client:

```bash
npm run kit-delta-worksheet
```

---

## Nice-to-have (3 points — toward 90–100%)

### 11. Manual review workflow

After each real-client run:

```bash
npm run manual-review-report -- --slug <client-slug>
```

- [ ] Open `backend/dataset/<client-slug>/manual-review.md` and walk through every row in Elementor.
- [ ] Mark `human-notes.json` `acceptanceStatus` `accepted` or `needs-fix` with a short note.

### 12. Extend supported patterns

When a client design repeatedly trips `manual_review`:

- [ ] Add a fixture under `backend/tests/fixtures/` and a row in `docs/SUPPORTED_PATTERNS_V1.md`.
- [ ] Add to `backend/tests/supportedPatternsV1.test.js`.

### 13. Per-slug score tuning

Once you have ≥ 3 real client scores:

```bash
npm run tune-acceptance              # dry-run suggestion
npm run tune-acceptance -- --apply   # write recommended minVisualScore back to the manifest
```

- [ ] Default suggestion: `min = max(0.7, observed - 0.05)`.

---

## What is *not* on this list (hard caps)

- Figma blur, scroll animations, video playback, CMS dynamic content — counted as **known limits**, not gaps.
- Pixel-perfect parity on every breakpoint — Phase 7 is partial by design.
- Third-party conversion APIs — out of scope (your constraint).

---

## Status snapshot

Engineering phases (0 / 1 / 2 / 3 / 4 / 5 / 6 / 7 / 8a–8f): **complete in repo**.

Remaining is **operational acceptance** — the 10 boxes above. Finish the **6 must-do** first; only the must-do list separates "the converter works in tests" from "the converter works for clients".

### CI / release preflight (all automated checks)

```bash
cd backend
npm run acceptance-preflight
# with real-client gate once you have slugs:
npm run acceptance-preflight -- --min-real-clients 3
```

### Status dashboard

```bash
npm run list-acceptance-status
# or with backend running:
curl http://localhost:3000/acceptance/status
```

### Playwright check (before --wp-url)

```bash
npm run verify-playwright -- --url https://your-staging-site.test/
```

### Dev demo slug (tooling only, not client proof)

```bash
npm run seed-demo-client-slug
npm run batch-validate-slugs
```

### Stage a manual export file

```bash
npm run ingest-export -- --slug client-acme-home --payload path/to/export.json
```
