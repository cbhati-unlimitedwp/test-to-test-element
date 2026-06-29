"use strict";
var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};

// utils/breakpointConvention.ts
function inferBreakpointFromFrameName(name) {
  const normalized = String(name || "").trim().toLowerCase().replace(/[_-]+/g, " ");
  if (!normalized) {
    return null;
  }
  if (/\bdesktop\b/.test(normalized) || normalized === "dt" || normalized === "web" || normalized === "lg") {
    return "desktop";
  }
  if (/\btablet\b/.test(normalized) || normalized === "tab" || normalized === "ipad" || normalized === "md") {
    return "tablet";
  }
  if (/\bmobile\b/.test(normalized) || /\bphone\b/.test(normalized) || normalized === "mobi" || normalized === "sm") {
    return "mobile";
  }
  return null;
}

// utils/designTokens.ts
var MAX_COLORS = 24;
var MAX_TYPOGRAPHY = 16;
function normalizeColor(value) {
  if (value == null) {
    return null;
  }
  const raw = String(value).trim();
  if (!raw) {
    return null;
  }
  if (/^#[0-9a-f]{3,8}$/i.test(raw)) {
    return raw.toLowerCase();
  }
  if (/^rgba?\(/i.test(raw)) {
    return raw.replace(/\s+/g, "");
  }
  return null;
}
function collectDesignTokensFromExportedNodes(nodes) {
  const colorMap = /* @__PURE__ */ new Map();
  const typoMap = /* @__PURE__ */ new Map();
  function walk(list) {
    for (const node of list) {
      const styles = node.styles || {};
      const textColor = normalizeColor(styles.textColor);
      if (textColor) {
        const entry = colorMap.get(textColor) || { hex: textColor, roles: /* @__PURE__ */ new Set(), count: 0 };
        entry.roles.add("text");
        entry.count += 1;
        colorMap.set(textColor, entry);
      }
      const backgroundColor = normalizeColor(styles.backgroundColor);
      if (backgroundColor) {
        const entry = colorMap.get(backgroundColor) || { hex: backgroundColor, roles: /* @__PURE__ */ new Set(), count: 0 };
        entry.roles.add("background");
        entry.count += 1;
        colorMap.set(backgroundColor, entry);
      }
      const family = String(styles.fontFamily || "").trim();
      const size = Number(styles.fontSize);
      if (family && Number.isFinite(size) && size > 0) {
        const weight = Number(styles.fontWeight);
        const lineHeight = Number(styles.lineHeight);
        const key = [
          family,
          Math.round(size * 100) / 100,
          Number.isFinite(weight) ? weight : "",
          Number.isFinite(lineHeight) ? Math.round(lineHeight * 100) / 100 : ""
        ].join("|");
        const prev = typoMap.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          typoMap.set(key, __spreadProps(__spreadValues(__spreadValues({
            id: "",
            fontFamily: family,
            fontSize: size
          }, Number.isFinite(weight) ? { fontWeight: weight } : {}), Number.isFinite(lineHeight) ? { lineHeight } : {}), {
            count: 1
          }));
        }
      }
      walk(node.children || []);
    }
  }
  walk(nodes);
  const colors = [...colorMap.values()].sort((a, b) => b.count - a.count).slice(0, MAX_COLORS).map((entry, index) => ({
    id: `color-${index + 1}`,
    hex: entry.hex,
    roles: [...entry.roles].sort()
  }));
  const typography = [...typoMap.values()].sort((a, b) => b.count - a.count).slice(0, MAX_TYPOGRAPHY).map((entry, index) => __spreadValues(__spreadValues({
    id: `type-${index + 1}`,
    fontFamily: entry.fontFamily,
    fontSize: entry.fontSize
  }, entry.fontWeight != null ? { fontWeight: entry.fontWeight } : {}), entry.lineHeight != null ? { lineHeight: entry.lineHeight } : {}));
  return { version: "1.0", colors, typography };
}

// utils/fallbackExport.ts
var VECTOR_NODE_TYPES = /* @__PURE__ */ new Set([
  "VECTOR",
  "BOOLEAN_OPERATION",
  "STAR",
  "LINE",
  "ELLIPSE",
  "POLYGON"
]);
var CONTAINER_TYPES = /* @__PURE__ */ new Set(["FRAME", "GROUP", "COMPONENT", "INSTANCE", "SECTION"]);
var MAX_FALLBACK_PNG_NODES = 55;
var MAX_FALLBACK_DEPTH = 4;
var MAX_SVG_VECTOR_EXPORTS = 25;
function fallbackAssetRefForNodeId(nodeId) {
  return `fallback_${String(nodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}
function fallbackBgAssetRefForNodeId(nodeId) {
  return `fallback_bg_${String(nodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}
function fallbackSvgAssetRefForNodeId(nodeId) {
  return `fallback_svg_${String(nodeId || "").replace(/[^a-zA-Z0-9]+/g, "_")}`;
}
var EDITABLE_BUTTON_NAME_HINTS = ["button", "btn", "cta", "link"];
var EDITABLE_IMAGE_NAME_HINTS = ["image", "img", "photo", "picture", "icon", "logo", "avatar", "banner"];
function nodeHasImageFill(node) {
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
function nodeIsLikelyEditable(node) {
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
function subtreeContainsVisibleText(node) {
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
function collectEditableDescendants(node, out) {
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
function subtreeHasVectorGraphics(node) {
  if (VECTOR_NODE_TYPES.has(node.type)) {
    return true;
  }
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.some((child) => subtreeHasVectorGraphics(child));
  }
  return false;
}
function nodeHasGradientFill(node) {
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
function nodeHasVisibleEffects(node) {
  if (!("effects" in node) || !Array.isArray(node.effects)) {
    return false;
  }
  return node.effects.some((effect) => effect && effect.visible !== false);
}
function nodeHasMaskLike(node) {
  if ("clipsContent" in node && node.clipsContent === true) {
    return true;
  }
  if (!("children" in node) || !Array.isArray(node.children)) {
    return false;
  }
  return node.children.some((child) => {
    if (!child || child.visible === false) {
      return false;
    }
    if ("isMask" in child && child.isMask === true) {
      return true;
    }
    return String(child.name || "").toLowerCase().includes("mask");
  });
}
function countAbsoluteChildren(node) {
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
function nodeHasMessyClientLayout(node) {
  if (!CONTAINER_TYPES.has(node.type)) {
    return false;
  }
  const kids = "children" in node && Array.isArray(node.children) ? node.children : [];
  if (kids.length < 3) {
    return false;
  }
  const layoutMode = "layoutMode" in node && node.layoutMode !== figma.mixed ? String(node.layoutMode || "").toUpperCase() : "";
  const noAutoLayout = layoutMode !== "HORIZONTAL" && layoutMode !== "VERTICAL";
  const absRatio = kids.length > 0 ? countAbsoluteChildren(node) / kids.length : 0;
  return noAutoLayout && (absRatio >= 0.25 || kids.length >= 5);
}
function shouldExportFallbackAsset(node, isSelectionRoot) {
  if (isSelectionRoot) {
    return true;
  }
  if (!CONTAINER_TYPES.has(node.type)) {
    return false;
  }
  return subtreeHasVectorGraphics(node) || nodeHasGradientFill(node) || nodeHasVisibleEffects(node) || nodeHasMessyClientLayout(node) || nodeHasMaskLike(node);
}
function registerFallbackRaster(node, context) {
  return __async(this, null, function* () {
    const assetRef = fallbackAssetRefForNodeId(node.id);
    if (context.assets.has(assetRef)) {
      const existing = context.assets.get(assetRef);
      if (!existing.nodeIds.includes(node.id)) {
        existing.nodeIds.push(node.id);
      }
      return assetRef;
    }
    const bytes = yield node.exportAsync({
      format: "PNG",
      // 1x keeps payload under the backend body limit when exporting full + bg-only PNGs.
      constraint: { type: "SCALE", value: 1 }
    });
    context.assets.set(assetRef, {
      format: "png",
      base64: uint8ToBase64(bytes),
      byteLength: bytes.length,
      nodeIds: [node.id]
    });
    return assetRef;
  });
}
function registerFallbackBackgroundRaster(node, context) {
  return __async(this, null, function* () {
    if (!("children" in node) || !Array.isArray(node.children)) {
      return null;
    }
    const assetRef = fallbackBgAssetRefForNodeId(node.id);
    if (context.assets.has(assetRef)) {
      const existing = context.assets.get(assetRef);
      if (!existing.nodeIds.includes(node.id)) {
        existing.nodeIds.push(node.id);
      }
      return assetRef;
    }
    const editable = [];
    collectEditableDescendants(node, editable);
    if (editable.length === 0) {
      return null;
    }
    const restorers = [];
    for (const editableNode of editable) {
      const previous = editableNode.visible;
      try {
        editableNode.visible = false;
        restorers.push(() => {
          try {
            editableNode.visible = previous;
          } catch (e) {
          }
        });
      } catch (e) {
      }
    }
    try {
      const bytes = yield node.exportAsync({
        format: "PNG",
        constraint: { type: "SCALE", value: 1 }
      });
      context.assets.set(assetRef, {
        format: "png",
        base64: uint8ToBase64(bytes),
        byteLength: bytes.length,
        nodeIds: [node.id]
      });
      return assetRef;
    } finally {
      for (const restore of restorers) {
        restore();
      }
    }
  });
}
function registerFallbackVectorSvg(node, context) {
  return __async(this, null, function* () {
    if (!VECTOR_NODE_TYPES.has(node.type)) {
      return;
    }
    const ref = fallbackSvgAssetRefForNodeId(node.id);
    if (context.assets.has(ref)) {
      return;
    }
    try {
      const bytes = yield node.exportAsync({ format: "SVG" });
      const text = new TextDecoder("utf-8").decode(bytes);
      if (!text.includes("<svg")) {
        return;
      }
      context.assets.set(ref, {
        format: "svg",
        base64: uint8ToBase64(bytes),
        byteLength: bytes.length,
        nodeIds: [node.id]
      });
    } catch (e) {
    }
  });
}
function collectVectorNodesForSvg(node, depth, maxDepth, out) {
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
function exportSelectionFallbackAssets(selection, context) {
  return __async(this, null, function* () {
    for (const root of selection) {
      const queue = [{ node: root, depth: 0 }];
      let pngCount = 0;
      while (queue.length > 0 && pngCount < MAX_FALLBACK_PNG_NODES) {
        const { node, depth } = queue.shift();
        if (depth === 0 || shouldExportFallbackAsset(node, false)) {
          yield registerFallbackRaster(node, context);
          yield registerFallbackBackgroundRaster(node, context);
          pngCount += 1;
        }
        if (depth < MAX_FALLBACK_DEPTH && "children" in node && Array.isArray(node.children)) {
          for (const child of node.children) {
            queue.push({ node: child, depth: depth + 1 });
          }
        }
      }
      const vectors = [];
      collectVectorNodesForSvg(root, 0, 4, vectors);
      let svgN = 0;
      for (const v of vectors) {
        if (svgN >= MAX_SVG_VECTOR_EXPORTS) {
          break;
        }
        yield registerFallbackVectorSvg(v, context);
        svgN += 1;
      }
    }
  });
}
function uint8ToBase64(bytes) {
  const chunkSize = 32768;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

// utils/frameScreenshot.ts
var FRAME_EXPORT_TYPES = /* @__PURE__ */ new Set(["FRAME", "GROUP", "COMPONENT", "INSTANCE", "SECTION"]);
function uint8ToBase642(bytes) {
  const chunkSize = 32768;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
function exportPrimaryFrameScreenshot(root) {
  return __async(this, null, function* () {
    if (!FRAME_EXPORT_TYPES.has(root.type)) {
      return void 0;
    }
    try {
      const bytes = yield root.exportAsync({
        format: "PNG",
        constraint: { type: "SCALE", value: 1 }
      });
      if (!bytes || bytes.length < 200) {
        return void 0;
      }
      const base64 = uint8ToBase642(bytes);
      let width;
      let height;
      if ("width" in root && "height" in root) {
        width = Number(root.width);
        height = Number(root.height);
      }
      return { format: "png", base64, width, height };
    } catch (e) {
      return void 0;
    }
  });
}

// utils/exporter.ts
function hasExportableSelection(selection) {
  return selection.some((node) => isContainerNode(node) || node.type === "TEXT" || isImageNode(node) || isVideoNode(node));
}
function normalizePlannerMode(mode) {
  const m = String(mode || "").toLowerCase();
  if (m === "editable" || m === "perfect_match" || m === "hybrid") {
    return m;
  }
  return void 0;
}
function buildExportPayload(selection, options) {
  return __async(this, null, function* () {
    if (!options.backendUrl) {
      throw new Error("Backend API URL is required.");
    }
    const context = {
      exportProfile: options.exportProfile === "fast" ? "fast" : "full",
      assets: /* @__PURE__ */ new Map()
    };
    const exportable = selection.filter(
      (node) => isContainerNode(node) || node.type === "TEXT" || isImageNode(node) || isVideoNode(node)
    );
    const exportedSelection = yield Promise.all(exportable.map((node) => extractNode(node, context)));
    if (context.exportProfile === "full") {
      yield exportSelectionFallbackAssets(exportable, context);
    }
    const withBreakpoints = exportedSelection.map((node) => __spreadProps(__spreadValues({}, node), {
      breakpoint: inferBreakpointFromFrameName(node.name)
    }));
    let figmaScreenshot;
    if (context.exportProfile === "full" && exportable[0]) {
      const frameShot = yield exportPrimaryFrameScreenshot(exportable[0]);
      if (frameShot == null ? void 0 : frameShot.base64) {
        figmaScreenshot = { format: "png", base64: frameShot.base64 };
      } else {
        const screenshotRef = fallbackAssetRefForNodeId(exportable[0].id);
        const screenshotAsset = context.assets.get(screenshotRef);
        if (screenshotAsset == null ? void 0 : screenshotAsset.base64) {
          figmaScreenshot = { format: "png", base64: screenshotAsset.base64 };
        }
      }
    }
    return {
      source: "figma-plugin",
      version: 2,
      contractVersion: "2.0",
      exportProfile: context.exportProfile,
      capabilities: context.exportProfile === "full" ? [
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
        "elementor-pro"
      ] : [
        "raw-geometry",
        "raw-layout",
        "raw-appearance",
        "raw-component-metadata",
        "asset-registry-v1",
        "responsive-frames-v1",
        "design-tokens-v1"
      ],
      exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
      selection: withBreakpoints,
      assets: materializeAssets(context.assets),
      diagnosticsMode: options.diagnosticsMode === "compact" ? "compact" : "full",
      designTokens: collectDesignTokensFromExportedNodes(withBreakpoints),
      figmaScreenshot,
      saveDataset: options.saveDataset === true,
      datasetSlug: options.datasetSlug ? String(options.datasetSlug).trim() : void 0,
      useClassifier: options.useClassifier === true,
      elementorProEnabled: options.elementorProEnabled !== false,
      plannerMode: normalizePlannerMode(options.plannerMode),
      autoWordpressScreenshot: options.autoWordpressScreenshot === true,
      wordpress: options.wordpress
    };
  });
}
function extractNode(node, context) {
  return __async(this, null, function* () {
    const children = hasChildren(node) ? yield Promise.all(node.children.map((child) => extractNode(child, context))) : [];
    const roleAnalysis = analyzeNodeRole(node, children);
    return {
      id: node.id,
      name: node.name,
      figmaType: node.type,
      type: roleAnalysis.role,
      role: roleAnalysis.role,
      layout: getLayout(node, children),
      bounds: getNodeBounds(node),
      text: node.type === "TEXT" ? node.characters : void 0,
      image: yield exportNodeImage(node, roleAnalysis, context),
      video: yield exportNodeVideo(node, roleAnalysis, context),
      semantic: {
        confidence: roleAnalysis.confidence,
        isBackgroundImage: roleAnalysis.isBackgroundImage,
        isDecorative: roleAnalysis.isDecorative,
        hasImageFill: roleAnalysis.hasImageFill,
        hasVideoFill: Boolean(roleAnalysis.hasVideoFill),
        inferredFrom: roleAnalysis.reasons
      },
      styles: extractStyles(node),
      raw: extractRawMetadata(node, context),
      children
    };
  });
}
function exportedSubtreeHasContentRoles(children) {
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
function analyzeNodeRole(node, children) {
  const reasons = [];
  const name = node.name.toLowerCase();
  const hasImage = hasImageFill(node);
  const hasVideo = hasVideoPaint(node);
  const dimensions = getNodeDimensions(node);
  const textContent = node.type === "TEXT" ? node.characters.trim() : "";
  const textChildCount = children.filter((child) => child.role === "heading" || child.role === "text").length;
  const imageChildCount = children.filter(
    (child) => child.role === "image" || child.role === "icon" || child.role === "video"
  ).length;
  if (node.type === "TEXT") {
    const fontSize = typeof node.fontSize === "number" ? node.fontSize : 0;
    const fontWeight = typeof node.fontName !== "symbol" ? fontWeightFromStyle(node.fontName.style) : 400;
    const isHeadingBySize = fontSize >= 28;
    const isHeadingByWeight = fontWeight >= 600 && textContent.length <= 90;
    const isHeadingByName = /heading|title|headline|hero/i.test(node.name);
    const role = isHeadingBySize || isHeadingByWeight || isHeadingByName ? "heading" : "text";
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
      reasons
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
      role: "button",
      confidence: looksLikeButtonName ? 0.95 : 0.82,
      isBackgroundImage: false,
      isDecorative: false,
      hasImageFill: hasImage,
      hasVideoFill: hasVideo,
      reasons
    };
  }
  if (hasVideo) {
    const area = dimensions.width * dimensions.height;
    const isLarge = area >= 16e4;
    const hasDirectContentChildren = textChildCount > 0 || children.some((child) => child.role === "button");
    const hasContentChildren = hasDirectContentChildren || exportedSubtreeHasContentRoles(children);
    const looksLikeBackgroundName = /background|bg|hero|banner/i.test(name);
    const isBackgroundImage = hasContentChildren || looksLikeBackgroundName && isLarge;
    const isDecorative = !hasContentChildren && area <= 3e4;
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
      role: "video",
      confidence: isBackgroundImage ? 0.88 : 0.86,
      isBackgroundImage,
      isDecorative,
      hasImageFill: hasImage,
      hasVideoFill: true,
      reasons
    };
  }
  if (hasImage) {
    const area = dimensions.width * dimensions.height;
    const isLarge = area >= 16e4;
    const hasDirectContentChildren = textChildCount > 0 || children.some((child) => child.role === "button");
    const hasContentChildren = hasDirectContentChildren || exportedSubtreeHasContentRoles(children);
    const looksLikeBackgroundName = /background|bg|hero|banner/i.test(name);
    const isBackgroundImage = hasContentChildren || looksLikeBackgroundName && isLarge;
    const isDecorative = !hasContentChildren && area <= 3e4;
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
      role: isDecorative ? "icon" : "image",
      confidence: isBackgroundImage ? 0.9 : 0.86,
      isBackgroundImage,
      isDecorative,
      hasImageFill: true,
      hasVideoFill: false,
      reasons
    };
  }
  if (/icon|logo|arrow|chevron|star|check/i.test(name) && imageChildCount === 0 && textChildCount === 0) {
    reasons.push("icon-name");
    return {
      role: "icon",
      confidence: 0.8,
      isBackgroundImage: false,
      isDecorative: true,
      hasImageFill: false,
      hasVideoFill: false,
      reasons
    };
  }
  if (isContainerNode(node)) {
    reasons.push(children.length > 0 ? "container-with-children" : "container");
    return {
      role: "section",
      confidence: 0.85,
      isBackgroundImage: false,
      isDecorative: false,
      hasImageFill: hasImage,
      hasVideoFill: hasVideo,
      reasons
    };
  }
  return {
    role: "group",
    confidence: 0.6,
    isBackgroundImage: false,
    isDecorative: false,
    hasImageFill: hasImage,
    hasVideoFill: hasVideo,
    reasons: ["fallback"]
  };
}
function inferLayoutFromChildBounds(children) {
  if (children.length < 2) {
    return "none";
  }
  const bounded = children.filter((child) => child == null ? void 0 : child.bounds);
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
function getLayout(node, children) {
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
function resolveLineHeightToPx(lineHeight, fontSize) {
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
    return fontSize * lineHeight.value / 100;
  }
  return null;
}
function resolveLetterSpacingToPx(letterSpacing, fontSize) {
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
    return fontSize * letterSpacing.value / 100;
  }
  return null;
}
function isItalicFontStyle(style) {
  const normalized = style.toLowerCase();
  return normalized.includes("italic") || normalized.includes("oblique");
}
function extractStyles(node) {
  var _a, _b;
  const styles = {
    width: "width" in node ? Math.round(node.width) : void 0,
    height: "height" in node ? Math.round(node.height) : void 0,
    fills: getPaintColors("fills" in node ? node.fills : []),
    strokes: getPaintColors("strokes" in node ? node.strokes : []),
    backgroundColor: (_a = getPaintColors("fills" in node ? node.fills : [])[0]) != null ? _a : null,
    borderRadius: getCornerRadius(node)
  };
  if ("paddingTop" in node) {
    styles.padding = {
      top: node.paddingTop,
      right: node.paddingRight,
      bottom: node.paddingBottom,
      left: node.paddingLeft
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
  if ("strokeWeight" in node && typeof node.strokeWeight === "number") {
    const strokeWeight = node.strokeWeight;
    const strokePaints = "strokes" in node ? node.strokes : [];
    const hasVisibleStroke = Array.isArray(strokePaints) && strokePaints.some((p) => p && typeof p === "object" && p.visible !== false);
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
    styles.lineHeight = typeof node.lineHeight !== "symbol" ? resolveLineHeightToPx(node.lineHeight, fontSize) : null;
    styles.letterSpacing = typeof node.letterSpacing !== "symbol" ? resolveLetterSpacingToPx(node.letterSpacing, fontSize) : null;
    styles.textAlign = node.textAlignHorizontal;
    styles.textCase = typeof node.textCase === "string" ? node.textCase : null;
    styles.textColor = (_b = getPaintColors(node.fills)[0]) != null ? _b : null;
    styles.backgroundColor = null;
  }
  return styles;
}
function readOptionalPositiveDimension(node, key) {
  if (!(key in node)) {
    return void 0;
  }
  const value = node[key];
  return typeof value === "number" && value > 0 ? value : void 0;
}
function extractRawMetadata(node, context) {
  const constraints = "constraints" in node ? node.constraints : void 0;
  const relativeTransform = "relativeTransform" in node && Array.isArray(node.relativeTransform) ? matrixToArray(node.relativeTransform) : void 0;
  const absoluteTransform = "absoluteTransform" in node && Array.isArray(node.absoluteTransform) ? matrixToArray(node.absoluteTransform) : void 0;
  const zIndex = "parent" in node && node.parent && "children" in node.parent ? node.parent.children.findIndex((child) => child.id === node.id) : null;
  return {
    geometry: {
      rotation: "rotation" in node && typeof node.rotation === "number" ? node.rotation : null,
      relativeTransform,
      absoluteTransform,
      zIndex
    },
    layout: {
      visible: node.visible !== false,
      locked: node.locked === true,
      clipsContent: "clipsContent" in node ? node.clipsContent : void 0,
      constraints: constraints ? {
        horizontal: constraints.horizontal,
        vertical: constraints.vertical
      } : void 0,
      layoutGrow: "layoutGrow" in node ? Number(node.layoutGrow) : void 0,
      layoutAlign: "layoutAlign" in node ? String(node.layoutAlign) : void 0,
      layoutPositioning: "layoutPositioning" in node ? String(node.layoutPositioning) : void 0,
      layoutWrap: "layoutWrap" in node ? String(node.layoutWrap) : void 0,
      primaryAxisSizingMode: "primaryAxisSizingMode" in node ? String(node.primaryAxisSizingMode) : void 0,
      counterAxisSizingMode: "counterAxisSizingMode" in node ? String(node.counterAxisSizingMode) : void 0,
      layoutSizingHorizontal: "layoutSizingHorizontal" in node ? String(node.layoutSizingHorizontal) : void 0,
      layoutSizingVertical: "layoutSizingVertical" in node ? String(node.layoutSizingVertical) : void 0,
      minWidth: readOptionalPositiveDimension(node, "minWidth"),
      maxWidth: readOptionalPositiveDimension(node, "maxWidth"),
      minHeight: readOptionalPositiveDimension(node, "minHeight"),
      maxHeight: readOptionalPositiveDimension(node, "maxHeight")
    },
    appearance: {
      opacity: "opacity" in node ? Number(node.opacity) : void 0,
      blendMode: "blendMode" in node ? String(node.blendMode) : void 0
    },
    paint: context.exportProfile === "full" ? {
      fills: serializePaints("fills" in node ? node.fills : []),
      strokes: serializePaints("strokes" in node ? node.strokes : []),
      effects: serializeEffects("effects" in node ? node.effects : [])
    } : void 0,
    text: context.exportProfile === "full" && node.type === "TEXT" ? { runs: extractTextRuns(node) } : void 0,
    component: extractComponentMetadata(node)
  };
}
function matrixToArray(matrix) {
  return matrix.map((row) => [Number(row[0]), Number(row[1]), Number(row[2])]);
}
function extractTextRuns(node) {
  try {
    const segments = node.getStyledTextSegments([
      "fontName",
      "fontSize",
      "fills",
      "textDecoration",
      "lineHeight",
      "letterSpacing",
      "textCase"
    ]);
    return segments.map((segment) => {
      const text = String(node.characters.slice(segment.start, segment.end) || "");
      if (!text) {
        return null;
      }
      const fontStyle = typeof segment.fontName !== "symbol" ? String(segment.fontName.style || "") : "";
      const segmentFontSize = typeof segment.fontSize === "number" ? segment.fontSize : typeof node.fontSize === "number" ? node.fontSize : 0;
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
        italic: fontStyle ? isItalicFontStyle(fontStyle) : false
      };
    }).filter((item) => Boolean(item));
  } catch (_error) {
    return [];
  }
}
function extractFirstSolidColor(paints) {
  var _a;
  const colors = getPaintColors(paints);
  return (_a = colors[0]) != null ? _a : null;
}
function serializePaints(paints) {
  if (!Array.isArray(paints)) {
    return [];
  }
  return paints.map((paint) => {
    const base = {
      type: paint.type,
      visible: paint.visible !== false,
      opacity: "opacity" in paint && typeof paint.opacity === "number" ? paint.opacity : void 0,
      blendMode: "blendMode" in paint ? String(paint.blendMode) : void 0
    };
    if (paint.type === "SOLID") {
      return __spreadProps(__spreadValues({}, base), {
        color: rgbaToHex(paint.color, paint.opacity)
      });
    }
    if (paint.type === "GRADIENT_LINEAR" || paint.type === "GRADIENT_RADIAL" || paint.type === "GRADIENT_ANGULAR" || paint.type === "GRADIENT_DIAMOND") {
      const gp = paint;
      const gradientTransform = Array.isArray(gp.gradientTransform) ? gp.gradientTransform.map((row) => [Number(row[0]), Number(row[1]), Number(row[2])]) : void 0;
      return __spreadValues(__spreadProps(__spreadValues({}, base), {
        gradientStops: paint.gradientStops.map((stop) => ({
          position: stop.position,
          color: rgbaToHex({ r: stop.color.r, g: stop.color.g, b: stop.color.b }, stop.color.a)
        }))
      }), gradientTransform ? { gradientTransform } : {});
    }
    if (paint.type === "IMAGE") {
      return __spreadProps(__spreadValues({}, base), {
        imageHash: paint.imageHash || void 0,
        scaleMode: paint.scaleMode || void 0
      });
    }
    if (paint.type === "VIDEO") {
      const vp = paint;
      return __spreadProps(__spreadValues({}, base), {
        scaleMode: vp.scaleMode,
        videoHash: vp.videoHash || void 0
      });
    }
    return base;
  });
}
function serializeEffects(effects) {
  if (!Array.isArray(effects)) {
    return [];
  }
  return effects.map((effect) => ({
    type: effect.type,
    visible: effect.visible !== false,
    radius: "radius" in effect && typeof effect.radius === "number" ? effect.radius : void 0,
    spread: "spread" in effect && typeof effect.spread === "number" ? effect.spread : void 0,
    blendMode: "blendMode" in effect ? String(effect.blendMode) : void 0,
    color: "color" in effect && effect.color ? rgbaToHex({ r: effect.color.r, g: effect.color.g, b: effect.color.b }, effect.color.a) : void 0,
    offset: "offset" in effect && effect.offset ? { x: Number(effect.offset.x), y: Number(effect.offset.y) } : void 0
  }));
}
function extractComponentMetadata(node) {
  const isInstance = node.type === "INSTANCE";
  const componentId = "mainComponent" in node && node.mainComponent ? node.mainComponent.id : void 0;
  const componentSetId = "mainComponent" in node && node.mainComponent && "parent" in node.mainComponent && node.mainComponent.parent && node.mainComponent.parent.type === "COMPONENT_SET" ? node.mainComponent.parent.id : void 0;
  const variantProperties = "variantProperties" in node && node.variantProperties ? Object.fromEntries(Object.entries(node.variantProperties).map(([key, value]) => [key, String(value)])) : void 0;
  return {
    isInstance,
    componentId,
    componentSetId,
    variantProperties: variantProperties && Object.keys(variantProperties).length > 0 ? variantProperties : void 0
  };
}
function registerAsset(bytes, nodeId, context) {
  const base64 = uint8ToBase643(bytes);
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
    nodeIds: [nodeId]
  });
  return assetRef;
}
function materializeAssets(assets) {
  const result = {};
  for (const [key, value] of assets.entries()) {
    result[key] = value;
  }
  return result;
}
function hashBase64(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
function exportNodeImage(node, roleAnalysis, context) {
  return __async(this, null, function* () {
    if (!canExportAsImage(node, roleAnalysis)) {
      return void 0;
    }
    const bytes = yield node.exportAsync({
      format: "PNG",
      constraint: { type: "SCALE", value: 1 }
    });
    return {
      format: "png",
      assetRef: registerAsset(bytes, node.id, context),
      scaleMode: getPrimaryImageFillScaleMode(node),
      alt: resolveExportImageAlt(node, roleAnalysis)
    };
  });
}
function exportNodeVideo(node, roleAnalysis, context) {
  return __async(this, null, function* () {
    var _a;
    if (roleAnalysis.role !== "video" && !hasVideoPaint(node)) {
      return void 0;
    }
    const videoPaint = getFirstVisibleVideoPaint(node);
    const bytes = yield node.exportAsync({
      format: "PNG",
      constraint: { type: "SCALE", value: 1 }
    });
    return {
      videoHash: (_a = videoPaint == null ? void 0 : videoPaint.videoHash) != null ? _a : null,
      scaleMode: videoPaint ? videoPaint.scaleMode : void 0,
      poster: {
        format: "png",
        assetRef: registerAsset(bytes, node.id, context)
      }
    };
  });
}
function canExportAsImage(node, roleAnalysis) {
  if (roleAnalysis.role === "video") {
    return false;
  }
  if (roleAnalysis.isBackgroundImage && hasChildren(node) && node.children.length > 0) {
    return false;
  }
  return roleAnalysis.hasImageFill || roleAnalysis.role === "image" || roleAnalysis.role === "icon";
}
function hasChildren(node) {
  return "children" in node;
}
function isContainerNode(node) {
  return node.type === "FRAME" || node.type === "GROUP" || node.type === "COMPONENT" || node.type === "INSTANCE";
}
function isImageNode(node) {
  return (hasImageFill(node) || /img|image|photo|hero|banner|mockup/i.test(node.name)) && !hasVideoPaint(node);
}
function isVideoNode(node) {
  return hasVideoPaint(node) || /\bvideo\b|loop|\.mp4|\.webm|hero-video|videoplayer/i.test(node.name);
}
function hasImageFill(node) {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return false;
  }
  return node.fills.some((paint) => paint.type === "IMAGE" && paint.visible !== false);
}
function hasVideoPaint(node) {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return false;
  }
  return node.fills.some((paint) => paint.type === "VIDEO" && paint.visible !== false);
}
function getFirstVisibleVideoPaint(node) {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return null;
  }
  const found = node.fills.find(
    (paint) => Boolean(paint && typeof paint === "object" && paint.type === "VIDEO" && paint.visible !== false)
  );
  return found || null;
}
function getPrimaryImageFillScaleMode(node) {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return void 0;
  }
  const paint = node.fills.find(
    (item) => typeof item === "object" && item !== null && item.type === "IMAGE" && item.visible !== false
  );
  if (!paint || paint.type !== "IMAGE") {
    return void 0;
  }
  return typeof paint.scaleMode === "string" ? paint.scaleMode : void 0;
}
function resolveExportImageAlt(node, roleAnalysis) {
  if (roleAnalysis.isDecorative) {
    return "";
  }
  const name = String(node.name || "").trim().replace(/\s+/g, " ");
  if (!name) {
    return "";
  }
  return name.length > 240 ? `${name.slice(0, 237)}...` : name;
}
function hasBackgroundFill(node) {
  if (!("fills" in node) || !Array.isArray(node.fills)) {
    return false;
  }
  return node.fills.some((paint) => paint.visible !== false && (paint.type === "SOLID" || paint.type === "GRADIENT_LINEAR" || paint.type === "GRADIENT_RADIAL"));
}
function minHalfEdgeForRadius(node) {
  if (!("width" in node) || !("height" in node)) {
    return 1e6;
  }
  return Math.max(0, Math.min(node.width, node.height) / 2);
}
function getCornerRadius(node) {
  if (!("cornerRadius" in node)) {
    return null;
  }
  const holder = node;
  const cr = holder.cornerRadius;
  let raw = null;
  if (cr === figma.mixed) {
    const corners = [holder.topLeftRadius, holder.topRightRadius, holder.bottomRightRadius, holder.bottomLeftRadius].filter(
      (v) => typeof v === "number" && Number.isFinite(v)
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
  if (rounded > 1e4) {
    return Math.round(Math.min(maxHalf, 999));
  }
  return Math.round(Math.min(rounded, maxHalf));
}
function getNodeDimensions(node) {
  return {
    width: "width" in node ? Math.round(node.width) : 0,
    height: "height" in node ? Math.round(node.height) : 0
  };
}
function getNodeBounds(node) {
  return {
    x: "x" in node ? Math.round(node.x) : 0,
    y: "y" in node ? Math.round(node.y) : 0,
    width: "width" in node ? Math.round(node.width) : 0,
    height: "height" in node ? Math.round(node.height) : 0
  };
}
function getPaintColors(paints) {
  if (!Array.isArray(paints)) {
    return [];
  }
  return paints.filter((paint) => paint.type === "SOLID" && paint.visible !== false).map((paint) => rgbaToHex(paint.color, paint.opacity));
}
function rgbaToHex(color, opacity = 1) {
  const red = Math.round(color.r * 255).toString(16).padStart(2, "0");
  const green = Math.round(color.g * 255).toString(16).padStart(2, "0");
  const blue = Math.round(color.b * 255).toString(16).padStart(2, "0");
  const alpha = Math.round(opacity * 255).toString(16).padStart(2, "0");
  return `#${red}${green}${blue}${alpha}`;
}
function fontWeightFromStyle(style) {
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
function uint8ToBase643(bytes) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let result = "";
  let index = 0;
  while (index < bytes.length) {
    const remaining = bytes.length - index;
    const byte1 = bytes[index++];
    const byte2 = remaining > 1 ? bytes[index++] : 0;
    const byte3 = remaining > 2 ? bytes[index++] : 0;
    const chunk = byte1 << 16 | byte2 << 8 | byte3;
    const enc1 = chunk >> 18 & 63;
    const enc2 = chunk >> 12 & 63;
    const enc3 = chunk >> 6 & 63;
    const enc4 = chunk & 63;
    result += alphabet[enc1];
    result += alphabet[enc2];
    result += remaining > 1 ? alphabet[enc3] : "=";
    result += remaining > 2 ? alphabet[enc4] : "=";
  }
  return result;
}

// code.ts
figma.showUI(__html__, { width: 420, height: 720 });
figma.ui.onmessage = (message) => __async(null, null, function* () {
  if (message.type === "plugin:export-selection") {
    yield handleExport(message.payload);
  }
  if (message.type === "plugin:close") {
    figma.closePlugin();
  }
});
figma.on("selectionchange", () => {
  figma.ui.postMessage({
    type: "plugin:selection-state",
    payload: {
      count: figma.currentPage.selection.length,
      canExport: hasExportableSelection(figma.currentPage.selection)
    }
  });
});
figma.ui.postMessage({
  type: "plugin:selection-state",
  payload: {
    count: figma.currentPage.selection.length,
    canExport: hasExportableSelection(figma.currentPage.selection)
  }
});
function handleExport(options) {
  return __async(this, null, function* () {
    try {
      if (!hasExportableSelection(figma.currentPage.selection)) {
        throw new Error("Select at least one frame, group, component, or instance.");
      }
      const payload = yield buildExportPayload(figma.currentPage.selection, options);
      const response = yield fetch(options.backendUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        const text = yield response.text();
        throw new Error(text || `Request failed with status ${response.status}`);
      }
      const result = yield response.json();
      figma.ui.postMessage({
        type: "plugin:export-success",
        payload: result
      });
      figma.notify("Export completed");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Export failed";
      figma.ui.postMessage({
        type: "plugin:export-error",
        payload: { message }
      });
      figma.notify(message, { error: true });
    }
  });
}
