# Run your first real client acceptance

Use this after all engineering phases are done. One real page proves the **~80%** bar; three prove repeatability.

## Prerequisites

```bash
cd backend
npm install
npm run setup-playwright
cp .env.example .env
# Edit .env: WORDPRESS_BASE_URL, FIGMA_AUTO_WP_SCREENSHOT=1
npm run verify-playwright -- --url https://your-staging-site.test/
```

## Step 1 — Figma export

1. Open the client file; select the **top-level frame** (add Tablet/Mobile frames in the same selection if responsive).
2. Plugin settings:
   - **Fast mode: OFF** (Full export)
   - **Planner: Hybrid** (default for varied clients)
   - **Save conversion dataset: ON**
   - **Dataset slug:** `client-acme-home` (your name)
3. Export → publish to WordPress (or export JSON only and use backend convert).

Save the JSON from the plugin result panel, or use:

`backend/exports/latest-export-payload.json` after a successful API convert.

## Step 2 — Validate export before QA

```bash
npm run check-export-payload -- --payload exports/latest-export-payload.json --strict
npm run ingest-export -- --slug client-acme-home --payload exports/latest-export-payload.json
```

Fix any **ERR** lines (Fast mode, missing screenshot, tiny PNG).

## Step 3 — Full pipeline (convert + dataset + baseline + QA)

**Option A — already published in WordPress:**

```bash
npm run run-real-slug -- \
  --slug client-acme-home \
  --payload exports/ingested-client-acme-home.json \
  --wp-url https://your-staging.site/client-page/ \
  --threshold 0.8 \
  --retrain-if-ready
```

**Option B — manual WordPress screenshot:**

```bash
npm run run-real-slug -- \
  --slug client-acme-home \
  --payload exports/ingested-client-acme-home.json \
  --wp-screenshot path/to/wordpress-full-page.png
```

Exit **0** = trustworthy visual QA passed.

## Step 4 — Review in Elementor

```bash
npm run manual-review-report -- --slug client-acme-home
npm run validate-svg-fallback -- --slug client-acme-home
npm run validate-responsive-export -- --slug client-acme-home
```

Open `backend/dataset/client-acme-home/manual-review.md` and fix flagged sections.

## Step 5 — Gate

```bash
npm run list-acceptance-status
curl http://localhost:3000/acceptance/status
npm run validate-qa-acceptance -- --min-real-clients 1
```

Repeat for **3–5** different client designs, then:

```bash
npm run validate-qa-acceptance -- --min-real-clients 3
npm run tune-acceptance -- --apply
npm run retrain-if-ready -- --force
```

## Dev-only demo slug (not real proof)

```bash
npm run seed-demo-client-slug
npm run batch-validate-slugs
```

`demo-client-hero` exercises tooling but does **not** count toward `--min-real-clients`.

See also [PLUGIN_READINESS.md](./PLUGIN_READINESS.md).
