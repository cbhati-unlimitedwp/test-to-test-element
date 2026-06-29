# Global header / footer templates (Phase F1 → F2)

> Treat header and footer as **Elementor Theme Builder templates** that are
> isolated per design. Each imported Figma design gets its own header/footer
> templates and its own WordPress nav menu, so importing 20–25 different
> designs to the same site never overwrites the previous one.

## Why F2 supersedes F1

F1 lifted header/footer out of the page and created `elementor_library`
templates with display condition **Include: Entire site**. That worked for a
single design — but with multiple designs sharing one WP install, every new
import replaced the previously active global header/footer.

F2 keeps everything F1 did, then adds:

1. **Per-design identity** — `projectSlug + designSlug + pageSlug + importRunId`
   propagated end-to-end.
2. **Template keys** — templates are deduped by `_figma_template_key` =
   `{project}__{design}__{header|footer}` (not by source node id), so
   re-importing the same design refreshes the same template across runs.
3. **Four explicit modes** — `smart_auto`, `create_new_templates`,
   `reuse_existing_templates`, `replace_existing_templates`,
   `skip_header_footer`.
4. **`exportType` routing** — `page` (default), `header` (template-only,
   no page is created), `footer` (same).
5. **Off-by-default global application** — new templates render only on the
   imported page unless **Apply templates globally** is enabled.
6. **Per-design nav menu** — slug `figma-{project}-{design}` instead of the
   shared `figma-primary`.

## The plugin UI (top to bottom)

In the Figma plugin, under **WordPress publish → Design identity**:

| Field | Purpose | Default |
|---|---|---|
| Project slug | Groups all designs of one client | `default` |
| Design slug | Distinguishes designs of one client | (must be set) |
| Page slug | Distinguishes pages of one design | (auto from title) |
| Export type | `page` / `header` / `footer` | `page` |
| Header / Footer template mode | See "Modes" below | `smart_auto` |
| Apply templates globally | Bind the templates to display conditions | **Off** |
| Global scope | `this-page` or `site` (only when applying globally) | `this-page` |

The three legacy checkboxes (`Fast mode`, `Compact diagnostics`,
`Use trained strategy classifier`) were removed in F2. Exports are always
full-fidelity + full diagnostics now.

## Modes

| Mode | Existing template found | Existing template missing |
|---|---|---|
| `smart_auto` (default) | Reuse it (no overwrite) | Create new |
| `create_new_templates` | Create a versioned copy (`__v2`, `__v3`, …) | Create new |
| `reuse_existing_templates` | Reuse it | **Skip** + warning |
| `replace_existing_templates` | Overwrite content | Create new + warning |
| `skip_header_footer` | — | — (header/footer stays inline in the page) |

Versioning is deterministic: the splitter / WP importer scan
`_figma_template_key LIKE '<key>__v%'` and pick `max(N)+1`.

## When the splitter runs

The splitter is opt-in. It activates when any of these hold:

| Trigger | Notes |
|---------|-------|
| `wordpress.enabled === true` | Default for plugin exports that publish to WP |
| `wordpress.exportType` is `header` or `footer` | Template-only export |
| `enableGlobalTemplates: true` | Manual payload override |
| `FIGMA_GLOBAL_TEMPLATES=1` env | Project-wide toggle |

Disable with `disableGlobalTemplates: true` on the payload or
`FIGMA_DISABLE_GLOBAL_TEMPLATES=1` env.

## Backend flow

### exportType = "page" (default)

1. `decisionPlanner` classifies sections with `pageSectionType` (`header`,
   `nav_bar`, `footer`, `footer_links`, `legal`).
2. `elementorMapper.buildElementorPage` renders the whole page.
3. `applyGlobalTemplatesSplit` resolves identity via
   `normalizeWordpressIdentity(payload.wordpress)` and calls
   `splitGlobalTemplates(doc, plan, { identity })`.
4. The splitter:
   - Lifts the header/footer elements out of `doc.content`.
   - Builds a template envelope per kind: `{ content, kind, key, title,
     postSlug, sourceNodeId, name }` where `key` is
     `{projectSlug}__{designSlug}__{kind}`.
   - Derives a per-design nav menu (slug `figma-{project}-{design}`) from
     short text labels in the header subtree.
5. The body's `pageTemplate` is set to `elementor_canvas`.
6. `elementorDocument.figmaIdentity` is set so the WP plugin can read it.

### exportType = "header" or "footer"

1. The entire converted content becomes a single template envelope of the
   requested kind.
2. `elementorDocument.content` is emptied.
3. `wordpressService` flips `skipPage: true` on the import request — the WP
   plugin creates only the template (and nav menu, if header), no page.

### Skip mode

When `headerFooterMode === "skip_header_footer"`, the splitter is a no-op
and the header/footer stays inline in the page — useful for designs that
should be a single self-contained Elementor page.

## WordPress importer (`figma-elementor-importer.php` v1.4.0)

`POST /wp-json/figma-elementor/v1/import` accepts the same body as before
plus a new top-level `skipPage` boolean and reads
`document.figmaIdentity` for identity routing.

### Templates

`upsert_theme_template_v2`:

1. Finds an existing `elementor_library` post by `_figma_template_key` +
   `_elementor_template_type`.
2. Resolves the effective action from the mode (see table above).
3. For `replace` — overwrites the existing template's `_elementor_data`.
   For `create_versioned` — increments `__vN` on both the key and the
   `post_name`.
4. Writes meta:
   - `_elementor_data` (the template JSON)
   - `_elementor_template_type` (`header` or `footer`)
   - `_elementor_edit_mode = builder`
   - `_figma_template_key` (the dedup key)
   - `_figma_template_type` (`header`/`footer`)
   - `_figma_project_slug`, `_figma_design_slug`, `_figma_import_run_id`
   - `_figma_template_source_node_id` (kept for backwards compatibility)
5. Writes `_elementor_conditions` only when `applyTemplatesGlobally === true`:
   - `globalScope=this-page` → `include / singular / in_singular / <page_id>`
   - `globalScope=site`      → `include / general`
   Otherwise it deletes `_elementor_conditions` entirely so the template is a
   passive saved block.

### Nav menus

`upsert_nav_menu_keyed` mirrors the mode semantics:

- `smart_auto` / `replace_existing_templates` — clear items, refill.
- `reuse_existing_templates` — keep as is; skip + warn if missing.
- `create_new_templates` — create `<slug>-v2`, `-v3`, … on conflict.

### Page meta

When a page is created (`exportType=page`), the importer saves on the page:

- `_figma_project_slug`, `_figma_design_slug`, `_figma_page_slug`
- `_figma_import_run_id`
- `_figma_header_footer_mode`
- `_figma_header_template_id` / `_figma_footer_template_id`

These are the source-of-truth links you query to find, replace, or delete
later.

## Telemetry

Each affected convert run includes in `conversionPlan.globalTemplates`:

```json
{
  "enabled": true,
  "mode": "page_with_templates",       
  "headerFound": true,
  "footerFound": true,
  "navItemCount": 5,
  "projectSlug": "acme",
  "designSlug": "landing-v3",
  "pageSlug": "home",
  "headerFooterMode": "smart_auto",
  "applyTemplatesGlobally": false,
  "globalScope": "this-page",
  "importRunId": "run_abc123",
  "headerTemplateKey": "acme__landing-v3__header",
  "footerTemplateKey": "acme__landing-v3__footer"
}
```

The WP importer response now also includes:

```json
{
  "globalTemplates": {
    "mode": "smart_auto",
    "header": { "action": "reuse|replace|create|create_versioned", "templateId": 123, "key": "acme__landing-v3__header" },
    "footer": { "action": "create", "templateId": 124, "key": "acme__landing-v3__footer" },
    "navMenu": { "menuId": 7, "slug": "figma-acme-landing-v3", "itemCount": 5 },
    "warnings": ["..."]
  }
}
```

## Recommended testing workflow

1. **First imports (this phase):**
   - Leave **Apply templates globally** OFF.
   - Use `smart_auto`.
   - Different `designSlug` for every new design.
   - Each page renders with its own page-scoped header/footer; existing
     site-wide chrome (if any) is untouched.

2. **Iterating on the same design:**
   - Keep the same `projectSlug` + `designSlug`.
   - `smart_auto` will reuse the same templates and update the page that
     was imported.
   - Switch to `replace_existing_templates` to push design updates without
     creating versions.

3. **Promoting a design site-wide:**
   - Once a design wins the bake-off, switch **Apply templates globally** ON,
     **Global scope = site**, mode = `replace_existing_templates`.
   - Re-import the page. The same templates will now render on the entire
     site via `_elementor_conditions[general]`.

## Improved form-field detection

(Unchanged from F1.) `detectFormFields` recognises three patterns:

1. **Placeholder text on the rect:** rectangle whose own `text` matches
   `Email`, `Your message`, `Enter your email`, …
2. **Container with a labelled child:** input-sized rectangle whose only
   short text child is a known label.
3. **Empty rectangle named like a field:** legacy case.

Submit-like nodes (`Submit`, `Send`, `Book a demo`, `Sign up`, anything
named `*button*`) are excluded. Field type is inferred from the label:
`email`, `tel`, `textarea`, `url`, `select`, or `text`. `required` is set
when the name contains `*` or `required`.

## Visual QA — main-only screenshot

When global templates are applied, the QA capture targets just the
Elementor main content (`main.elementor-page` etc.) instead of the full
page. This removes WP theme chrome from the compare, which alone usually
moves the visual score by **+0.05–0.15**.

Toggle:

- Per-request: `mainOnly: true` to `captureWordPressPageWithStatus`
  (`convertController` sets this automatically when the splitter found a
  header or footer).
- Env-wide: `FIGMA_WP_SCREENSHOT_MAIN_ONLY=1`.

## Known limits

- The nav menu items default to `#` anchors. Admins re-target them in
  **WP Admin → Appearance → Menus** after the first import.
- `globalScope=site` does **not** delete or deactivate previously
  global templates from other designs — Elementor's display-conditions
  picker decides which one wins when there's a conflict. The plugin emits
  a warning when both are true.
- There is no automatic migration for templates created by F1 (`figma-primary`
  slug, source-node-id dedup). They keep working, but won't dedup against new
  F2 imports. Either delete them in WP Admin or re-export with a matching
  `designSlug`.
