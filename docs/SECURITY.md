# Security — convert API

## API key (Phase 7)

Set a strong secret in `backend/.env`:

```env
FIGMA_API_KEY=your-long-random-secret
```

Restart the backend. Every `POST /convert` must include:

```http
X-API-Key: your-long-random-secret
```

or

```http
Authorization: Bearer your-long-random-secret
```

`GET /health` stays public and reports whether a key is configured.

If `FIGMA_API_KEY` is unset, auth is **skipped** (local development only). In `NODE_ENV=production`, a missing key returns **503** on protected routes.

## Payload redaction

Before writing to `backend/dataset/*` or `backend/exports/latest-export*.json`, the server redacts:

- `applicationPassword`, `password`, `apiKey`, bearer/access tokens
- `wordpress.username` (dataset/snapshot modes)
- `wordpress.siteUrl` → hostname + `[REDACTED_PATH]` (path/query stripped)

Implementation: `backend/src/dataset/redactPayload.js`.

## CORS

Configure allowed origins with `FIGMA_CONVERT_ALLOWED_ORIGINS` (comma-separated). The following origins are also allowed by default:

- `localhost`, `127.0.0.1`, and any `*.test` host (development convenience)
- Any `*.figma.com` host (including `embed.figma.com` used by Dev Mode) plus `figma.com`
- The literal `null` origin used by Figma desktop / web plugin sandboxed iframes — plugin requests rely on `FIGMA_API_KEY` and the validation middleware for authorization, so origin alone is not used as a trust boundary

Allowed request headers: `Content-Type`, `Authorization`, `X-API-Key`, `X-Requested-With`. Preflight `OPTIONS` requests are answered with `204`.

## Request limits

`FIGMA_CONVERT_BODY_LIMIT` (default `200mb`) caps JSON body size. Oversize requests return **413**.
