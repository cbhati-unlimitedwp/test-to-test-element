type FallbackExportContext = {
  assets: Map<
    string,
    {
      format: "png" | "svg";
      base64: string;
      byteLength: number;
      nodeIds: string[];
    }
  >;
};

const VECTOR_NODE_TYPES = new Set([
  "VECTOR",
  "BOOLEAN_OPERATION",
  "STAR",
  "LINE",
  "ELLIPSE",
  "POLYGON",
]);

const CONTAINER_TYPES = new Set(["FRAME", "GROUP", "COMPONENT", "INSTANCE", "SECTION"]);

const MAX_FALLBACK_PNG_NODES = 55;
const MAX_FALLBACK_DEPTH = 4;
const MAX_SVG_VECTOR_EXPORTS = 25;

/**
 * Stable key shared with backend `fallbackAssetRefForSourceNodeId`.
 */
export function fallbackAssetRefForNodeId(nodeId: string): string {
  return `fallback_${String(nodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}

/**
 * Background-only fallback (editable layers hidden) used by hybrid sections so
 * the rasterized background does NOT duplicate the text/buttons that Elementor
 * is recreating as editable widgets. Must match backend
 * `fallbackBgAssetRefForSourceNodeId`.
 */
export function fallbackBgAssetRefForNodeId(nodeId: string): string {
  return `fallback_bg_${String(nodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}

/**
 * Must match backend `fallbackSvgAssetRefForSourceNodeId`.
 */
export function fallbackSvgAssetRefForNodeId(nodeId: string): string {
  return `fallback_svg_${String(nodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}

const EDITABLE_BUTTON_NAME_HINTS = ["button", "btn", "cta", "link"];
const EDITABLE_IMAGE_NAME_HINTS = ["image", "img", "photo", "picture", "icon", "logo", "avatar", "banner"];

function nodeHasImageFill(node: SceneNode): boolean {
  if (!("fills" in node) || !Array.isArray(node.fills) || node.fills === figma.mixed) {
    return false;
  }
  return node.fills.some((fill) => {
    if (!fill || fill.visible === false) {
      return false;
    }
    return String(fill.type || "").toUpperCase() === "IMAGE";
  });
}

/**
 * Mirror of backend `collectEditableTextChildIds` in
 * backend/src/planner/decisionPlanner.js. The planner keeps these layers as
 * editable Elementor widgets, so the hybrid background PNG must hide the same
 * set; otherwise WordPress renders them twice (rasterized in the background
 * and again as a live widget on top), or — worse — the editable widget lays
 * out at flex-start and overlaps the baked image.
 *
 * Heuristic:
 *   - TEXT nodes are always considered editable.
 *   - INSTANCE / COMPONENT nodes named like a button/CTA whose visible subtree
 *     contains a TEXT node are treated as editable buttons.
 *   - Image-like layers (image-fill containers, named "image"/"photo"/...) are
 *     considered editable so they get hidden in the bg PNG and rendered as a
 *     real Elementor image widget instead.
 *   - Vector-only subtrees (icons rendered as <svg>) are NOT hidden here —
 *     they stay in the bg PNG since we already export them as a separate
 *     fallback SVG when applicable.
 */
function nodeIsLikelyEditable(node: SceneNode): boolean {
  if (!node || node.visible === false) {
    return false;
  }
  if (node.type === "TEXT") {
    return true;
  }
  if (node.type === "INSTANCE" || node.type === "COMPONENT" || node.type === "FRAME" || node.type === "GROUP") {
    const name = String(node.name || "").toLowerCase();
    if (EDITABLE_BUTTON_NAME_HINTS.some((hint) => name.includes(hint))) {
      return subtreeContainsVisibleText(node);
    }
    if (EDITABLE_IMAGE_NAME_HINTS.some((hint) => name.includes(hint))) {
      return true;
    }
  }
  if ((node.type === "RECTANGLE" || node.type === "ELLIPSE" || node.type === "FRAME") && nodeHasImageFill(node)) {
    return true;
  }
  return false;
}

function subtreeContainsVisibleText(node: SceneNode): boolean {
  if (!node || node.visible === false) {
    return false;
  }
  if (node.type === "TEXT") {
    return true;
  }
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.some((child) => subtreeContainsVisibleText(child));
  }
  return false;
}

function collectEditableDescendants(node: SceneNode, out: SceneNode[]): void {
  if (!("children" in node) || !Array.isArray(node.children)) {
    return;
  }
  for (const child of node.children) {
    if (nodeIsLikelyEditable(child)) {
      out.push(child);
      continue;
    }
    collectEditableDescendants(child, out);
  }
}

function subtreeHasVectorGraphics(node: SceneNode): boolean {
  if (VECTOR_NODE_TYPES.has(node.type)) {
    return true;
  }
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.some((child) => subtreeHasVectorGraphics(child));
  }
  return false;
}

function nodeHasGradientFill(node: SceneNode): boolean {
  if (!("fills" in node) || !Array.isArray(node.fills) || node.fills === figma.mixed) {
    return false;
  }
  return node.fills.some((fill) => {
    if (!fill || fill.visible === false) {
      return false;
    }
    const type = String(fill.type || "").toUpperCase();
    return type.includes("GRADIENT");
  });
}

function nodeHasVisibleEffects(node: SceneNode): boolean {
  if (!("effects" in node) || !Array.isArray(node.effects)) {
    return false;
  }
  return node.effects.some((effect) => effect && effect.visible !== false);
}

/**
 * Mirror of backend `nodeHasMaskLike` (backend/src/planner/complexityScoring.js).
 * Backend marks a frame "hasMask" when either:
 *   - the frame has "Clip content" on (clipsContent === true), or
 *   - any child layer's name contains "mask".
 *
 * Both cases cause the decision planner to emit a hybrid section that requires
 * a fallback PNG. The plugin must export that PNG, otherwise the planner emits
 * "Missing fallback raster ..." and the published WordPress page renders with
 * empty section backgrounds.
 */
function nodeHasMaskLike(node: SceneNode): boolean {
  if ("clipsContent" in node && (node as { clipsContent?: boolean }).clipsContent === true) {
    return true;
  }
  if (!("children" in node) || !Array.isArray(node.children)) {
    return false;
  }
  return node.children.some((child) => {
    if (!child || child.visible === false) {
      return false;
    }
    if ("isMask" in child && (child as { isMask?: boolean }).isMask === true) {
      return true;
    }
    return String(child.name || "").toLowerCase().includes("mask");
  });
}

function countAbsoluteChildren(node: SceneNode): number {
  if (!("children" in node) || !Array.isArray(node.children)) {
    return 0;
  }
  let n = 0;
  for (const child of node.children) {
    if ("layoutPositioning" in child && String(child.layoutPositioning).toUpperCase() === "ABSOLUTE") {
      n += 1;
    }
  }
  return n;
}

/**
 * Client-agnostic: busy frames without auto-layout or with many absolute children.
 */
function nodeHasMessyClientLayout(node: SceneNode): boolean {
  if (!CONTAINER_TYPES.has(node.type)) {
    return false;
  }
  const kids = "children" in node && Array.isArray(node.children) ? node.children : [];
  if (kids.length < 3) {
    return false;
  }
  const layoutMode =
    "layoutMode" in node && node.layoutMode !== figma.mixed ? String(node.layoutMode || "").toUpperCase() : "";
  const noAutoLayout = layoutMode !== "HORIZONTAL" && layoutMode !== "VERTICAL";
  const absRatio = kids.length > 0 ? countAbsoluteChildren(node) / kids.length : 0;
  return noAutoLayout && (absRatio >= 0.25 || kids.length >= 5);
}

/**
 * Whether to export a dedicated fallback PNG for this node (in addition to selection roots).
 */
export function shouldExportFallbackAsset(node: SceneNode, isSelectionRoot: boolean): boolean {
  if (isSelectionRoot) {
    return true;
  }
  if (!CONTAINER_TYPES.has(node.type)) {
    return false;
  }
  return (
    subtreeHasVectorGraphics(node) ||
    nodeHasGradientFill(node) ||
    nodeHasVisibleEffects(node) ||
    nodeHasMessyClientLayout(node) ||
    nodeHasMaskLike(node)
  );
}

async function registerFallbackRaster(node: SceneNode, context: FallbackExportContext): Promise<string> {
  const assetRef = fallbackAssetRefForNodeId(node.id);
  if (context.assets.has(assetRef)) {
    const existing = context.assets.get(assetRef)!;
    if (!existing.nodeIds.includes(node.id)) {
      existing.nodeIds.push(node.id);
    }
    return assetRef;
  }

  const bytes = await node.exportAsync({
    format: "PNG",
    // 1x keeps payload under the backend body limit when exporting full + bg-only PNGs.
    constraint: { type: "SCALE", value: 1 },
  });

  context.assets.set(assetRef, {
    format: "png",
    base64: uint8ToBase64(bytes),
    byteLength: bytes.length,
    nodeIds: [node.id],
  });
  return assetRef;
}

/**
 * Export a "background only" PNG of this container by temporarily hiding the
 * editable text/button layers that the backend planner will keep as live
 * Elementor widgets. Without this, hybrid sections render the same text twice
 * (rasterized in the background and again as an editable widget on top).
 */
async function registerFallbackBackgroundRaster(
  node: SceneNode,
  context: FallbackExportContext,
): Promise<string | null> {
  if (!("children" in node) || !Array.isArray(node.children)) {
    return null;
  }
  const assetRef = fallbackBgAssetRefForNodeId(node.id);
  if (context.assets.has(assetRef)) {
    const existing = context.assets.get(assetRef)!;
    if (!existing.nodeIds.includes(node.id)) {
      existing.nodeIds.push(node.id);
    }
    return assetRef;
  }

  const editable: SceneNode[] = [];
  collectEditableDescendants(node, editable);
  if (editable.length === 0) {
    return null;
  }

  const restorers: Array<() => void> = [];
  for (const editableNode of editable) {
    const previous = editableNode.visible;
    try {
      editableNode.visible = false;
      restorers.push(() => {
        try {
          editableNode.visible = previous;
        } catch {
          // Node may have been removed mid-export — ignore.
        }
      });
    } catch {
      // Some nodes (e.g. read-only components) reject visibility changes.
    }
  }

  try {
    const bytes = await node.exportAsync({
      format: "PNG",
      constraint: { type: "SCALE", value: 1 },
    });
    context.assets.set(assetRef, {
      format: "png",
      base64: uint8ToBase64(bytes),
      byteLength: bytes.length,
      nodeIds: [node.id],
    });
    return assetRef;
  } finally {
    for (const restore of restorers) {
      restore();
    }
  }
}

async function registerFallbackVectorSvg(node: SceneNode, context: FallbackExportContext): Promise<void> {
  if (!VECTOR_NODE_TYPES.has(node.type)) {
    return;
  }
  const ref = fallbackSvgAssetRefForNodeId(node.id);
  if (context.assets.has(ref)) {
    return;
  }
  try {
    const bytes = await node.exportAsync({ format: "SVG" });
    const text = new TextDecoder("utf-8").decode(bytes);
    if (!text.includes("<svg")) {
      return;
    }
    context.assets.set(ref, {
      format: "svg",
      base64: uint8ToBase64(bytes),
      byteLength: bytes.length,
      nodeIds: [node.id],
    });
  } catch {
    // Some nodes cannot export as SVG
  }
}

function collectVectorNodesForSvg(node: SceneNode, depth: number, maxDepth: number, out: SceneNode[]) {
  if (depth > maxDepth) {
    return;
  }
  if (VECTOR_NODE_TYPES.has(node.type)) {
    out.push(node);
    return;
  }
  if ("children" in node && Array.isArray(node.children)) {
    for (const child of node.children) {
      collectVectorNodesForSvg(child, depth + 1, maxDepth, out);
    }
  }
}

/**
 * Export fallback PNGs (BFS up to depth) and optional SVG for vector nodes.
 */
export async function exportSelectionFallbackAssets(
  selection: readonly SceneNode[],
  context: FallbackExportContext,
): Promise<void> {
  for (const root of selection) {
    const queue: { node: SceneNode; depth: number }[] = [{ node: root, depth: 0 }];
    let pngCount = 0;

    while (queue.length > 0 && pngCount < MAX_FALLBACK_PNG_NODES) {
      const { node, depth } = queue.shift()!;
      if (depth === 0 || shouldExportFallbackAsset(node, false)) {
        await registerFallbackRaster(node, context);
        await registerFallbackBackgroundRaster(node, context);
        pngCount += 1;
      }
      if (depth < MAX_FALLBACK_DEPTH && "children" in node && Array.isArray(node.children)) {
        for (const child of node.children) {
          queue.push({ node: child, depth: depth + 1 });
        }
      }
    }

    const vectors: SceneNode[] = [];
    collectVectorNodesForSvg(root, 0, 4, vectors);
    let svgN = 0;
    for (const v of vectors) {
      if (svgN >= MAX_SVG_VECTOR_EXPORTS) {
        break;
      }
      await registerFallbackVectorSvg(v, context);
      svgN += 1;
    }
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
