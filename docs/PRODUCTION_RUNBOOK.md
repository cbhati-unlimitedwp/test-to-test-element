# Production runbook

## Required environment

| Variable | Purpose |
|----------|---------|
| `PORT` | Backend listen port (default `3000`) |
| `FIGMA_API_KEY` | **Required in production** — secures `POST /convert` |
| `FIGMA_ELEMENTOR_PRO_ENABLED=1` | Use Elementor Pro widgets when installed |
| `FIGMA_AUTO_WP_SCREENSHOT=1` | Capture WP page after publish for QA |
| `FIGMA_CONVERT_BODY_LIMIT` | Max JSON body (default `200mb`) |
| `FIGMA_CONVERT_ALLOWED_ORIGINS` | CORS allowlist (comma-separated) |
| `FIGMA_WP_ROLLBACK_ON_FAILURE=1` | Delete uploaded media if import fails (default on) |

Optional:

- `FIGMA_AUTO_VISUAL_QA_FIX=1` — auto patch plan + re-import on low QA
- `FIGMA_USE_STRATEGY_CLASSIFIER=1` — k-NN strategy during convert
- `FIGMA_AUTO_RETRAIN_CLASSIFIER=1` — retrain after passing dataset save

## Restart backend

```bash
cd backend
npm start
```

Verify:

```bash
curl http://localhost:3000/health
```

## Test WordPress auth

```bash
cd backend
node scripts/test-wordpress-connection.cjs
```

Set `WP_TEST_SITE_URL`, `WP_TEST_USER`, `WP_TEST_APP_PASSWORD` in `.env`.

## Convert with API key

```http
POST /convert
X-API-Key: your-secret
Content-Type: application/json
```

## WordPress page modes

```json
"wordpress": {
  "enabled": true,
  "mode": "create",
  "siteUrl": "https://yoursite.test",
  "username": "...",
  "applicationPassword": "...",
  "pageTitle": "Home"
}
```

| `mode` | Behavior |
|--------|----------|
| `create` | New page (default) |
| `update` | Requires `pageId` or `pageSlug` — replaces full Elementor document |
| `replace_section` | Requires `pageId`/`pageSlug` + `replaceSectionSourceNodeId` — swaps one top-level section |

## Telemetry and run logs

After each `/convert`:

- `backend/logs/convert-telemetry.jsonl` — one JSON line per request
- `backend/logs/runs.json` — index of recent runs
- `backend/logs/runs/<runId>.json` — per-run summary

Response includes `runId` and `runSummary`.

## Failed import / partial failure

If media uploads succeed but import fails, the backend attempts to delete uploaded media IDs (unless `FIGMA_WP_ROLLBACK_ON_FAILURE=0`). Check response `wpRollback.deletedCount` and `wpRollback.errors`.

## Export strategies (Phase 9)

```json
{
  "assetStrategy": "upload",
  "tokenStrategy": "global"
}
```

See [CONTRACTS.md](./CONTRACTS.md) for values.

`/convert` returns `manualReviewContract` for plugin UI (low-confidence, fallback-heavy, hybrid, manual, unsupported sections).

## Manual review output

Inspect `diagnostics.conversionPlan`, `manualReviewContract`, and dataset `acceptance-report.json`:

- `manualReviewCount` / sections with `strategy: "manual_review"`
- `accessibility` block in acceptance report
- `widgetPlan` usage summary

## Snapshots

Latest export (redacted): `backend/exports/latest-export.json`  
Disable: `FIGMA_EXPORT_SNAPSHOTS_ENABLED=0`

See also: [SECURITY.md](./SECURITY.md), [PAYLOAD_LIMITS.md](./PAYLOAD_LIMITS.md)
