import { inferBreakpointFromFrameName, type ResponsiveBreakpointId } from "./breakpointConvention";
import { collectDesignTokensFromExportedNodes } from "./designTokens";
import { exportSelectionFallbackAssets, fallbackAssetRefForNodeId } from "./fallbackExport";
import { exportPrimaryFrameScreenshot } from "./frameScreenshot";

export interface ExportOptions {
  backendUrl: string;
  exportProfile?: "full" | "fast";
  diagnosticsMode?: "full" | "compact";
  saveDataset?: boolean;
  datasetSlug?: string;
  useClassifier?: boolean;
  /** When false, backend uses free-widget fallbacks only. Default true. */
  elementorProEnabled?: boolean;
  /** Planner mode sent to backend (Hybrid default). */
  plannerMode?: "editable" | "hybrid" | "perfect_match";
  /** When publishing to WordPress, capture full-page screenshot for dataset / QA (requires Playwright on server). */
  autoWordpressScreenshot?: boolean;
  wordpress: {
    enabled: boolean;
    siteUrl?: string;
    username?: string;
    applicationPassword?: string;
    pageTitle?: string;
    /** Phase 6 v4: merge figmaImport.kitGlobalsPatch into Elementor Site Settings on import */
    applyKitTokens?: boolean;
    /** Phase F2 — per-design identity for safe multi-design imports. */
    projectSlug?: string;
    designSlug?: string;
    pageSlug?: string;
    exportType?: "page" | "header" | "footer";
    headerFooterMode?:
      | "smart_auto"
      | "create_new_templates"
      | "reuse_existing_templates"
      | "replace_existing_templates"
      | "skip_header_footer";
    applyTemplatesGlobally?: boolean;
    globalScope?: "this-page" | "site";
    importRunId?: string;
  };
}

export interface ExportedNode {
  id: string;
  name: string;
  figmaType: string;
  type: string;
  role: "section" | "heading" | "text" | "button" | "image" | "icon" | "group" | "video";
  /** Phase 7: set on selection roots when the frame name matches Desktop / Tablet / Mobile convention. */
  breakpoint?: ResponsiveBreakpointId | null;
  layout: "vertical" | "horizontal" | "none";
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  text?: string;
  image?: {
    format: "png";
    base64?: string;
    assetRef?: string;
    /** First visible image fill `scaleMode` (FILL | FIT | CROP | TILE) */
    scaleMode?: string;
    /** Suggested alt from layer name; empty when decorative */
    alt?: string;
  };
  /** Figma VideoPaint layers; binary export is not available from the plugin API — poster is a PNG raster of the frame. */
  video?: {
    videoHash: string | null;
    scaleMode?: string;
    poster: {
      format: "png";
      base64?: string;
      assetRef?: string;
    };
  };
  semantic: {
    confidence: number;
    isBackgroundImage: boolean;
    isDecorative: boolean;
    hasImageFill: boolean;
    hasVideoFill?: boolean;
    inferredFrom: string[];
  };
  styles: {
    width?: number;
    height?: number;
    padding?: {
      top: number;
      right: number;
      bottom: number;
      left: number;
    };
    itemSpacing?: number;
    fontSize?: number | null;
    fontWeight?: number | null;
    fontFamily?: string | null;
    fontStyle?: string | null;
    lineHeight?: number | null;
    letterSpacing?: number | null;
    textAlign?: string | null;
    /** Figma TextCase enum string, e.g. UPPER, LOWER, TITLE */
    textCase?: string | null;
    textColor?: string | null;
    backgroundColor?: string | null;
    borderRadius?: number | null;
    /** Figma stroke weight in px when strokes are present */
    strokeWeight?: number | null;
    fills?: string[];
    strokes?: string[];
    primaryAxisAlignItems?: string;
    counterAxisAlignItems?: string;
  };
  raw: {
    geometry: {
      rotation: number | null;
      relativeTransform?: number[][];
      absoluteTransform?: number[][];
      zIndex: number | null;
    };
    layout: {
      visible: boolean;
      locked: boolean;
      clipsContent?: boolean;
      constraints?: {
        horizontal?: string;
        vertical?: string;
      };
      layoutGrow?: number;
      layoutAlign?: string;
      layoutPositioning?: string;
      /** Auto-layout frame: NO_WRAP | WRAP */
      layoutWrap?: string;
      /** Frame with auto-layout: FIXED | AUTO */
      primaryAxisSizingMode?: string;
      counterAxisSizingMode?: string;
      /** Node in auto-layout: FIXED | HUG | FILL */
      layoutSizingHorizontal?: string;
      layoutSizingVertical?: string;
      minWidth?: number | null;
      maxWidth?: number | null;
      minHeight?: number | null;
      maxHeight?: number | null;
    };
    appearance: {
      opacity?: number;
      blendMode?: string;
    };
    paint?: {
      fills: Array<{
        type: string;
        visible?: boolean;
        opacity?: number;
        blendMode?: string;
        color?: string;
        gradientStops?: Array<{
          position: number;
          color: string;
        }>;
        /** 2×3 affine transform for gradient direction (linear / angular / diamond) */
        gradientTransform?: number[][];
        imageHash?: string;
        scaleMode?: string;
      }>;
      strokes: Array<{
        type: string;
        visible?: boolean;
        opacity?: number;
        blendMode?: string;
        color?: string;
        gradientStops?: Array<{
          position: number;
          color: string;
        }>;
        gradientTransform?: number[][];
        imageHash?: string;
        scaleMode?: string;
      }>;
      effects: Array<{
        type: string;
        visible?: boolean;
        radius?: number;
        spread?: number;
        blendMode?: string;
        color?: string;
        offset?: {
          x: number;
          y: number;
        };
      }>;
    };
    text?: {
      runs: Array<{
        text: string;
        fontFamily?: string | null;
        fontWeight?: number | null;
        fontSize?: number | null;
        textColor?: string | null;
        textDecoration?: string | null;
        /** Resolved px from Figma line height (pixels or % of font size) */
        lineHeight?: number | null;
        /** Resolved px from Figma letter spacing (pixels or % of font size) */
        letterSpacing?: number | null;
        textCase?: string | null;
        italic?: boolean;
      }>;
    };
    component?: {
      isInstance: boolean;
      componentId?: string;
      componentSetId?: string;
      variantProperties?: Record<string, string>;
    };
  };
  children: ExportedNode[];
}

interface ExportPayload {
  source: "figma-plugin";
  version: 2;
  contractVersion: "2.0";
  /** Mirrors plugin export profile; backend can correlate with `capabilities`. */
  exportProfile: "full" | "fast";
  capabilities: string[];
  exportedAt: string;
  selection: ExportedNode[];
  assets: Record<string, {
    format: "png" | "svg";
    base64: string;
    byteLength: number;
    nodeIds: string[];
  }>;
  diagnosticsMode?: "full" | "compact";
  designTokens?: ReturnType<typeof collectDesignTokensFromExportedNodes>;
  figmaScreenshot?: {
    format: "png";
    base64: string;
  };
  saveDataset?: boolean;
  datasetSlug?: string;
  useClassifier?: boolean;
  plannerMode?: "editable" | "hybrid" | "perfect_match";
  autoWordpressScreenshot?: boolean;
  wordpress: ExportOptions["wordpress"];
}

type NodeRole = ExportedNode["role"];
type ExportContext = {
  exportProfile: "full" | "fast";
  assets: Map<string, {
    format: "png" | "svg";
    base64: string;
    byteLength: number;
    nodeIds: string[];
  }>;
};

export function hasExportableSelection(selection: readonly SceneNode[]) {
  return selection.some((node) => isContainerNode(node) || node.type === "TEXT" || isImageNode(node) || isVideoNode(node));
}

function normalizePlannerMode(mode: unknown): "editable" | "hybrid" | "perfect_match" | undefined {
  const m = String(mode || "").toLowerCase();
  if (m === "editable" || m === "perfect_match" || m === "hybrid") {
    return m;
  }
  return undefined;
}

export async function buildExportPayload(
  selection: readonly SceneNode[],
  options: ExportOptions,
): Promise<ExportPayload> {
  if (!options.backendUrl) {
    throw new Error("Backend API URL is required.");
  }

  const context: ExportContext = {
    exportProfile: options.exportProfile === "fast" ? "fast" : "full",
    assets: new Map(),
  };
  const exportable = selection.filter(
    (node) => isContainerNode(node) || node.type === "TEXT" || isImageNode(node) || isVideoNode(node),
  );
  const exportedSelection = await Promise.all(exportable.map((node) => extractNode(node, context)));

  if (context.exportProfile === "full") {
    await exportSelectionFallbackAssets(exportable, context);
  }

  const withBreakpoints = exportedSelection.map((node) => ({
    ...node,
    breakpoint: inferBreakpointFromFrameName(node.name),
  }));

  let figmaScreenshot: ExportPayload["figmaScreenshot"];
  if (context.exportProfile === "full" && exportable[0]) {
    const frameShot = await exportPrimaryFrameScreenshot(exportable[0]);
    if (frameShot?.base64) {
      figmaScreenshot = { format: "png", base64: frameShot.base64 };
    } else {
      const screenshotRef = fallbackAssetRefForNodeId(exportable[0].id);
      const screenshotAsset = context.assets.get(screenshotRef);
      if (screenshotAsset?.base64) {
        figmaScreenshot = { format: "png", base64: screenshotAsset.base64 };
      }
    }
  }

  return {
    source: "figma-plugin",
    version: 2,
    contractVersion: "2.0",
    exportProfile: context.exportProfile,
    capabilities:
      context.exportProfile === "full"
        ? [
            "raw-geometry",
            "raw-layout",
            "raw-appearance",
            "raw-paint-effects-v1",
            "raw-text-runs",
            "raw-component-metadata",
            "asset-registry-v1",
            "responsive-frames-v1",
            "design-tokens-v1",
            "fallback-assets-v1",
            "elementor-pro",
          ]
        : [
            "raw-geometry",
            "raw-layout",
            "raw-appearance",
            "raw-component-metadata",
            "asset-registry-v1",
            "responsive-frames-v1",
            "design-tokens-v1",
          ],
    exportedAt: new Date().toISOString(),
    selection: withBreakpoints,
    assets: materializeAssets(context.assets),
    diagnosticsMode: options.diagnosticsMode === "compact" ? "compact" : "full",
    designTokens: collectDesignTokensFromExportedNodes(withBreakpoints),
    figmaScreenshot,
    saveDataset: options.saveDataset === true,
    datasetSlug: options.datasetSlug ? String(options.datasetSlug).trim() : undefined,
    useClassifier: options.useClassifier === true,
    elementorProEnabled: options.elementorProEnabled !== false,
    plannerMode: normalizePlannerMode(options.plannerMode),
    autoWordpressScreenshot: options.autoWordpressScreenshot === true,
    wordpress: options.wordpress,
  };
}

async function extractNode(node: SceneNode, context: ExportContext): Promise<ExportedNode> {
  const children = hasChildren(node)
    ? await Promise.all(node.children.map((child) => extractNode(child, context)))
    : [];
  const roleAnalysis = analyzeNodeRole(node, children);

  return {
    id: node.id,
    name: node.name,
    figmaType: node.type,
    type: roleAnalysis.role,
    role: roleAnalysis.role,
    layout: getLayout(node, children),
    bounds: getNodeBounds(node),
    text: node.type === "TEXT" ? node.characters : undefined,
    image: await exportNodeImage(node, roleAnalysis, context),
    video: await exportNodeVideo(node, roleAnalysis, context),
    semantic: {
      confidence: roleAnalysis.confidence,
      isBackgroundImage: roleAnalysis.isBackgroundImage,
      isDecorative: roleAnalysis.isDecorative,
      hasImageFill: roleAnalysis.hasImageFill,
      hasVideoFill: Boolean(roleAnalysis.hasVideoFill),
      inferredFrom: roleAnalysis.reasons,
    },
    styles: extractStyles(node),
    raw: extractRawMetadata(node, context),
    children,
  };
}

/** True if any descendant (in the already-exported tree) is user-facing copy or a CTA. */
function exportedSubtreeHasContentRoles(children: readonly ExportedNode[]): boolean {
  for (const child of children) {
    if (child.role === "heading" || child.role === "text" || child.role === "button") {
      return true;
    }
    if (Array.isArray(child.children) && child.children.length > 0) {
      if (exportedSubtreeHasContentRoles(child.children)) {
        return true;
      }
    }
  }
  return false;
}

function analyzeNodeRole(node: SceneNode, children: ExportedNode[]) {
  const reasons: string[] = [];
  const name = node.name.toLowerCase();
  const hasImage = hasImageFill(node);
  const hasVideo = hasVideoPaint(node);
  const dimensions = getNodeDimensions(node);
  const textContent = node.type === "TEXT" ? node.characters.trim() : "";
  const textChildCount = children.filter((child) => child.role === "heading" || child.role === "text").length;
  const imageChildCount = children.filter(
    (child) => child.role === "image" || child.role === "icon" || child.role === "video",
  ).length;

  if (node.type === "TEXT") {
    const fontSize = typeof node.fontSize === "number" ? node.fontSize : 0;
    const fontWeight = typeof node.fontName !== "symbol" ? fontWeightFromStyle(node.fontName.style) : 400;
    const isHeadingBySize = fontSize >= 28;
    const isHeadingByWeight = fontWeight >= 600 && textContent.length <= 90;
    const isHeadingByName = /heading|title|headline|hero/i.test(node.name);
    const role: NodeRole = isHeadingBySize || isHeadingByWeight || isHeadingByName ? "heading" : "text";

    if (isHeadingBySize) {
      reasons.push("font-size");
    }
    if (isHeadingByWeight) {
      reasons.push("font-weight");
    }
    if (isHeadingByName) {
      reasons.push("name");
    }
    if (role === "text" && textContent.length > 0) {
      reasons.push("body-text");
    }

    return {
      role,
      confidence: role === "heading" ? 0.9 : 0.88,
      isBackgroundImage: false,
      isDecorative: false,
      hasImageFill: false,
      hasVideoFill: false,
      reasons,
    };
  }

  const looksLikeButtonName = /btn|button|cta/i.test(name);
  const hasSingleTextChild = children.length > 0 && children.every((child) => child.role === "heading" || child.role === "text");
  const hasButtonShape = isContainerNode(node) && textChildCount >= 1 && textChildCount <= 2 && dimensions.width <= 360 && dimensions.height <= 120;
  const hasVisualFill = hasBackgroundFill(node);
  const hasRoundedCorners = typeof getCornerRadius(node) === "number" && (getCornerRadius(node) || 0) >= 8;

  if ((looksLikeButtonName || hasButtonShape) && hasSingleTextChild && hasVisualFill && hasRoundedCorners) {
    reasons.push(looksLikeButtonName ? "name" : "shape");
    if (hasRoundedCorners) {
      reasons.push("radius");
    }
    return {
      role: "button" as const,
      confidence: looksLikeButtonName ? 0.95 : 0.82,
      isBackgroundImage: false,
      isDecorative: false,
      hasImageFill: hasImage,
      hasVideoFill: hasVideo,
      reasons,
    };
  }

  if (hasVideo) {
    const area = dimensions.width * dimensions.height;
    const isLarge = area >= 160000;
    const hasDirectContentChildren = textChildCount > 0 || children.some((child) => child.role === "button");
    const hasContentChildren = hasDirectContentChildren || exportedSubtreeHasContentRoles(children);
    const looksLikeBackgroundName = /background|bg|hero|banner/i.test(name);
    const isBackgroundImage = hasContentChildren || (looksLikeBackgroundName && isLarge);
    const isDecorative = !hasContentChildren && area <= 30000;

    reasons.push("video-fill");
    if (hasContentChildren) {
      reasons.push("content-children");
    }
    if (isLarge) {
      reasons.push("large-area");
    }
    if (looksLikeBackgroundName) {
      reasons.push("background-name");
    }

    return {
      role: "video" as const,
      confidence: isBackgroundImage ? 0.88 : 0.86,
      isBackgroundImage,
      isDecorative,
      hasImageFill: hasImage,
      hasVideoFill: true,
      reasons,
    };
  }

  if (hasImage) {
    const area = dimensions.width * dimensions.height;
    const isLarge = area >= 160000;
    const hasDirectContentChildren = textChildCount > 0 || children.some((child) => child.role === "button");
    const hasContentChildren = hasDirectContentChildren || exportedSubtreeHasContentRoles(children);
    const looksLikeBackgroundName = /background|bg|hero|banner/i.test(name);
    const isBackgroundImage = hasContentChildren || (looksLikeBackgroundName && isLarge);
    const isDecorative = !hasContentChildren && area <= 30000;

    reasons.push("image-fill");
    if (hasContentChildren) {
      reasons.push("content-children");
    }
    if (isLarge) {
      reasons.push("large-area");
    }
    if (looksLikeBackgroundName) {
      reasons.push("background-name");
    }

    return {
      role: isDecorative ? ("icon" as const) : ("image" as const),
      confidence: isBackgroundImage ? 0.9 : 0.86,
      isBackgroundImage,
      isDecorative,
      hasImageFill: true,
      hasVideoFill: false,
      reasons,
    };
  }

  if (/icon|logo|arrow|chevron|star|check/i.test(name) && imageChildCount === 0 && textChildCount === 0) {
    reasons.push("icon-name");
    return {
      role: "icon" as const,
      confidence: 0.8,
      isBackgroundImage: false,
      isDecorative: true,
      hasImageFill: false,
      hasVideoFill: false,
      reasons,
    };
  }

  if (isContainerNode(node)) {
    reasons.push(children.length > 0 ? "container-with-children" : "container");
    return {
      role: "section" as const,
      confidence: 0.85,
      isBackgroundImage: false,
      isDecorative: false,
      hasImageFill: hasImage,
      hasVideoFill: hasVideo,
      reasons,
    };
  }

  return {
    role: "group" as const,
    confidence: 0.6,
    isBackgroundImage: false,
    isDecorative: false,
    hasImageFill: hasImage,
    hasVideoFill: hasVideo,
    reasons: ["fallback"],
  };
}

/**
 * Row/column hint from child bounds — aligned with backend `inferLayoutFromGeometry`
 * (`reconstructSelection.js`) so vertical auto-layout frames with absolute-positioned
 * columns still export as horizontal when bounds clearly form a row.
 */
function inferLayoutFromChildBounds(children: ExportedNode[]): "vertical" | "horizontal" | "none" {
  if (children.length < 2) {
    return "none";
  }

  const bounded = children.filter((child) => child?.bounds);
  if (bounded.length < 2) {
    return "none";
  }

  const xs = bounded.map((child) => Number(child.bounds.x || 0));
  const ys = bounded.map((child) => Number(child.bounds.y || 0));
  const widths = bounded.map((child) => Number(child.bounds.width || 0));
  const heights = bounded.map((child) => Number(child.bounds.height || 0));

  const horizontalSpread = Math.max(...xs) - Math.min(...xs);
  const verticalSpread = Math.max(...ys) - Math.min(...ys);
  const avgWidth = widths.reduce((sum, value) => sum + value, 0) / widths.length;
  const avgHeight = heights.reduce((sum, value) => sum + value, 0) / heights.length;

  if (horizontalSpread > avgWidth * 0.7 && verticalSpread < avgHeight * 0.9) {
    return "horizontal";
  }

  if (bounded.length >= 2 && horizontalSpread > avgWidth * 0.95 && verticalSpread < avgHeight * 1.55) {
    return "horizontal";
  }

  if (verticalSpread > avgHeight * 0.7) {
    return "vertical";
  }

  return "none";
}

function getLayout(node: SceneNode, children: ExportedNode[]): "vertical" | "horizontal" | "none" {
  const fromBounds = inferLayoutFromChildBounds(children);

  if ("layoutMode" in node && node.layoutMode === "HORIZONTAL") {
    return "horizontal";
  }

  if ("layoutMode" in node && node.layoutMode === "VERTICAL") {
    if (fromBounds === "horizontal") {
      return "horizontal";
    }
    return "vertical";
  }

  if (fromBounds !== "none") {
    return fromBounds;
  }

  return "none";
}

function resolveLineHeightToPx(lineHeight: LineHeight | PluginAPI["mixed"], fontSize: number): number | null {
  if (typeof lineHeight === "symbol") {
    return null;
  }
  if (!lineHeight || typeof lineHeight !== "object") {
    return null;
  }
  if ("unit" in lineHeight && lineHeight.unit === "AUTO") {
    return null;
  }
  if ("unit" in lineHeight && lineHeight.unit === "PIXELS" && typeof lineHeight.value === "number") {
    return lineHeight.value;
  }
  if ("unit" in lineHeight && lineHeight.unit === "PERCENT" && typeof lineHeight.value === "number" && fontSize > 0) {
    return (fontSize * lineHeight.value) / 100;
  }
  return null;
}

function resolveLetterSpacingToPx(letterSpacing: LetterSpacing | PluginAPI["mixed"], fontSize: number): number | null {
  if (typeof letterSpacing === "symbol") {
    return null;
  }
  if (!letterSpacing || typeof letterSpacing !== "object" || !("unit" in letterSpacing)) {
    return null;
  }
  if (letterSpacing.unit === "PIXELS" && typeof letterSpacing.value === "number") {
    return letterSpacing.value;
  }
  if (letterSpacing.unit === "PERCENT" && typeof letterSpacing.value === "number" && fontSize > 0) {
    return (fontSize * letterSpacing.value) / 100;
  }
  return null;
}

function isItalicFontStyle(style: string): boolean {
  const normalized = style.toLowerCase();
  return normalized.includes("italic") || normalized.includes("oblique");
}

function extractStyles(node: SceneNode): ExportedNode["styles"] {
  const styles: ExportedNode["styles"] = {
    width: "width" in node ? Math.round(node.width) : undefined,
    height: "height" in node ? Math.round(node.height) : undefined,
    fills: getPaintColors("fills" in node ? node.fills : []),
    strokes: getPaintColors("strokes" in node ? node.strokes : []),
    backgroundColor: getPaintColors("fills" in node ? node.fills : [])[0] ?? null,
    borderRadius: getCornerRadius(node),
  };

  if ("paddingTop" in node) {
    styles.padding = {
      top: node.paddingTop,
      right: node.paddingRight,
      bottom: node.paddingBottom,
      left: node.paddingLeft,
    };
  }

  if ("itemSpacing" in node) {
    styles.itemSpacing = node.itemSpacing;
  }

  if ("primaryAxisAlignItems" in node) {
    styles.primaryAxisAlignItems = node.primaryAxisAlignItems;
  }

  if ("counterAxisAlignItems" in node) {
    styles.counterAxisAlignItems = node.counterAxisAlignItems;
  }

  if ("strokeWeight" in node && typeof (node as SceneNode & { strokeWeight?: number }).strokeWeight === "number") {
    const strokeWeight = (node as SceneNode & { strokeWeight: number }).strokeWeight;
    const strokePaints = "strokes" in node ? node.strokes : [];
    const hasVisibleStroke =
      Array.isArray(strokePaints) &&
      strokePaints.some((p) => p && typeof p === "object" && (p as { visible?: boolean }).visible !== false);
    if (strokeWeight > 0 && hasVisibleStroke) {
      styles.strokeWeight = strokeWeight;
    }
  }

  if (node.type === "TEXT") {
    const fontSize = typeof node.fontSize === "number" ? node.fontSize : 0;
    styles.fontSize = fontSize > 0 ? fontSize : null;
    styles.fontFamily = typeof node.fontName !== "symbol" ? node.fontName.family : null;
    styles.fontStyle = typeof node.fontName !== "symbol" ? node.fontName.style : null;
    styles.fontWeight = typeof node.fontName !== "symbol" ? fontWeightFromStyle(node.fontName.style) : null;
    styles.lineHeight =
      typeof node.lineHeight !== "symbol" ? resolveLineHeightToPx(node.lineHeight, fontSize) : null;
    styles.letterSpacing =
      typeof node.letterSpacing !== "symbol" ? resolveLetterSpacingToPx(node.letterSpacing, fontSize) : null;
    styles.textAlign = node.textAlignHorizontal;
    styles.textCase = typeof node.textCase === "string" ? node.textCase : null;
    styles.textColor = getPaintColors(node.fills)[0] ?? null;
    styles.backgroundColor = null;
  }

  return styles;
}

function readOptionalPositiveDimension(node: SceneNode, key: "minWidth" | "maxWidth" | "minHeight" | "maxHeight"): number | undefined {
  if (!(key in node)) {
    return undefined;
  }
  const value = (node as unknown as Record<string, unknown>)[key];
  return typeof value === "number" && value > 0 ? value : undefined;
}

function extractRawMetadata(node: SceneNode, context: ExportContext): ExportedNode["raw"] {
  const constraints = "constraints" in node ? node.constraints : undefined;
  const relativeTransform = "relativeTransform" in node && Array.isArray(node.relativeTransform) ? matrixToArray(node.relativeTransform) : undefined;
  const absoluteTransform = "absoluteTransform" in node && Array.isArray(node.absoluteTransform) ? matrixToArray(node.absoluteTransform) : undefined;
  const zIndex = "parent" in node && node.parent && "children" in node.parent
    ? node.parent.children.findIndex((child) => child.id === node.id)
    : null;

  return {
    geometry: {
      rotation: "rotation" in node && typeof node.rotation === "number" ? node.rotation : null,
      relativeTransform,
      absoluteTransform,
      zIndex,
    },
    layout: {
      visible: node.visible !== false,
      locked: node.locked === true,
      clipsContent: "clipsContent" in node ? node.clipsContent : undefined,
      constraints: constraints
        ? {
            horizontal: constraints.horizontal,
            vertical: constraints.vertical,
          }
        : undefined,
      layoutGrow: "layoutGrow" in node ? Number(node.layoutGrow) : undefined,
      layoutAlign: "layoutAlign" in node ? String(node.layoutAlign) : undefined,
      layoutPositioning: "layoutPositioning" in node ? String(node.layoutPositioning) : undefined,
      layoutWrap: "layoutWrap" in node ? String(node.layoutWrap) : undefined,
      primaryAxisSizingMode: "primaryAxisSizingMode" in node ? String(node.primaryAxisSizingMode) : undefined,
      counterAxisSizingMode: "counterAxisSizingMode" in node ? String(node.counterAxisSizingMode) : undefined,
      layoutSizingHorizontal: "layoutSizingHorizontal" in node ? String(node.layoutSizingHorizontal) : undefined,
      layoutSizingVertical: "layoutSizingVertical" in node ? String(node.layoutSizingVertical) : undefined,
      minWidth: readOptionalPositiveDimension(node, "minWidth"),
      maxWidth: readOptionalPositiveDimension(node, "maxWidth"),
      minHeight: readOptionalPositiveDimension(node, "minHeight"),
      maxHeight: readOptionalPositiveDimension(node, "maxHeight"),
    },
    appearance: {
      opacity: "opacity" in node ? Number(node.opacity) : undefined,
      blendMode: "blendMode" in node ? String(node.blendMode) : undefined,
    },
    paint: context.exportProfile === "full"
      ? {
          fills: serializePaints("fills" in node ? node.fills : []),
          strokes: serializePaints("strokes" in node ? node.strokes : []),
          effects: serializeEffects("effects" in node ? node.effects : []),
        }
      : undefined,
    text: context.exportProfile === "full" && node.type === "TEXT" ? { runs: extractTextRuns(node) } : undefined,
    component: extractComponentMetadata(node),
  };
}

function matrixToArray(matrix: Transform): number[][] {
  return matrix.map((row) => [Number(row[0]), Number(row[1]), Number(row[2])]);
}

function extractTextRuns(node: TextNode) {
  try {
    const segments = node.getStyledTextSegments([
      "fontName",
      "fontSize",
      "fills",
      "textDecoration",
      "lineHeight",
      "letterSpacing",
      "textCase",
    ]);

    return segments
      .map((segment) => {
        const text = String(node.characters.slice(segment.start, segment.end) || "");
        if (!text) {
          return null;
        }

        const fontStyle = typeof segment.fontName !== "symbol" ? String(segment.fontName.style || "") : "";
        const segmentFontSize =
          typeof segment.fontSize === "number"
            ? segment.fontSize
            : typeof node.fontSize === "number"
              ? node.fontSize
              : 0;
        return {
          text,
          fontFamily: typeof segment.fontName !== "symbol" ? segment.fontName.family : null,
          fontWeight: typeof segment.fontName !== "symbol" ? fontWeightFromStyle(fontStyle) : null,
          fontSize: typeof segment.fontSize === "number" ? segment.fontSize : null,
          textColor: extractFirstSolidColor(segment.fills),
          textDecoration: segment.textDecoration ? String(segment.textDecoration) : null,
          lineHeight: resolveLineHeightToPx(segment.lineHeight, segmentFontSize),
          letterSpacing: resolveLetterSpacingToPx(segment.letterSpacing, segmentFontSize),
          textCase: typeof segment.textCase === "string" ? segment.textCase : null,
          italic: fontStyle ? isItalicFontStyle(fontStyle) : false,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  } catch (_error) {
    return [];
  }
}

function extractFirstSolidColor(paints: readonly Paint[] | PluginAPI["mixed"]) {
  const colors = getPaintColors(paints);
  return colors[0] ?? null;
}

function serializePaints(paints: readonly Paint[] | PluginAPI["mixed"]) {
  if (!Array.isArray(paints)) {
    return [];
  }

  return paints.map((paint) => {
    const base = {
      type: paint.type,
      visible: paint.visible !== false,
      opacity: "opacity" in paint && typeof paint.opacity === "number" ? paint.opacity : undefined,
      blendMode: "blendMode" in paint ? String(paint.blendMode) : undefined,
    };

    if (paint.type === "SOLID") {
      return {
        ...base,
        color: rgbaToHex(paint.color, paint.opacity),
      };
    }

    if (paint.type === "GRADIENT_LINEAR" || paint.type === "GRADIENT_RADIAL" || paint.type === "GRADIENT_ANGULAR" || paint.type === "GRADIENT_DIAMOND") {
      const gp = paint as GradientPaint;
      const gradientTransform = Array.isArray(gp.gradientTransform)
        ? gp.gradientTransform.map((row) => [Number(row[0]), Number(row[1]), Number(row[2])])
        : undefined;
      return {
        ...base,
        gradientStops: paint.gradientStops.map((stop: ColorStop) => ({
          position: stop.position,
          color: rgbaToHex({ r: stop.color.r, g: stop.color.g, b: stop.color.b }, stop.color.a),
        })),
        ...(gradientTransform ? { gradientTransform } : {}),
      };
    }

    if (paint.type === "IMAGE") {
      return {
        ...base,
        imageHash: paint.imageHash || undefined,
        scaleMode: paint.scaleMode || undefined,
      };
    }

    if (paint.type === "VIDEO") {
      const vp = paint as VideoPaint;
      return {
        ...base,
        scaleMode: vp.scaleMode,
        videoHash: vp.videoHash || undefined,
      };
    }

    return base;
  });
}

function serializeEffects(effects: readonly Effect[] | PluginAPI["mixed"]) {
  if (!Array.isArray(effects)) {
    return [];
  }

  return effects.map((effect) => ({
    type: effect.type,
    visible: effect.visible !== false,
    radius: "radius" in effect && typeof effect.radius === "number" ? effect.radius : undefined,
    spread: "spread" in effect && typeof effect.spread === "number" ? effect.spread : undefined,
    blendMode: "blendMode" in effect ? String(effect.blendMode) : undefined,
    color: "color" in effect && effect.color
      ? rgbaToHex({ r: effect.color.r, g: effect.color.g, b: effect.color.b }, effect.color.a)
      : undefined,
    offset: "offset" in effect && effect.offset
      ? { x: Number(effect.offset.x), y: Number(effect.offset.y) }
      : undefined,
  }));
}

function extractComponentMetadata(node: SceneNode): ExportedNode["raw"]["component"] {
  const isInstance = node.type === "INSTANCE";
  const componentId = "mainComponent" in node && node.mainComponent ? node.mainComponent.id : undefined;
  const componentSetId =
    "mainComponent" in node &&
    node.mainComponent &&
    "parent" in node.mainComponent &&
    node.mainComponent.parent &&
    node.mainComponent.parent.type === "COMPONENT_SET"
      ? node.mainComponent.parent.id
      : undefined;
  const variantProperties =
    "variantProperties" in node && node.variantProperties
      ? Object.fromEntries(Object.entries(node.variantProperties).map(([key, value]) => [key, String(value)]))
      : undefined;

  return {
    isInstance,
    componentId,
    componentSetId,
    variantProperties: variantProperties && Object.keys(variantProperties).length > 0 ? variantProperties : undefined,
  };
}

function registerAsset(bytes: Uint8Array, nodeId: string, context: ExportContext) {
  const base64 = uint8ToBase64(bytes);
  const assetRef = `asset_${hashBase64(base64)}`;
  const existing = context.assets.get(assetRef);
  if (existing) {
    if (!existing.nodeIds.includes(nodeId)) {
      existing.nodeIds.push(nodeId);
    }
    return assetRef;
  }

  context.assets.set(assetRef, {
    format: "png",
    base64,
    byteLength: bytes.length,
    nodeIds: [nodeId],
  });
  return assetRef;
}

function materializeAssets(assets: ExportContext["assets"]): ExportPayload["assets"] {
  const result: ExportPayload["assets"] = {};
  for (const [key, value] of assets.entries()) {
    result[key] = value;
  }
  return result;
}

function hashBase64(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

async function exportNodeImage(
  node: SceneNode,
  roleAnalysis: ReturnType<typeof analyzeNodeRole>,
  context: ExportContext,
) {
  if (!canExportAsImage(node, roleAnalysis)) {
    return undefined;
  }

  const bytes = await node.exportAsync({
    format: "PNG",
    constraint: { type: "SCALE", value: 1 },
  });

  return {
    format: "png" as const,
    assetRef: registerAsset(bytes, node.id, context),
    scaleMode: getPrimaryImageFillScaleMode(node),
    alt: resolveExportImageAlt(node, roleAnalysis),
  };
}

async function exportNodeVideo(
  node: SceneNode,
  roleAnalysis: ReturnType<typeof analyzeNodeRole>,
  context: ExportContext,
): Promise<ExportedNode["video"] | undefined> {
  if (roleAnalysis.role !== "video" && !hasVideoPaint(node)) {
    return undefined;
  }

  const videoPaint = getFirstVisibleVideoPaint(node);
  const bytes = await node.exportAsync({
    format: "PNG",
    constraint: { type: "SCALE", value: 1 },
  });

  return {
    videoHash: videoPaint?.videoHash ?? null,
    scaleMode: videoPaint ? videoPaint.scaleMode : undefined,
    poster: {
      format: "png",
      assetRef: registerAsset(bytes, node.id, context),
    },
  };
}

function canExportAsImage(node: SceneNode, roleAnalysis: ReturnType<typeof analyzeNodeRole>) {
  if (roleAnalysis.role === "video") {
    return false;
  }
  if (roleAnalysis.isBackgroundImage && hasChildren(node) && node.children.length > 0) {
    return false;
  }
  return roleAnalysis.hasImageFill || roleAnalysis.role === "image" || roleAnalysis.role === "icon";
}

function hasChildren(node: SceneNode): node is SceneNode & ChildrenMixin {
  return "children" in node;
}

function isContainerNode(node: SceneNode) {
  return node.type === "FRAME" || node.type === "GROUP" || node.type === "COMPONENT" || node.type === "INSTANCE";
}

function isImageNode(node: SceneNode) {
  return (hasImageFill(node) || /img|image|photo|hero|banner|mockup/i.test(node.name)) && !hasVideoPaint(node);
}

function isVideoNode(node: SceneNode) {
  return hasVideoPaint(node) || /\bvideo\b|loop|\.mp4|\.webm|hero-video|videoplayer/i.test(node.name);
}

function hasImageFill(node: SceneNode) {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return false;
  }

  return node.fills.some((paint) => paint.type === "IMAGE" && paint.visible !== false);
}

function hasVideoPaint(node: SceneNode) {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return false;
  }

  return node.fills.some((paint) => paint.type === "VIDEO" && paint.visible !== false);
}

function getFirstVisibleVideoPaint(node: SceneNode): VideoPaint | null {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return null;
  }

  const found = node.fills.find(
    (paint): paint is VideoPaint =>
      Boolean(paint && typeof paint === "object" && paint.type === "VIDEO" && paint.visible !== false),
  );
  return found || null;
}

function getPrimaryImageFillScaleMode(node: SceneNode): string | undefined {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return undefined;
  }

  const paint = node.fills.find(
    (item): item is ImagePaint =>
      typeof item === "object" && item !== null && item.type === "IMAGE" && item.visible !== false,
  );

  if (!paint || paint.type !== "IMAGE") {
    return undefined;
  }

  return typeof paint.scaleMode === "string" ? paint.scaleMode : undefined;
}

function resolveExportImageAlt(node: SceneNode, roleAnalysis: { isDecorative?: boolean }): string {
  if (roleAnalysis.isDecorative) {
    return "";
  }

  const name = String(node.name || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!name) {
    return "";
  }

  return name.length > 240 ? `${name.slice(0, 237)}...` : name;
}

function hasBackgroundFill(node: SceneNode) {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return false;
  }

  return node.fills.some((paint) => paint.visible !== false && (paint.type === "SOLID" || paint.type === "GRADIENT_LINEAR" || paint.type === "GRADIENT_RADIAL"));
}

function minHalfEdgeForRadius(node: SceneNode): number {
  if (!("width" in node) || !("height" in node)) {
    return 1e6;
  }
  return Math.max(0, Math.min(node.width, node.height) / 2);
}

/**
 * Figma returns `figma.mixed` for independent corners; a bare `cornerRadius` read can also
 * surface corrupt huge numbers. Clamp to physical bounds so Elementor gets sane values.
 */
function getCornerRadius(node: SceneNode): number | null {
  if (!("cornerRadius" in node)) {
    return null;
  }

  type Cornered = SceneNode & {
    topLeftRadius?: number;
    topRightRadius?: number;
    bottomRightRadius?: number;
    bottomLeftRadius?: number;
  };
  const holder = node as Cornered;
  const cr = holder.cornerRadius;

  let raw: number | null = null;
  if (cr === figma.mixed) {
    const corners = [holder.topLeftRadius, holder.topRightRadius, holder.bottomRightRadius, holder.bottomLeftRadius].filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v),
    );
    if (corners.length === 0) {
      return null;
    }
    raw = corners.reduce((a, b) => a + b, 0) / corners.length;
  } else if (typeof cr === "number" && Number.isFinite(cr) && cr >= 0) {
    raw = cr;
  } else {
    return null;
  }

  const rounded = Math.round(raw);
  const maxHalf = minHalfEdgeForRadius(node);
  if (rounded > 10_000) {
    return Math.round(Math.min(maxHalf, 999));
  }
  return Math.round(Math.min(rounded, maxHalf));
}

function getNodeDimensions(node: SceneNode) {
  return {
    width: "width" in node ? Math.round(node.width) : 0,
    height: "height" in node ? Math.round(node.height) : 0,
  };
}

function getNodeBounds(node: SceneNode) {
  return {
    x: "x" in node ? Math.round(node.x) : 0,
    y: "y" in node ? Math.round(node.y) : 0,
    width: "width" in node ? Math.round(node.width) : 0,
    height: "height" in node ? Math.round(node.height) : 0,
  };
}

function getPaintColors(paints: readonly Paint[] | PluginAPI["mixed"]) {
  if (!Array.isArray(paints)) {
    return [];
  }

  return paints
    .filter((paint): paint is SolidPaint => paint.type === "SOLID" && paint.visible !== false)
    .map((paint) => rgbaToHex(paint.color, paint.opacity));
}

function rgbaToHex(color: RGB, opacity = 1) {
  const red = Math.round(color.r * 255)
    .toString(16)
    .padStart(2, "0");
  const green = Math.round(color.g * 255)
    .toString(16)
    .padStart(2, "0");
  const blue = Math.round(color.b * 255)
    .toString(16)
    .padStart(2, "0");
  const alpha = Math.round(opacity * 255)
    .toString(16)
    .padStart(2, "0");

  return `#${red}${green}${blue}${alpha}`;
}

function fontWeightFromStyle(style: string) {
  const normalized = style.toLowerCase().replace(/\s+/g, "");

  if (normalized.includes("thin")) {
    return 100;
  }

  if (normalized.includes("extralight") || normalized.includes("ultralight")) {
    return 200;
  }

  if (normalized.includes("light")) {
    return 300;
  }

  if (normalized.includes("medium")) {
    return 500;
  }

  if (normalized.includes("semibold") || normalized.includes("demibold")) {
    return 600;
  }

  if (normalized.includes("extrabold") || normalized.includes("ultrabold")) {
    return 800;
  }

  if (normalized.includes("black") || normalized.includes("heavy")) {
    return 900;
  }

  if (normalized.includes("bold")) {
    return 700;
  }

  return 400;
}

function uint8ToBase64(bytes: Uint8Array) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let result = "";
  let index = 0;

  while (index < bytes.length) {
    const remaining = bytes.length - index;
    const byte1 = bytes[index++];
    const byte2 = remaining > 1 ? bytes[index++] : 0;
    const byte3 = remaining > 2 ? bytes[index++] : 0;

    const chunk = (byte1 << 16) | (byte2 << 8) | byte3;
    const enc1 = (chunk >> 18) & 63;
    const enc2 = (chunk >> 12) & 63;
    const enc3 = (chunk >> 6) & 63;
    const enc4 = chunk & 63;

    result += alphabet[enc1];
    result += alphabet[enc2];
    result += remaining > 1 ? alphabet[enc3] : "=";
    result += remaining > 2 ? alphabet[enc4] : "=";
  }

  return result;
}
