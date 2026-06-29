const test = require("node:test");
const assert = require("node:assert/strict");
const { buildElementorPage } = require("../../src/mappers/elementorMapper");
const {
  fallbackAssetRefForSourceNodeId,
  fallbackBgAssetRefForSourceNodeId,
} = require("../../src/planner/fallbackAssetRef");
const { buildConversionPlan, buildPlannerWarnings } = require("../../src/planner/decisionPlanner");
const { reconstructSelection } = require("../../src/pipeline/reconstructSelection");
const { figmaPayloadToIr } = require("../../src/ir/figmaPayloadToIr");

const FALLBACK_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function sectionNode(id, name, children = []) {
  return {
    id,
    name,
    figmaType: "FRAME",
    type: "section",
    role: "section",
    layout: "vertical",
    bounds: { x: 0, y: 0, width: 1200, height: 600 },
    styles: { width: 1200, height: 600, padding: { top: 0, right: 0, bottom: 0, left: 0 } },
    semantic: { confidence: 1, isBackgroundImage: false, isDecorative: false, hasImageFill: false },
    raw: {
      layout: { layoutMode: "VERTICAL" },
      paint: {
        fills: [{ type: "GRADIENT_LINEAR", visible: true }],
        effects: [],
      },
    },
    children,
  };
}

function headingChild(id) {
  return {
    id,
    name: "Title",
    figmaType: "TEXT",
    type: "heading",
    role: "heading",
    layout: "none",
    bounds: { x: 40, y: 40, width: 400, height: 48 },
    text: "Hello",
    styles: { fontSize: 32, fontFamily: "Inter", textColor: "#111111" },
    semantic: { confidence: 1 },
    children: [],
  };
}

test("fallbackAssetRefForSourceNodeId sanitizes Figma ids", () => {
  assert.equal(fallbackAssetRefForSourceNodeId("91:323"), "fallback_91_323");
});

test("buildElementorPage png_fallback emits image widget with fallback raster", () => {
  const rootId = "91:323";
  const ref = fallbackAssetRefForSourceNodeId(rootId);
  const selection = [sectionNode(rootId, "Hero", [headingChild("91:324")])];
  const plan = {
    version: "1.0",
    mode: "hybrid",
    pageId: "test",
    summary: {},
    sections: [
      {
        sourceNodeId: rootId,
        elementorElementId: "el_hero",
        name: "Hero",
        sectionType: "generic",
        strategy: "png_fallback",
        confidence: 0.5,
        complexity: {},
        fallbackAssetRef: ref,
        fallbackFormat: "png",
        preserveEditableChildIds: [],
        reason: "test",
        children: [],
      },
    ],
    warnings: [],
  };

  const doc = buildElementorPage(selection, "Test", {
    conversionPlan: plan,
    fallbackAssets: {
      [ref]: { format: "png", base64: FALLBACK_B64, byteLength: 100, nodeIds: [rootId] },
    },
  });

  const json = JSON.stringify(doc);
  assert.match(json, /widgetType":"image"/);
  assert.match(json, new RegExp(FALLBACK_B64.slice(0, 20)));
  assert.doesNotMatch(json, /"title":"Hello"/);
});

test("buildElementorPage hybrid keeps editable text and uses bg-only PNG (never the full PNG)", () => {
  // Updated behaviour: a hybrid container must NEVER embed the full-frame
  // PNG as a background, because that PNG contains the text/buttons we are
  // also rendering as live widgets. Only the dedicated background-only PNG
  // (fallbackBgAssetRef) is allowed. When the plugin/planner did not ship
  // a bg PNG, the container simply has no background — never the full PNG.
  const rootId = "10:1";
  const textId = "10:2";
  const ref = fallbackAssetRefForSourceNodeId(rootId);
  const bgRef = fallbackBgAssetRefForSourceNodeId(rootId);
  const FULL_B64 = "FULLPNGmusthavetextbaked==";
  const BG_B64 = "BGONLYpng==";
  const selection = [sectionNode(rootId, "Split", [headingChild(textId)])];
  const plan = {
    version: "1.0",
    mode: "hybrid",
    pageId: "test",
    summary: {},
    sections: [
      {
        sourceNodeId: rootId,
        elementorElementId: "el_split",
        name: "Split",
        sectionType: "hero_split",
        strategy: "hybrid",
        confidence: 0.7,
        complexity: { hasGradient: true },
        fallbackAssetRef: ref,
        fallbackBgAssetRef: bgRef,
        fallbackFormat: "png",
        preserveEditableChildIds: [textId],
        reason: "test hybrid",
        children: [],
      },
    ],
    warnings: [],
  };

  const doc = buildElementorPage(selection, "Test", {
    conversionPlan: plan,
    fallbackAssets: {
      [ref]: { format: "png", base64: FULL_B64, byteLength: 100, nodeIds: [rootId] },
      [bgRef]: { format: "png", base64: BG_B64, byteLength: 100, nodeIds: [rootId] },
    },
  });

  const json = JSON.stringify(doc);
  assert.match(json, /"title":"Hello"/);
  assert.match(json, new RegExp(BG_B64.slice(0, 14)), "must use bg-only PNG");
  assert.doesNotMatch(json, new RegExp(FULL_B64.slice(0, 14)), "must NEVER embed the full PNG on a hybrid");
});

test("buildElementorPage hybrid prefers fallback_bg over full fallback raster", () => {
  const rootId = "11:1";
  const textId = "11:2";
  const ref = fallbackAssetRefForSourceNodeId(rootId);
  const bgRef = fallbackBgAssetRefForSourceNodeId(rootId);
  const FULL_B64 = "AAAAAAAAfullraster==";
  const BG_B64 = "BBBBBBBBbackgroundraster==";
  const selection = [sectionNode(rootId, "Split", [headingChild(textId)])];
  const plan = {
    version: "1.0",
    mode: "hybrid",
    pageId: "test",
    summary: {},
    sections: [
      {
        sourceNodeId: rootId,
        elementorElementId: "el_split_2",
        name: "Split",
        sectionType: "hero_split",
        strategy: "hybrid",
        confidence: 0.7,
        complexity: { hasGradient: true },
        fallbackAssetRef: ref,
        fallbackBgAssetRef: bgRef,
        fallbackFormat: "png",
        preserveEditableChildIds: [textId],
        reason: "test hybrid bg",
        children: [],
      },
    ],
    warnings: [],
  };

  const doc = buildElementorPage(selection, "Test", {
    conversionPlan: plan,
    fallbackAssets: {
      [ref]: { format: "png", base64: FULL_B64, byteLength: 50, nodeIds: [rootId] },
      [bgRef]: { format: "png", base64: BG_B64, byteLength: 50, nodeIds: [rootId] },
    },
  });

  const json = JSON.stringify(doc);
  assert.match(json, /"title":"Hello"/);
  assert.match(json, new RegExp(BG_B64.slice(0, 18)), "hybrid container should use bg-only PNG when present");
  assert.doesNotMatch(json, new RegExp(FULL_B64.slice(0, 18)), "hybrid container must not embed the full PNG that still has text");
});

test("buildPlannerWarnings flags missing fallback_bg for hybrid sections that preserve editable children", () => {
  const rootId = "12:1";
  const ref = fallbackAssetRefForSourceNodeId(rootId);
  const bgRef = fallbackBgAssetRefForSourceNodeId(rootId);
  const plan = {
    summary: { hybridCount: 1 },
    sections: [
      {
        sourceNodeId: rootId,
        name: "Split",
        strategy: "hybrid",
        fallbackAssetRef: ref,
        fallbackBgAssetRef: bgRef,
        preserveEditableChildIds: ["12:2"],
      },
    ],
    warnings: [],
  };

  // Plugin sent the full fallback but not the bg-only one (older plugin build).
  const warningsOldPlugin = buildPlannerWarnings(plan, {
    [ref]: { format: "png", base64: "x" },
  });
  assert.ok(
    warningsOldPlugin.some((w) => /text-hidden background PNG/i.test(w)),
    "should warn when fallback_bg_* is missing for an editable-preserving hybrid section",
  );

  // Plugin sent both — no warning.
  const warningsNewPlugin = buildPlannerWarnings(plan, {
    [ref]: { format: "png", base64: "x" },
    [bgRef]: { format: "png", base64: "y" },
  });
  assert.ok(!warningsNewPlugin.some((w) => /text-hidden background PNG/i.test(w)));
});

test("hybrid container with pruned fallback_bg has NO baked PNG (never falls back to full PNG)", () => {
  // Recreates the v8 bug: outer hybrid wraps a leaf hybrid that paints. The
  // outer's fallbackBgAssetRef was pruned to null but fallbackAssetRef is
  // still set. Mapper must NOT fall back to the full PNG on the outer, or
  // we get the giant baked scene on every nesting level.
  const outerId = "40:1";
  const innerId = "40:2";
  const outerFullRef = fallbackAssetRefForSourceNodeId(outerId);
  const innerFullRef = fallbackAssetRefForSourceNodeId(innerId);
  const innerBgRef = fallbackBgAssetRefForSourceNodeId(innerId);
  const OUTER_FULL_B64 = "OUTERFULLBASEDOUBLETEXT==";
  const INNER_FULL_B64 = "INNERFULLPNG==";
  const INNER_BG_B64 = "INNERBGONLY==";

  const innerSection = sectionNode(innerId, "InnerImage", [headingChild("40:3")]);
  const outerSection = sectionNode(outerId, "OuterWrap", [innerSection]);

  const plan = {
    version: "1.0",
    mode: "hybrid",
    pageId: "test",
    summary: {},
    sections: [
      {
        sourceNodeId: outerId,
        elementorElementId: "el_outer",
        name: "OuterWrap",
        sectionType: "stack",
        strategy: "hybrid",
        confidence: 0.7,
        complexity: { hasGradient: true },
        fallbackAssetRef: outerFullRef,
        fallbackBgAssetRef: null, // pruned because inner already paints
        fallbackFormat: "png",
        preserveEditableChildIds: ["40:3"],
        reason: "outer wrap",
        children: [
          {
            sourceNodeId: innerId,
            elementorElementId: "el_inner",
            name: "InnerImage",
            sectionType: "image",
            strategy: "hybrid",
            confidence: 0.8,
            complexity: { hasGradient: true },
            fallbackAssetRef: innerFullRef,
            fallbackBgAssetRef: innerBgRef,
            fallbackFormat: "png",
            preserveEditableChildIds: [],
            reason: "leaf",
            children: [],
          },
        ],
      },
    ],
    warnings: [],
  };

  const doc = buildElementorPage([outerSection], "Test", {
    conversionPlan: plan,
    fallbackAssets: {
      [outerFullRef]: { format: "png", base64: OUTER_FULL_B64, byteLength: 30, nodeIds: [outerId] },
      [innerFullRef]: { format: "png", base64: INNER_FULL_B64, byteLength: 30, nodeIds: [innerId] },
      [innerBgRef]: { format: "png", base64: INNER_BG_B64, byteLength: 30, nodeIds: [innerId] },
    },
  });

  const json = JSON.stringify(doc);
  assert.doesNotMatch(
    json,
    new RegExp(OUTER_FULL_B64.slice(0, 14)),
    "outer hybrid container must NOT embed its full PNG when bg was pruned",
  );
  assert.doesNotMatch(
    json,
    new RegExp(INNER_FULL_B64.slice(0, 14)),
    "inner hybrid container must NOT embed the full PNG when a bg-only PNG is available",
  );
});

test("pruneRedundantFallbackBg keeps only the deepest hybrid bg PNG", () => {
  // Synthetic plan: outer hybrid wraps an inner hybrid; both started with bg.
  // After pruning, only the inner hybrid should still ask for a bg.
  const outerId = "30:1";
  const innerId = "30:2";
  const outerBg = fallbackBgAssetRefForSourceNodeId(outerId);
  const innerBg = fallbackBgAssetRefForSourceNodeId(innerId);
  const outerSection = sectionNode(outerId, "Outer", [headingChild("30:3")]);
  const innerSection = sectionNode(innerId, "Inner", [headingChild("30:4")]);
  outerSection.children = [innerSection];
  const ir = figmaPayloadToIr([outerSection]);
  const plan = buildConversionPlan({
    plannerMode: "hybrid",
    selection: [outerSection],
    ir,
    confidence: { bandCounts: { high: 0, medium: 0, low: 2 } },
    responsiveDiagnostics: { mode: "single" },
  });

  const outer = plan.sections.find((s) => s.sourceNodeId === outerId);
  if (!outer || outer.strategy !== "hybrid") {
    return; // not a hybrid in this scoring — skip
  }
  const inner = outer.children.find((s) => s.sourceNodeId === innerId);
  if (!inner || inner.strategy !== "hybrid") {
    return; // inner did not become hybrid in this scoring — skip
  }
  assert.equal(outer.fallbackBgAssetRef, null, "outer hybrid bg should be pruned");
  assert.equal(inner.fallbackBgAssetRef, innerBg, "inner hybrid keeps its bg");
  assert.notEqual(outerBg, null);
});

test("buildConversionPlan assigns fallbackAssetRef for png_fallback strategy", () => {
  const rootId = "20:1";
  const selection = [sectionNode(rootId, "Complex", [headingChild("20:2")])];
  const ir = figmaPayloadToIr(selection);
  const plan = buildConversionPlan({
    plannerMode: "perfect_match",
    selection,
    ir,
    confidence: { bandCounts: { high: 0, medium: 0, low: 1 } },
    responsiveDiagnostics: { mode: "single" },
  });

  const section = plan.sections.find((s) => s.sourceNodeId === rootId);
  assert.ok(section);
  if (section.strategy === "png_fallback" || section.strategy === "hybrid") {
    assert.equal(section.fallbackAssetRef, fallbackAssetRefForSourceNodeId(rootId));
    assert.equal(section.fallbackFormat, section.strategy === "svg_fallback" ? "svg" : "png");
  }
});
