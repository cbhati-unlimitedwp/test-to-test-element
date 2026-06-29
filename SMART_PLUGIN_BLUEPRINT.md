# Smart Figma -> Elementor Blueprint (Deep Research)

This document defines how to evolve the current system into a robust converter for real-world Figma files with:

- no auto layout
- weak or inconsistent naming
- mixed absolute positioning and overlap

Goal: maximize structural and visual fidelity in Elementor while keeping output deterministic and maintainable.

## 1) Current State (What Works, What Breaks)

### What already works

- Clear architecture split:
  - `figma-plugin` = data extraction
  - `backend` = mapping logic
  - `wordpress-plugin` = persistence bridge
- Baseline semantic detection (heading/text/button/image/section) exists.
- Pattern matcher has useful first patterns (`single_heading_row`, `media_text_split`, etc.).
- WordPress integration supports end-to-end publish flow and media upload replacement.

### Main gaps for messy files

- No explicit backend reconstruction stage; mapping relies heavily on plugin hints.
- Missing raw signals from plugin (transforms, constraints, z-order, rich text runs, effects, clipping).
- Limited conflict-resolution strategy when signals disagree.
- No quality scoring or diagnostics to explain low-confidence output.
- Weak automated regression safety (very limited fixture/testing coverage).

## 2) Target System Design

Build the backend as a deterministic compiler pipeline with clear passes:

1. **Schema Validation Pass**
   - Validate plugin payload with strict schema.
   - Normalize numbers, bounds, and optional fields.
2. **Canonical Reconstruction Pass**
   - Rebuild layout tree from geometry when auto layout is absent/unreliable.
   - Detect rows/columns/stacks/cards/overlaps.
3. **Semantic Reconciliation Pass**
   - Weighted role inference from multiple signals:
     - plugin role/confidence
     - geometry
     - style profile
     - descendant composition
     - text signals
4. **Pattern Pass**
   - Detect website archetypes:
     - header/nav
     - hero (single, split, slider-like)
     - feature grid/cards
     - logo strip
     - CTA rows
     - testimonials
     - pricing blocks
     - FAQ accordion-like groups
     - footer columns
5. **Elementor Planning Pass**
   - Decide container strategy, width strategy, spacing strategy, image/background strategy, and responsive hints.
6. **Emission Pass**
   - Generate Elementor JSON from the plan.
   - Run post-emit sanity checks.
7. **Diagnostics Pass**
   - Return warnings, confidence summary, and remediation hints.

## 3) Plugin Data Contract v2 (Required for robustness)

Keep current fields, add `raw` blocks (additive, backward compatible).

Per node, add:

- `raw.geometry`:
  - `rotation`
  - `relativeTransform` (or equivalent transform info)
  - `absoluteRenderBounds` when available
  - explicit child order index (`zOrder`)
- `raw.layout`:
  - `constraints`
  - `layoutGrow`, `layoutAlign`, `layoutPositioning`
  - `clipsContent`
  - `visible` / `locked`
- `raw.paint`:
  - full fills/strokes/effects model (not just flattened colors)
  - opacity and blend mode
- `raw.text` (TEXT only):
  - styled segments/runs
  - paragraph/list/link semantics
  - line-height unit and spacing details
- `raw.component`:
  - instance/component identifiers and variant properties

Keep existing normalized fields (`role`, `semantic`, `layout`, `styles`) for compatibility.

## 4) Heuristics That Actually Improve Messy Files

### A) Structural grouping without auto layout

- Cluster by Y-bands to form section candidates.
- Inside each section, cluster by X alignment for column candidates.
- Merge tiny wrappers that do not contribute style/semantic value.
- Preserve wrappers that carry any visual/layout effect (bg, radius, clipping, overlay, spacing intent).

### B) Role inference (weighted)

Use score-based decisions, not one-shot if/else:

- Heading: font size/weight + short line length + position prominence.
- Button: text-in-shape + padding/radius/fill contrast + CTA words.
- Image vs decorative: area ratio + fill type + content overlap.
- Section/card/container: child composition + background/border/effects + spacing regularity.

### C) Repeated pattern detection

- Detect repeated sibling templates (cards, icon+text list, logo rows).
- Promote repeated structures to stable container patterns.

### D) Alignment mapping

- If auto-layout metadata exists -> map directly to Elementor flex alignment.
- Otherwise derive from child relative position to parent center/edges.
- Apply tolerance bands by section width (avoid over-centering).

### E) Responsive intent approximation

- Prefer percentage widths for row siblings.
- Keep image/content split ratios stable.
- Avoid hard fixed sizes for full-width outer wrappers.

## 5) Quality Metrics (must be tracked)

Per conversion:

- `layoutDirectionAccuracy` (against fixture expectation)
- `roleAssignmentPrecision` (heuristic gold labels)
- `widthSanityViolations` (`<0`, `>100`, NaN)
- `textPreservationRatio`
- `imageMappingSuccessRatio`
- `warningCount`
- `overallConfidence`

Operational:

- conversion success rate
- median conversion time
- payload size distribution
- WP import success rate

## 6) Test Strategy (non-negotiable)

Create fixture suites:

1. `messy-hero-absolute`
2. `header-nav-weak-names`
3. `feature-cards-repeated`
4. `image-text-split-overlap`
5. `footer-multi-column`
6. `rich-text-mixed-runs`
7. `large-file-stress`

Test layers:

- unit tests for layout/pattern/component scoring
- golden JSON snapshots for final Elementor output
- property tests for geometry edge-cases
- regression fixtures from real failed exports

## 7) WordPress Compatibility Rules

Do not break:

- keep `document.content` as array
- keep element `id` stable
- keep create flow without mandatory `pageId`
- keep draft as safe default

Recommended WP plugin hardening:

- validate allowed statuses (`draft|publish|private|pending`)
- optional schema checks for incoming Elementor nodes
- payload depth/size limits
- preserve page settings unless explicitly overwritten

## 8) Phased Implementation Plan

### Phase 1 (1-2 weeks) - Stability + Observability

- Add schema validation at backend entry.
- Add diagnostics object in backend response.
- Add sanity validators (width bounds, required keys, depth guard).
- Add fixture directory + first golden tests.

### Phase 2 (2-3 weeks) - Reconstruction Core

- Build canonical reconstruction module (sections/columns/overlap handling).
- Introduce score-based role reconciliation.
- Upgrade pattern matcher to repeated structure detection.

### Phase 3 (2-3 weeks) - Plugin Contract v2

- Export raw geometry/layout/paint/text/component metadata.
- Add payload version + capability flags.
- Add asset dedupe references to reduce payload size.

### Phase 4 (1-2 weeks) - Quality Loop

- Define acceptance thresholds for metrics.
- Batch-run fixtures and compare against golden targets.
- Tune rules iteratively until threshold pass.

## 9) Immediate Next Actions (Start Now)

1. Add `backend/src/pipeline/` with pass-based module structure.
2. Add `backend/src/validation/payloadSchema.js`.
3. Add `backend/tests/fixtures/` and first 3 golden tests.
4. Add conversion diagnostics in API response and log files.
5. Extend plugin exporter with `raw.layout` + `raw.geometry` minimal P0 fields first.

---

This is the path to a "smart" plugin system: keep extraction rich, make backend reconstruction explicit, and enforce quality with fixtures + metrics.
