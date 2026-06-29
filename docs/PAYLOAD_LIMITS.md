# Payload size and performance (Phase 1)

Guidance for the **Figma plugin → backend → WordPress** pipeline. All limits are **soft** unless noted in code (e.g. schema validation).

## Declared limits (backend)

| Concern | Limit / behavior |
|--------|-------------------|
| **Selection node count** | `payloadSchema` warns when the flattened tree exceeds **2000** nodes (warning only). |
| **Large asset registry** | Diagnostics warn when **> 200** unique assets (conversion/upload may be slow). |
| **Rich text** | Runs and editor HTML are **capped** in the mapper (see `richTextLimits`); truncation is reported in diagnostics. |

## Export profiles

| Profile | Typical payload | When to use |
|---------|-----------------|-------------|
| **full** (`exportProfile: "full"`) | Larger; includes `raw.text.runs` and `raw.paint` on nodes. | Default; required for **~80% fidelity** work per roadmap. |
| **fast** (`exportProfile: "fast"`) | Smaller; omits rich runs and serialized paint blocks. | Very large selections when speed/size matter; expect more manual Elementor cleanup. |

## Optional future work (not implemented)

- **Chunked export** (multiple POSTs per page) for huge files.
- **Streaming** or **compression** of JSON over the wire for slow networks.

See [ROADMAP.md](../ROADMAP.md) Phase 1 and [BASELINE_CAPTURE.md](./BASELINE_CAPTURE.md).
