const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

function readJson(relativePath) {
  const filePath = path.resolve(__dirname, relativePath);
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function projectResult(result) {
  const root = result.elementorDocument.content[0];
  const childWidgetTypes = root.elements.map((item) => item.widgetType);
  const childAlignments = root.elements.map((item) => item.settings?.align);

  return {
    sourceItemCount: result.source.itemCount,
    rootFlexDirection: root.settings.flex_direction,
    rootJustifyContent: root.settings.justify_content,
    rootAlignItems: root.settings.align_items,
    childWidgetTypes,
    childAlignments,
    diagnosticNodeCount: result.diagnostics.documentSanity.stats.nodeCount,
    diagnosticMaxDepth: result.diagnostics.documentSanity.stats.maxDepth,
  };
}

function projectEqualColumnsFooterGolden(result) {
  const root = result.elementorDocument.content[0];
  return {
    sourceItemCount: result.source.itemCount,
    rootFlexDirection: root.settings.flex_direction,
    rootJustifyContent: root.settings.justify_content,
    rootGap: String(root.settings.gap || "0"),
    flexDirectionMobile: root.settings.flex_direction_mobile || null,
    flexWrap: root.settings.flex_wrap || null,
    childCount: root.elements.length,
    columnWidthPercents: root.elements.map((element) => element.settings?.width?.size),
    diagnosticNodeCount: result.diagnostics.documentSanity.stats.nodeCount,
    diagnosticMaxDepth: result.diagnostics.documentSanity.stats.maxDepth,
  };
}

function projectShadowCardGolden(result) {
  const root = result.elementorDocument.content[0];
  return {
    sourceItemCount: result.source.itemCount,
    boxShadowType: root.settings.box_shadow_box_shadow_type || null,
    boxShadowBlur: root.settings.box_shadow?.blur ?? null,
    diagnosticNodeCount: result.diagnostics.documentSanity.stats.nodeCount,
    diagnosticMaxDepth: result.diagnostics.documentSanity.stats.maxDepth,
  };
}

test("golden: simple heading maps to centered title row", () => {
  const payload = readJson("./fixtures/simple-heading-input.json");
  const expected = readJson("./golden/simple-heading-projection.json");
  const result = convertSelectionToElementor(payload);

  assert.deepEqual(projectResult(result), expected);
  assert.ok(Array.isArray(result.diagnostics.warnings));
});

test("golden: stacked content maps to heading and text", () => {
  const payload = readJson("./fixtures/stacked-content-input.json");
  const expected = readJson("./golden/stacked-content-projection.json");
  const result = convertSelectionToElementor(payload);

  assert.deepEqual(projectResult(result), expected);
  const root = result.elementorDocument.content[0];
  assert.equal(root.settings.gap, "24", "Phase 3: flex column uses itemSpacing as Elementor gap when > 0");
  assert.ok(Array.isArray(result.diagnostics.warnings));
});

test("golden: equal-width footer row layout projection", () => {
  const payload = readJson("./fixtures/equal-footer-input.json");
  const expected = readJson("./golden/equal-footer-projection.json");
  const result = convertSelectionToElementor(payload);

  assert.deepEqual(projectEqualColumnsFooterGolden(result), expected);
  assert.ok(Array.isArray(result.diagnostics.warnings));
});

test("golden: card with drop shadow projection", () => {
  const payload = readJson("./fixtures/shadow-card-input.json");
  const expected = readJson("./golden/shadow-card-projection.json");
  const result = convertSelectionToElementor(payload);

  assert.deepEqual(projectShadowCardGolden(result), expected);
  assert.ok(Array.isArray(result.diagnostics.warnings));
});

test("schema validation rejects payload with empty selection", () => {
  assert.throws(
    () => convertSelectionToElementor({ exportedAt: "2026-04-28T00:00:00.000Z", selection: [] }),
    /non-empty selection array|Invalid payload/,
  );
});

test("payload contract metadata is surfaced in source", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: ["asset-registry-v1", "raw-component-metadata"],
    selection: [makeCardNode("contract-card", 40)],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.source.contractVersion, "2.0");
  assert.deepEqual(result.source.capabilities, ["asset-registry-v1", "raw-component-metadata"]);
  assert.equal(result.diagnostics.capabilities.contractVersion, "2.0");
  assert.ok(Array.isArray(result.diagnostics.capabilities.recommendedCapabilities));
  assert.ok(result.diagnostics.capabilities.supportsContractVersions.includes("2.0"));
  assert.equal(result.diagnostics.capabilities.exportProfile, "custom");
});

test("legacy payload emits capability upgrade warning", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [makeCardNode("legacy-card", 40)],
  };

  const result = convertSelectionToElementor(payload);
  assert.ok(result.diagnostics.warnings.some((warning) => warning.includes("Legacy payload contract detected")));
  assert.ok(Array.isArray(result.diagnostics.capabilities.upgradeHints));
  assert.ok(result.diagnostics.capabilities.upgradeHints.some((hint) => hint.includes("contractVersion 2.0")));
});

test("fast profile payload surfaces reduced fidelity diagnostics", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: [
      "raw-geometry",
      "raw-layout",
      "raw-appearance",
      "raw-component-metadata",
      "asset-registry-v1",
    ],
    selection: [makeCardNode("fast-card", 40)],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.capabilities.exportProfile, "fast");
  assert.deepEqual(result.diagnostics.capabilities.reducedFidelityAreas, ["paint-effects", "rich-text-runs"]);
  assert.ok(result.diagnostics.warnings.some((warning) => warning.includes("Fast export profile active")));
  assert.ok(
    result.diagnostics.capabilities.upgradeHints.some((hint) => hint.includes("Disable Fast mode in plugin UI")),
  );
});

test("data integrity warns when raw-text-runs is declared but text layers lack raw.text.runs", () => {
  const payload = {
    exportedAt: "2026-05-12T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: [
      "raw-geometry",
      "raw-layout",
      "raw-appearance",
      "raw-paint-effects-v1",
      "raw-text-runs",
      "raw-component-metadata",
      "asset-registry-v1",
    ],
    selection: [
      {
        id: "integrity-root",
        name: "Root",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 400, height: 200 },
        styles: { width: 400, height: 200 },
        raw: { paint: { fills: [], strokes: [], effects: [] } },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "integrity-heading",
            name: "Title",
            figmaType: "TEXT",
            type: "text",
            role: "heading",
            text: "Hello without runs",
            layout: "none",
            bounds: { x: 0, y: 0, width: 200, height: 32 },
            styles: { width: 200, height: 32, fontSize: 24 },
            semantic: { role: "heading", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.dataIntegrity.textMissingRuns, 1);
  assert.equal(result.diagnostics.dataIntegrity.textRunsCapabilityMismatch, true);
  assert.ok(result.diagnostics.warnings.some((w) => w.includes("Data integrity") && w.includes("raw.text.runs")));
});

test("data integrity warns when full export capabilities are declared but raw.paint is absent everywhere", () => {
  const payload = {
    exportedAt: "2026-05-12T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: [
      "raw-geometry",
      "raw-layout",
      "raw-appearance",
      "raw-paint-effects-v1",
      "raw-text-runs",
      "raw-component-metadata",
      "asset-registry-v1",
    ],
    selection: [
      {
        id: "no-paint-root",
        name: "Root",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 200, height: 100 },
        styles: { width: 200, height: 100 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.dataIntegrity.paintCapabilityMismatch, true);
  assert.ok(result.diagnostics.warnings.some((w) => w.includes("Data integrity") && w.includes("raw.paint")));
});

test("compact diagnostics mode strips heavy diagnostic arrays", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    diagnosticsMode: "compact",
    capabilities: ["raw-paint-effects-v1", "asset-registry-v1"],
    assets: {
      asset_one: {
        format: "png",
        base64: "Zm9v",
      },
    },
    selection: [
      {
        id: "compact-root",
        name: "Compact Root",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 600, height: 400 },
        styles: { width: 600, height: 400 },
        raw: {
          paint: {
            fills: [{ type: "GRADIENT_LINEAR", blendMode: "MULTIPLY" }],
            strokes: [],
            effects: [{ type: "DROP_SHADOW", radius: 8 }],
          },
        },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "compact-image",
            name: "Missing Ref Image",
            type: "image",
            role: "image",
            layout: "none",
            bounds: { x: 10, y: 10, width: 200, height: 120 },
            image: { format: "png", assetRef: "asset_missing", scaleMode: "FILL" },
            styles: { width: 200, height: 120 },
            semantic: { role: "image", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.meta.mode, "compact");
  assert.equal(result.diagnostics.paintFidelity.totals.effects, 1);
  assert.equal(result.diagnostics.assets.unresolvedRefCount, 1);
  assert.deepEqual(result.diagnostics.paintFidelity.nodesWithEffects, []);
  assert.deepEqual(result.diagnostics.paintFidelity.nodesWithGradientPaints, []);
  assert.deepEqual(result.diagnostics.paintFidelity.nodesWithAdvancedBlendModes, []);
  assert.deepEqual(result.diagnostics.assets.unresolvedRefs, []);
  assert.deepEqual(result.diagnostics.richText.truncatedNodes, []);
  assert.equal(result.diagnostics.mapping.imageScaleModeKindCount, 1);
  assert.equal(result.diagnostics.mapping.figmaVideoLayerCount, 0);
  assert.ok(!Object.prototype.hasOwnProperty.call(result.diagnostics.mapping, "imageScaleModeHistogram"));
  assert.equal(result.diagnostics.ir.irVersion, "1.0");
  assert.ok(result.diagnostics.ir.kindCounts);
  assert.ok(result.diagnostics.ir.patternCounts);
  assert.equal(result.diagnostics.ir.patternCounts.generic, 2);
  assert.ok(result.diagnostics.ir.supportedV1Counts);
  assert.equal(result.diagnostics.ir.supportedV1Counts.images_and_video, 1);
  assert.ok(!Object.prototype.hasOwnProperty.call(result.diagnostics.ir, "roots"));
});

test("video layer maps to Elementor video widget with poster and mapping diagnostics", () => {
  const tinyPng =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    contractVersion: "2.0",
    selection: [
      {
        id: "vid-1",
        name: "Hero video",
        type: "rectangle",
        role: "video",
        figmaType: "RECTANGLE",
        layout: "none",
        bounds: { x: 0, y: 0, width: 640, height: 360 },
        styles: { width: 640, height: 360 },
        video: {
          videoHash: "abc123",
          scaleMode: "FILL",
          poster: { format: "png", base64: tinyPng },
        },
        semantic: {
          role: "video",
          confidence: 0.9,
          hasVideoFill: true,
          hasImageFill: false,
          isBackgroundImage: false,
          isDecorative: false,
          inferredFrom: ["fixture"],
        },
        raw: {
          paint: {
            fills: [{ type: "VIDEO", visible: true, scaleMode: "FILL", videoHash: "abc123" }],
          },
        },
        children: [],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.mapping.figmaVideoLayerCount, 1);
  assert.ok(result.diagnostics.warnings.some((w) => w.includes("video layer")));

  const root = result.elementorDocument.content[0];
  const vid = root.elements[0];
  assert.equal(vid.elType, "widget");
  assert.equal(vid.widgetType, "video");
  assert.equal(vid.settings.video_type, "hosted");
  assert.equal(vid.settings.insert_url, "yes");
  assert.ok(String(vid.settings.image_overlay?.url || "").startsWith("data:image/png"));
  assert.ok(String(vid.settings.poster?.url || "").startsWith("data:image/png"));
});

test("hero frame with image fill and text children maps as container with widgets, not one composite image", () => {
  const tinyPng =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    contractVersion: "2.0",
    selection: [
      {
        id: "hero-frame",
        name: "Hero Banner",
        type: "frame",
        role: "image",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 1200, height: 600 },
        styles: {
          width: 1200,
          height: 600,
          fills: [{ color: "#ccccccff" }],
        },
        image: { format: "png", base64: tinyPng },
        semantic: {
          role: "image",
          confidence: 0.9,
          isBackgroundImage: true,
          hasImageFill: true,
          isDecorative: false,
          inferredFrom: ["fixture"],
        },
        children: [
          {
            id: "hero-h",
            name: "Headline",
            type: "text",
            role: "heading",
            text: "Turn Every Camera",
            layout: "none",
            bounds: { x: 40, y: 80, width: 500, height: 60 },
            styles: { width: 500, height: 60, fontSize: 40 },
            semantic: { role: "heading", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
          {
            id: "hero-product",
            name: "Server",
            type: "rectangle",
            role: "image",
            layout: "none",
            bounds: { x: 600, y: 40, width: 500, height: 520 },
            image: { format: "png", base64: tinyPng },
            styles: { width: 500, height: 520 },
            semantic: { role: "image", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.elType, "container");
  const widgetTypes = root.elements.map((element) => element.widgetType).filter(Boolean);
  assert.ok(widgetTypes.includes("heading"), "expected a heading widget from hero text layer");
  // The hero image leaf can render either as a bare image widget OR as a
  // media-column container with `background_image: cover` (the smart-mapping
  // rule when an image sits alongside text in a horizontal row). Both keep the
  // hero structurally separate from the heading; the regression to guard
  // against is collapsing the entire hero into a single image widget.
  const hasMediaSide =
    widgetTypes.includes("image") ||
    root.elements.some(
      (el) => el.elType === "container" && el.settings?.background_image?.url,
    );
  assert.ok(hasMediaSide, "expected separate media element (image widget or media-column container)");
  assert.notDeepEqual(widgetTypes, ["image"], "must not collapse hero to a single image widget");
  assert.ok(root.elements.length >= 2, "hero should expand to multiple elements, not one raster");
});

test("image-fill frame with only nested text (no direct text children) maps as container, not one image", () => {
  const tinyPng =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    contractVersion: "2.0",
    selection: [
      {
        id: "desktop-hero",
        name: "Desktop",
        type: "frame",
        role: "image",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 1440, height: 900 },
        styles: {
          width: 1440,
          height: 900,
          fills: [{ color: "#1a1a2eff" }],
        },
        image: { format: "png", base64: tinyPng },
        semantic: {
          role: "image",
          confidence: 0.86,
          isBackgroundImage: false,
          hasImageFill: true,
          isDecorative: false,
          inferredFrom: ["image-fill"],
        },
        children: [
          {
            id: "hero-stack",
            name: "Hero stack",
            type: "frame",
            role: "section",
            layout: "vertical",
            bounds: { x: 0, y: 0, width: 1440, height: 900 },
            styles: { width: 1440, height: 900 },
            semantic: { role: "section", confidence: 0.85, inferredFrom: ["container-with-children"] },
            children: [
              {
                id: "nested-heading",
                name: "Headline",
                type: "text",
                role: "heading",
                text: "Turn Every Camera into Real-Time Intelligence.",
                layout: "none",
                bounds: { x: 80, y: 200, width: 600, height: 80 },
                styles: { width: 600, height: 80, fontSize: 36 },
                semantic: { role: "heading", confidence: 0.9, inferredFrom: ["fixture"] },
                children: [],
              },
            ],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.elType, "container");
  const widgetTypes = root.elements.map((element) => element.widgetType).filter(Boolean);
  assert.ok(widgetTypes.includes("heading"));
  assert.notDeepEqual(widgetTypes, ["image"]);
});

test("diagnostics mapping summarizes absolute children, strokes, and scale modes", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: ["raw-geometry", "raw-layout", "raw-appearance", "asset-registry-v1"],
    assets: {},
    selection: [
      {
        id: "map-root",
        name: "Map Root",
        type: "frame",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 400, height: 300 },
        styles: { width: 400, height: 300, itemSpacing: 8 },
        raw: { layout: { mode: "VERTICAL", primaryAxisAlignItems: "MIN", counterAxisAlignItems: "MIN" } },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "map-abs",
            name: "Absolute Child",
            type: "rectangle",
            role: "container",
            layout: "none",
            bounds: { x: 10, y: 10, width: 80, height: 40 },
            styles: { width: 80, height: 40, position: "absolute", x: 10, y: 10, strokeWeight: 2 },
            raw: { layout: { layoutPositioning: "ABSOLUTE" } },
            semantic: { role: "container", confidence: 0.8, inferredFrom: ["fixture"] },
            children: [],
          },
          {
            id: "map-img",
            name: "Hero",
            type: "image",
            role: "image",
            layout: "none",
            bounds: { x: 0, y: 0, width: 200, height: 120 },
            image: { format: "png", assetRef: "asset_a", scaleMode: "FIT" },
            styles: { width: 200, height: 120 },
            semantic: { role: "image", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
          {
            id: "map-text",
            name: "Title",
            type: "text",
            role: "heading",
            layout: "none",
            bounds: { x: 0, y: 0, width: 120, height: 24 },
            styles: { width: 120, height: 24, textCase: "UPPER" },
            semantic: { role: "heading", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.mapping.absoluteLayoutChildCount, 1);
  assert.equal(result.diagnostics.mapping.nodesWithStrokeWeight, 1);
  assert.equal(result.diagnostics.mapping.nodesWithTypographyTextCase, 1);
  assert.deepEqual(result.diagnostics.mapping.imageScaleModeHistogram, { FIT: 1 });
  assert.ok(
    result.diagnostics.warnings.some((w) => w.includes("absolute positioning in auto-layout")),
  );
  assert.ok(result.diagnostics.warnings.some((w) => w.includes("vector strokes")));
  assert.ok(result.diagnostics.warnings.some((w) => w.includes("FIT or TILE")));
  assert.ok(result.diagnostics.warnings.some((w) => w.includes("text case")));
});

test("diagnostics include runtime mode recommendation for large designs", () => {
  const children = Array.from({ length: 280 }, (_, index) => ({
    id: `large-card-${index}`,
    name: `Feature Card ${index}`,
    type: "section",
    role: "section",
    layout: "vertical",
    bounds: { x: 20 + (index % 4) * 280, y: 80 + Math.floor(index / 4) * 220, width: 240, height: 180 },
    styles: { width: 240, height: 180, itemSpacing: 8 },
    semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
    children: [],
  }));
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: [
      "raw-geometry",
      "raw-layout",
      "raw-appearance",
      "raw-paint-effects-v1",
      "raw-text-runs",
      "raw-component-metadata",
      "asset-registry-v1",
    ],
    selection: [
      {
        id: "large-root",
        name: "Large Root",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 1400, height: 18000 },
        styles: { width: 1400, height: 18000, itemSpacing: 16 },
        raw: {
          paint: { fills: [], strokes: [], effects: [] },
        },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children,
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.meta.mode, "full");
  assert.equal(result.diagnostics.meta.recommendation.exportProfile, "fast");
  assert.equal(result.diagnostics.meta.recommendation.diagnosticsMode, "compact");
  assert.equal(result.diagnostics.meta.recommendation.estimatedCost, "high");
  assert.ok(result.diagnostics.meta.recommendation.reasons.includes("large-design"));
});

test("diagnostics recommendation reports low estimated cost for small designs", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: [
      "raw-geometry",
      "raw-layout",
      "raw-appearance",
      "raw-paint-effects-v1",
      "raw-text-runs",
      "raw-component-metadata",
      "asset-registry-v1",
    ],
    selection: [
      {
        ...makeCardNode("small-card", 40),
        raw: { paint: { fills: [], strokes: [], effects: [] } },
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.meta.recommendation.exportProfile, "full");
  assert.equal(result.diagnostics.meta.recommendation.diagnosticsMode, "full");
  assert.equal(result.diagnostics.meta.recommendation.estimatedCost, "low");
});

test("assetRef image nodes are hydrated from payload assets", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: ["asset-registry-v1"],
    assets: {
      asset_demo: {
        format: "png",
        base64: "ZmFrZQ==",
      },
    },
    selection: [
      {
        id: "asset-root",
        name: "Asset Root",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 600, height: 400 },
        styles: { width: 600, height: 400 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "asset-image",
            name: "Image Node",
            type: "image",
            role: "image",
            layout: "none",
            bounds: { x: 20, y: 20, width: 360, height: 220 },
            image: { format: "png", assetRef: "asset_demo" },
            styles: { width: 360, height: 220 },
            semantic: { role: "image", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const hydratedImage = result.resolvedSelection[0].children[0].image;
  assert.equal(hydratedImage.base64, "ZmFrZQ==");
  assert.equal(hydratedImage.assetRef, "asset_demo");
  assert.equal(result.diagnostics.assets.uniqueAssetCount, 1);
  assert.equal(result.diagnostics.assets.totalImageRefs, 1);
  assert.equal(result.diagnostics.assets.unresolvedRefCount, 0);
});

test("multi-frame export exposes full hydrated selection for WordPress media map", () => {
  const payload = readJson("./fixtures/multi-breakpoint-three-frame-input.json");
  const result = convertSelectionToElementor(payload);
  assert.equal(result.mediaUploadSelection.length, 3);
  assert.equal(result.resolvedSelection.length, 1);
  assert.equal(result.diagnostics.responsive.mode, "multi_frame_v1");
});

test("schema validation rejects malformed assets entry", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: ["asset-registry-v1"],
    assets: {
      asset_bad: {
        format: "png",
      },
    },
    selection: [makeCardNode("asset-schema-card", 40)],
  };

  assert.throws(() => convertSelectionToElementor(payload), /assets\.asset_bad\.base64 is required/);
});

test("asset diagnostics report unresolved asset references", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: ["asset-registry-v1"],
    assets: {
      asset_one: {
        format: "png",
        base64: "Zm9v",
      },
    },
    selection: [
      {
        id: "asset-missing-root",
        name: "Asset Missing Root",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 600, height: 400 },
        styles: { width: 600, height: 400 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "asset-missing-image",
            name: "Missing Ref Image",
            type: "image",
            role: "image",
            layout: "none",
            bounds: { x: 10, y: 10, width: 200, height: 120 },
            image: { format: "png", assetRef: "asset_missing" },
            styles: { width: 200, height: 120 },
            semantic: { role: "image", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.assets.unresolvedRefCount, 1);
  assert.ok(result.diagnostics.warnings.some((warning) => warning.includes("unresolved assetRef")));
});

test("paint fidelity diagnostics warn about gradients/effects/blend modes", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: ["raw-paint-effects-v1"],
    selection: [
      {
        id: "paint-root",
        name: "Paint Root",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 600, height: 400 },
        styles: { width: 600, height: 400 },
        raw: {
          paint: {
            fills: [
              { type: "GRADIENT_LINEAR", blendMode: "MULTIPLY" },
            ],
            strokes: [],
            effects: [{ type: "DROP_SHADOW", radius: 12 }],
          },
        },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.paintFidelity.totals.effects, 1);
  assert.equal(result.diagnostics.paintFidelity.totals.gradients, 1);
  assert.equal(result.diagnostics.paintFidelity.totals.advancedBlendModes, 1);
  assert.ok(result.diagnostics.warnings.some((warning) => warning.includes("Detected effects")));
  assert.ok(result.diagnostics.warnings.some((warning) => warning.includes("Detected gradient paints")));
  assert.ok(result.diagnostics.warnings.some((warning) => warning.includes("Detected advanced blend modes")));
});

test("repeated cards row keeps sane equal percent widths", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "cards-root",
        name: "Cards Section",
        type: "section",
        role: "section",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 1200, height: 420 },
        styles: { width: 1200, height: 420, itemSpacing: 24 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          makeCardNode("card-1", 40),
          makeCardNode("card-2", 430),
          makeCardNode("card-3", 820),
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  const widths = root.elements.map((element) => Number(element.settings?.width?.size || 0));

  assert.equal(widths.length, 3);
  assert.deepEqual(widths, [33.3, 33.3, 33.3]);
  assert.ok(widths.every((value) => value >= 0 && value <= 100));
});

test("hero media + text split uses Figma child width ratio for image (not hardcoded 60%)", () => {
  const payload = readJson("./fixtures/hero-media-text-split-input.json");
  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.elements.length, 2);
  // The media side can render either as an image widget or as a media-column
  // container (background_image: cover). The invariant we care about is the
  // *width ratio* — it must come from Figma geometry (560/(560+560) = 50%),
  // not a hardcoded 60%.
  const mediaSide =
    root.elements.find((e) => e.widgetType === "image") ||
    root.elements.find((e) => e.elType === "container" && e.settings?.background_image?.url);
  assert.ok(mediaSide, "expected an image widget or a media-column container");
  const w = Number(mediaSide.settings?.width?.size || mediaSide.settings?._inline_size?.size || 0);
  assert.ok(Math.abs(w - 50) < 0.1, `expected ~50% from 560/(560+560), got ${w}`);
});

test("dense row adds responsive collapse hints", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "dense-row",
        name: "Dense Cards",
        type: "section",
        role: "section",
        layout: "horizontal",
        bounds: { x: 0, y: 0, width: 1280, height: 360 },
        styles: { width: 1280, height: 360, itemSpacing: 20 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          makeCardNode("dc-1", 40),
          makeCardNode("dc-2", 340),
          makeCardNode("dc-3", 640),
          makeCardNode("dc-4", 940),
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];

  assert.equal(root.settings.flex_wrap, "wrap");
  assert.equal(root.settings.flex_direction_tablet, "column");
  assert.equal(root.settings.flex_direction_mobile, "column");
});

test("raw appearance metadata maps to container settings", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "raw-style-root",
        name: "Overlay Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 1200, height: 500 },
        styles: { width: 1200, height: 500, backgroundColor: "#111111ff" },
        raw: {
          layout: { visible: true, clipsContent: true },
          appearance: { opacity: 0.72, blendMode: "MULTIPLY" },
        },
        semantic: { role: "section", confidence: 0.94, inferredFrom: ["fixture"] },
        children: [
          {
            id: "raw-style-title",
            name: "Title",
            type: "heading",
            role: "heading",
            text: "Overlay heading",
            layout: "none",
            bounds: { x: 60, y: 60, width: 420, height: 80 },
            styles: { fontSize: 48, textAlign: "LEFT", textColor: "#ffffffff" },
            semantic: { role: "heading", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  assert.equal(root.settings.overflow, "hidden");
  assert.equal(root.settings.opacity, 0.72);
  assert.equal(root.settings.background_blend_mode, "multiply");
});

test("heading typography maps weight, line metrics, text case, and italic", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "sec-typo",
        name: "Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 800, height: 200 },
        styles: { width: 800, height: 200 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "h-typo",
            name: "Title",
            type: "heading",
            role: "heading",
            text: "Shout",
            layout: "none",
            bounds: { x: 0, y: 0, width: 600, height: 64 },
            styles: {
              fontSize: 40,
              fontWeight: 700,
              fontFamily: "Inter",
              fontStyle: "SemiBold Italic",
              lineHeight: 48,
              letterSpacing: 2,
              textCase: "UPPER",
              textAlign: "LEFT",
              textColor: "#000000ff",
            },
            semantic: { role: "heading", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const heading = result.elementorDocument.content[0].elements.find((element) => element.widgetType === "heading");
  assert.ok(heading);
  assert.equal(heading.settings.typography_font_weight, "700");
  assert.deepEqual(heading.settings.typography_line_height, { unit: "px", size: 48, sizes: [] });
  assert.deepEqual(heading.settings.typography_letter_spacing, { unit: "px", size: 2, sizes: [] });
  assert.equal(heading.settings.typography_text_transform, "uppercase");
  assert.equal(heading.settings.typography_font_style, "italic");
});

test("rich text runs include per-run line height, tracking, transform, and italic", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "rich-typo-root",
        name: "Rich Typo Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 1000, height: 400 },
        styles: { width: 1000, height: 400 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          {
            id: "rich-typo-text",
            name: "Body",
            type: "text",
            role: "text",
            text: "Aa",
            layout: "none",
            bounds: { x: 80, y: 80, width: 500, height: 80 },
            styles: { fontSize: 18, textAlign: "LEFT", lineHeight: 22, letterSpacing: 0.5, textCase: "ORIGINAL" },
            raw: {
              text: {
                runs: [
                  {
                    text: "Aa",
                    fontWeight: 400,
                    fontSize: 20,
                    textColor: "#111111ff",
                    lineHeight: 28,
                    letterSpacing: 1,
                    textCase: "LOWER",
                    italic: true,
                  },
                ],
              },
            },
            semantic: { role: "text", confidence: 0.94, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  const textWidget = root.elements.find((element) => element.widgetType === "text-editor");
  assert.ok(textWidget);
  const editor = String(textWidget.settings.editor || "");
  assert.ok(editor.includes("line-height:28px"));
  assert.ok(editor.includes("letter-spacing:1px"));
  assert.ok(editor.includes("text-transform:lowercase"));
  assert.ok(editor.includes("font-style:italic"));
  assert.deepEqual(textWidget.settings.typography_letter_spacing, { unit: "px", size: 0.5, sizes: [] });
});

test("rich text runs render styled spans in text-editor widget", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "rich-root",
        name: "Rich Text Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 1000, height: 400 },
        styles: { width: 1000, height: 400 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          {
            id: "rich-text-1",
            name: "Description",
            type: "text",
            role: "text",
            text: "Hello World",
            layout: "none",
            bounds: { x: 80, y: 80, width: 500, height: 80 },
            styles: { fontSize: 18, textAlign: "LEFT" },
            raw: {
              text: {
                runs: [
                  { text: "Hello ", fontWeight: 400, fontSize: 18, textColor: "#111111ff" },
                  { text: "World", fontWeight: 700, fontSize: 18, textColor: "#bc5a45ff", textDecoration: "UNDERLINE" },
                ],
              },
            },
            semantic: { role: "text", confidence: 0.94, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  const textWidget = root.elements.find((element) => element.widgetType === "text-editor");
  assert.ok(textWidget);
  const editor = String(textWidget.settings.editor || "");
  assert.ok(editor.includes("<span style="));
  assert.ok(editor.includes("World"));
  assert.ok(editor.includes("text-decoration:underline"));
});

test("rich text run merger combines adjacent identical styles", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "rich-merge-root",
        name: "Rich Merge Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 1000, height: 320 },
        styles: { width: 1000, height: 320 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          {
            id: "rich-merge-text",
            name: "Body",
            type: "text",
            role: "text",
            text: "Hello World",
            layout: "none",
            bounds: { x: 80, y: 80, width: 500, height: 80 },
            styles: { fontSize: 18, textAlign: "LEFT" },
            raw: {
              text: {
                runs: [
                  { text: "Hello", fontWeight: 400, fontSize: 18, textColor: "#111111ff" },
                  { text: " ", fontWeight: 400, fontSize: 18, textColor: "#111111ff" },
                  { text: "World", fontWeight: 400, fontSize: 18, textColor: "#111111ff" },
                ],
              },
            },
            semantic: { role: "text", confidence: 0.94, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  const textWidget = root.elements.find((element) => element.widgetType === "text-editor");
  assert.ok(textWidget);
  const editor = String(textWidget.settings.editor || "");
  const spanCount = (editor.match(/<span style=/g) || []).length;
  assert.equal(spanCount, 1);
  assert.ok(editor.includes("Hello World"));
});

test("rich text runs preserve line breaks as separate paragraphs", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "linebreak-root",
        name: "Linebreak Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 900, height: 300 },
        styles: { width: 900, height: 300 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          {
            id: "linebreak-text",
            name: "Text",
            type: "text",
            role: "text",
            text: "Line one\nLine two",
            layout: "none",
            bounds: { x: 40, y: 60, width: 500, height: 90 },
            styles: { fontSize: 18, textAlign: "LEFT" },
            raw: {
              text: {
                runs: [{ text: "Line one\nLine two", fontWeight: 400, fontSize: 18, textColor: "#111111ff" }],
              },
            },
            semantic: { role: "text", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  const textWidget = root.elements.find((element) => element.widgetType === "text-editor");
  const editor = String(textWidget.settings.editor || "");
  assert.ok(editor.includes("<p>"));
  const paragraphCount = (editor.match(/<p>/g) || []).length;
  assert.equal(paragraphCount, 2);
});

test("rich text runs detect bullet list structure", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "list-root",
        name: "List Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 900, height: 380 },
        styles: { width: 900, height: 380 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          {
            id: "list-text",
            name: "Features",
            type: "text",
            role: "text",
            text: "- First\n- Second\n- Third",
            layout: "none",
            bounds: { x: 40, y: 60, width: 500, height: 120 },
            styles: { fontSize: 18, textAlign: "LEFT" },
            raw: {
              text: {
                runs: [{ text: "- First\n- Second\n- Third", fontWeight: 400, fontSize: 18, textColor: "#111111ff" }],
              },
            },
            semantic: { role: "text", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  // Bullet lines may render as either a text-editor with <ul> OR as a real
  // Elementor icon-list. Both express the same intent; the regression to
  // catch is losing the three list items.
  const textWidget = root.elements.find((element) => element.widgetType === "text-editor");
  const iconList = root.elements.find((element) => element.widgetType === "icon-list");
  if (textWidget) {
    const editor = String(textWidget.settings.editor || "");
    assert.ok(editor.includes("<ul>"));
    const listItemCount = (editor.match(/<li>/g) || []).length;
    assert.equal(listItemCount, 3);
  } else {
    assert.ok(iconList, "expected text-editor or icon-list for bullet lines");
    assert.equal((iconList.settings.icon_list || []).length, 3);
  }
});

test("rich text runs detect ordered list structure", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "olist-root",
        name: "Ordered List Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 900, height: 380 },
        styles: { width: 900, height: 380 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          {
            id: "olist-text",
            name: "Steps",
            type: "text",
            role: "text",
            text: "1. First\n2. Second\n3. Third",
            layout: "none",
            bounds: { x: 40, y: 60, width: 500, height: 120 },
            styles: { fontSize: 18, textAlign: "LEFT" },
            raw: {
              text: {
                runs: [{ text: "1. First\n2. Second\n3. Third", fontWeight: 400, fontSize: 18, textColor: "#111111ff" }],
              },
            },
            semantic: { role: "text", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  // Either ordered text-editor or icon-list with 3 entries is acceptable.
  const textWidget = root.elements.find((element) => element.widgetType === "text-editor");
  const iconList = root.elements.find((element) => element.widgetType === "icon-list");
  if (textWidget) {
    const editor = String(textWidget.settings.editor || "");
    assert.ok(editor.includes("<ol>"));
    const listItemCount = (editor.match(/<li>/g) || []).length;
    assert.equal(listItemCount, 3);
    assert.ok(!editor.includes("<ul>"));
  } else {
    assert.ok(iconList, "expected text-editor or icon-list for numbered lines");
    assert.equal((iconList.settings.icon_list || []).length, 3);
  }
});

test("rich text runs support mixed paragraph and list blocks", () => {
  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "mixed-root",
        name: "Mixed Block Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 900, height: 420 },
        styles: { width: 900, height: 420 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          {
            id: "mixed-text",
            name: "Mixed Copy",
            type: "text",
            role: "text",
            text: "Intro line\n- First\n- Second\nClosing line",
            layout: "none",
            bounds: { x: 40, y: 60, width: 600, height: 180 },
            styles: { fontSize: 18, textAlign: "LEFT" },
            raw: {
              text: {
                runs: [
                  { text: "Intro line\n- First\n- Second\nClosing line", fontWeight: 400, fontSize: 18, textColor: "#111111ff" },
                ],
              },
            },
            semantic: { role: "text", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  // Mixed paragraph + list either stays as one text-editor with <p> + <ul>,
  // or splits — the regression to catch is dropping content.
  const textWidget = root.elements.find((element) => element.widgetType === "text-editor");
  const iconList = root.elements.find((element) => element.widgetType === "icon-list");

  const haystack =
    (textWidget ? String(textWidget.settings.editor || "") : "") +
    (iconList ? JSON.stringify(iconList.settings.icon_list || []) : "");

  for (const expected of ["Intro line", "First", "Second", "Closing line"]) {
    assert.ok(haystack.includes(expected), `expected output to contain "${expected}"`);
  }
});

test("rich text rendering constrains extremely large run payloads", () => {
  const massiveRuns = Array.from({ length: 450 }, (_, index) => ({
    text: `run-${index}-` + "x".repeat(90),
    fontWeight: 400,
    fontSize: 16,
    textColor: "#111111ff",
  }));

  const payload = {
    exportedAt: "2026-04-28T00:00:00.000Z",
    selection: [
      {
        id: "huge-rich-root",
        name: "Huge Rich Text",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 900, height: 500 },
        styles: { width: 900, height: 500 },
        semantic: { role: "section", confidence: 0.95, inferredFrom: ["fixture"] },
        children: [
          {
            id: "huge-rich-text",
            name: "Massive Text",
            type: "text",
            role: "text",
            text: "fallback",
            layout: "none",
            bounds: { x: 40, y: 60, width: 700, height: 300 },
            styles: { fontSize: 16, textAlign: "LEFT" },
            raw: {
              text: {
                runs: massiveRuns,
              },
            },
            semantic: { role: "text", confidence: 0.95, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const root = result.elementorDocument.content[0];
  const textWidget = root.elements.find((element) => element.widgetType === "text-editor");
  const editor = String(textWidget.settings.editor || "");
  assert.ok(editor.length <= 26000);
  assert.ok(editor.includes("<p>"));
  assert.equal(result.diagnostics.richText.truncatedNodeCount, 1);
  assert.ok(Array.isArray(result.diagnostics.warnings));
  assert.ok(result.diagnostics.warnings.some((warning) => warning.includes("Rich text was truncated")));
});

function makeCardNode(id, x) {
  return {
    id,
    name: "Feature Card",
    type: "section",
    role: "section",
    layout: "vertical",
    bounds: { x, y: 80, width: 320, height: 260 },
    styles: {
      width: 320,
      height: 260,
      backgroundColor: "#ffffff",
      borderRadius: 12,
      itemSpacing: 8,
    },
    semantic: {
      role: "section",
      confidence: 0.9,
      inferredFrom: ["fixture"],
    },
    children: [],
  };
}
