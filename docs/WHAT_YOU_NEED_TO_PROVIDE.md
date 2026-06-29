# What you need to provide (from your side)

All **code and automation** for the 80% pipeline is in the repo. To **prove** it on a real design, we need **three things from you** — nothing else is required to start.

---

## Required (for real client acceptance)

### 1. Figma export JSON (one file per client page)

**What:** Plugin export after selecting the page frame(s).

**How to get it:**
- Run the Figma plugin → Full mode OFF → Export (with backend), **or**
- Copy JSON from the result panel and save as `my-page.json`, **or**
- Use `backend/exports/latest-export-payload.json` after a successful convert.

**What to send / use locally:**
- File path on your machine, e.g. `D:\exports\client-acme-home.json`
- Do **not** commit files with WordPress passwords inside (redact if needed).

**Good export checklist:**
- `exportProfile`: `"full"` (not `"fast"`)
- `selection`: at least one frame
- `figmaScreenshot` with a large base64 PNG **or** full export with fallback assets (plugin does this in Full mode)

---

### 2. Published WordPress page URL

**What:** The **public front-end URL** of the page after import (not the admin edit link).

**Example:** `https://staging.yoursite.com/home/` or `https://yoursite.com/landing/`

**Used for:** `run-real-slug --wp-url ...` (Playwright full-page screenshot vs Figma).

---

### 3. WordPress access (only if you use auto-import / auto-screenshot from the plugin)

**What:**
- Site URL, e.g. `https://staging.yoursite.com`
- WordPress username
- [Application Password](https://make.wordpress.org/core/2020/11/05/application-passwords-integration-guide/) (not your main login password in chat — use `.env` locally)

**Plugin on WordPress:** `figma-elementor-importer` installed and active.

**Optional env** (`backend/.env`):

```env
WORDPRESS_BASE_URL=https://staging.yoursite.com
FIGMA_AUTO_WP_SCREENSHOT=1
```

If you **only** import manually and upload a screenshot PNG yourself, you can skip live WP credentials and use:

`run-real-slug --wp-screenshot path/to/screenshot.png`

---

## Optional (helps but not blocking)

| Item | Why |
|------|-----|
| **3–5 different client designs** | Proves 80% across layouts (simple, hero, messy, multi-section) |
| **Tablet + Mobile frames** in one export | Tests responsive merge (point 8) |
| **Vector-heavy page** (icons/logos) | Tests SVG fallback (point 7) |
| **Staging that allows Playwright** | Page must load without login wall for `--wp-url` capture |

---

## Not required from you

- No third-party conversion API keys
- No git commits unless you want them
- No changes to planner/mapper code for the first proof run
- `demo-client-hero` / `reference-*` slugs are already in the repo for CI — they are **not** your client proof

---

## Quick self-check (no secrets)

```bash
cd backend
npm run check-prerequisites
```

When you have items 1 + 2 ready, run:

```bash
npm run ingest-export -- --slug YOUR-SLUG --payload path/to/export.json
npm run run-real-slug -- --slug YOUR-SLUG --payload exports/ingested-YOUR-SLUG.json --wp-url YOUR-PAGE-URL
```

See [RUN_FIRST_CLIENT.md](./RUN_FIRST_CLIENT.md).
