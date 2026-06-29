const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { reconstructSelection } = require("../../src/pipeline/reconstructSelection");
const { figmaPayloadToIr, compactIrForDiagnostics, mapNodeToIr } = require("../../src/ir/figmaPayloadToIr");
const { convertSelectionToElementor } = require("../../src/services/figmaTransformService");

function readJson(relativePath) {
  const filePath = path.resolve(__dirname, relativePath);
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

test("IR v1: simple heading fixture → row + text(heading)", () => {
  const payload = readJson("../fixtures/simple-heading-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.irVersion, "1.0");
  assert.equal(ir.stats.rootCount, 1);
  assert.equal(ir.stats.totalNodes, 2);
  assert.equal(ir.roots[0].kind, "row");
  assert.equal(ir.roots[0].children.length, 1);
  assert.equal(ir.roots[0].children[0].kind, "text");
  assert.equal(ir.roots[0].children[0].textVariant, "heading");
  assert.equal(ir.roots[0].children[0].textPreview, "Solutions Overview");
  assert.equal(ir.roots[0].pattern.kind, "single_heading_row");
  assert.equal(ir.roots[0].recipe.id, "header_centered_title");
  assert.equal(ir.roots[0].confidence.band, "high");
  assert.equal(ir.roots[0].children[0].pattern.kind, "generic");
  assert.deepEqual(ir.roots[0].supportedV1, ["header_row"]);
  assert.deepEqual(ir.roots[0].children[0].supportedV1, []);
});

test("IR v1: stacked content fixture → stack + two text nodes", () => {
  const payload = readJson("../fixtures/stacked-content-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.stats.totalNodes, 3);
  assert.equal(ir.roots[0].kind, "stack");
  assert.equal(ir.roots[0].children.length, 2);
  assert.equal(ir.roots[0].children[0].kind, "text");
  assert.equal(ir.roots[0].children[0].textVariant, "heading");
  assert.equal(ir.roots[0].children[1].kind, "text");
  assert.equal(ir.roots[0].children[1].textVariant, "body");
  assert.equal(ir.roots[0].pattern.kind, "text_cluster");
  assert.equal(ir.roots[0].children[0].pattern.kind, "generic");
  assert.deepEqual(ir.roots[0].supportedV1, ["text_stack"]);
});

test("convertSelectionToElementor full diagnostics include IR roots", () => {
  const payload = readJson("../fixtures/simple-heading-input.json");
  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.ir.irVersion, "1.0");
  assert.ok(Array.isArray(result.diagnostics.ir.roots));
  assert.equal(result.diagnostics.ir.roots[0].kind, "row");
  assert.equal(result.diagnostics.ir.roots[0].pattern.kind, "single_heading_row");
  assert.deepEqual(result.diagnostics.ir.roots[0].supportedV1, ["header_row"]);
});

test("IR v1: compact diagnostics include patternCounts", () => {
  const payload = readJson("../fixtures/stacked-content-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  const compact = compactIrForDiagnostics(ir);
  assert.ok(compact.patternCounts);
  assert.equal(compact.patternCounts.text_cluster, 1);
  assert.equal(compact.patternCounts.generic, 2);
  assert.ok(compact.supportedV1Counts);
  assert.equal(compact.supportedV1Counts.text_stack, 1);
  assert.ok(compact.recipeCounts);
  assert.equal(compact.recipeCounts.text_cluster, 1);
  assert.ok(compact.confidenceBandCounts);
  assert.ok(Number(compact.confidenceBandCounts.high || 0) >= 1);
});

test("IR v1: simple FAQ fixture → simple_faq + supportedV1", () => {
  const payload = readJson("../fixtures/simple-faq-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.roots[0].pattern.kind, "simple_faq");
  assert.equal(ir.roots[0].pattern.repeatedCount, 2);
  assert.deepEqual(ir.roots[0].supportedV1, ["simple_faq"]);
});

test("IR v1: stacked sections fixture → stacked_sections + supportedV1", () => {
  const payload = readJson("../fixtures/stacked-sections-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.roots[0].pattern.kind, "stacked_sections");
  assert.deepEqual(ir.roots[0].supportedV1, ["stacked_sections"]);
  const compact = compactIrForDiagnostics(ir);
  assert.equal(compact.supportedV1Counts.stacked_sections, 1);
});

test("IR v1: card grid row fixture → repeated_cards_row + card_grid", () => {
  const payload = readJson("../fixtures/card-grid-row-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.roots[0].pattern.kind, "repeated_cards_row");
  assert.ok(Number(ir.roots[0].pattern.repeatedCount || 0) >= 3);
  assert.deepEqual(ir.roots[0].supportedV1, ["card_grid"]);
});

test("IR v1: logo strip row fixture → logo_strip + card_grid", () => {
  const payload = readJson("../fixtures/logo-strip-row-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.roots[0].pattern.kind, "logo_strip");
  assert.deepEqual(ir.roots[0].supportedV1, ["card_grid"]);
  function countKind(node, kind) {
    let n = node.kind === kind ? 1 : 0;
    const kids = Array.isArray(node.children) ? node.children : [];
    for (const c of kids) {
      n += countKind(c, kind);
    }
    return n;
  }
  assert.equal(countKind(ir.roots[0], "image"), 4);
});

test("IR v1: mixed header row fixture → header_mixed_row + header_row", () => {
  const payload = readJson("../fixtures/header-mixed-row-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.roots[0].pattern.kind, "header_mixed_row");
  assert.equal(ir.roots[0].recipe.id, "header_mixed_row");
  assert.deepEqual(ir.roots[0].supportedV1, ["header_row"]);
  const compact = compactIrForDiagnostics(ir);
  assert.equal(compact.recipeCounts.header_mixed_row, 1);
  assert.equal(compact.supportedV1Counts.header_row, 1);
  assert.ok(Number(compact.supportedV1Counts.buttons || 0) >= 1);
  assert.ok(Number(compact.supportedV1Counts.images_and_video || 0) >= 1);
});

test("IR v1: equal footer fixture → equal_columns_row + footer_columns", () => {
  const payload = readJson("../fixtures/equal-footer-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.roots[0].pattern.kind, "equal_columns_row");
  assert.deepEqual(ir.roots[0].supportedV1, ["footer_columns"]);
});

test("IR v1: hero media + text split fixture → media_text_split + hero_split", () => {
  const payload = readJson("../fixtures/hero-media-text-split-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.roots[0].pattern.kind, "media_text_split");
  assert.equal(ir.roots[0].pattern.mediaIndex, 0);
  assert.equal(ir.roots[0].pattern.textIndex, 1);
  assert.deepEqual(ir.roots[0].supportedV1, ["hero_split"]);
  const compact = compactIrForDiagnostics(ir);
  assert.equal(compact.supportedV1Counts.hero_split, 1);
  assert.ok(Number(compact.supportedV1Counts.images_and_video || 0) >= 1);
});

test("IR v1: text list column fixture → text_list_column + text_stack", () => {
  const payload = readJson("../fixtures/text-list-column-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.roots[0].pattern.kind, "text_list_column");
  assert.deepEqual(ir.roots[0].supportedV1, ["text_stack"]);
});

test("IR v1: video layer fixture → video kind + images_and_video", () => {
  const payload = readJson("../fixtures/video-layer-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);

  assert.equal(ir.stats.rootCount, 1);
  assert.equal(ir.roots[0].kind, "video");
  assert.equal(ir.roots[0].pattern.kind, "generic");
  assert.ok(ir.roots[0].supportedV1.includes("images_and_video"));
  const compact = compactIrForDiagnostics(ir);
  assert.equal(compact.supportedV1Counts.images_and_video, 1);
});

test("IR v1: horizontal media + text column infers media_text_split on root", () => {
  const node = {
    id: "split-root",
    name: "Hero Row",
    type: "section",
    role: "section",
    layout: "horizontal",
    bounds: { x: 0, y: 0, width: 1200, height: 400 },
    styles: { width: 1200, height: 400 },
    semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
    children: [
      {
        id: "hero-img",
        name: "Hero Image",
        type: "image",
        role: "image",
        layout: "none",
        bounds: { x: 0, y: 0, width: 520, height: 400 },
        image: { format: "png", url: "https://example.com/x.png" },
        styles: { width: 520, height: 400 },
        semantic: { role: "image", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [],
      },
      {
        id: "copy",
        name: "Copy",
        type: "frame",
        role: "section",
        layout: "vertical",
        bounds: { x: 540, y: 0, width: 640, height: 400 },
        styles: { width: 640, height: 400 },
        semantic: { role: "section", confidence: 0.85, inferredFrom: ["fixture"] },
        children: [
          {
            id: "h1",
            name: "Title",
            type: "heading",
            role: "heading",
            text: "Welcome",
            layout: "none",
            bounds: { x: 0, y: 0, width: 400, height: 40 },
            styles: {},
            semantic: { role: "heading", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
          {
            id: "p1",
            name: "Body",
            type: "text",
            role: "text",
            text: "More copy here.",
            layout: "none",
            bounds: { x: 0, y: 50, width: 400, height: 24 },
            styles: {},
            semantic: { role: "text", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [],
          },
        ],
      },
    ],
  };
  const ir = mapNodeToIr(node);
  assert.equal(ir.pattern.kind, "media_text_split");
  assert.equal(ir.pattern.mediaIndex, 0);
  assert.equal(ir.pattern.textIndex, 1);
  assert.deepEqual(ir.supportedV1, ["hero_split"]);
  assert.deepEqual(ir.children[0].supportedV1, ["images_and_video"]);
  assert.deepEqual(ir.children[1].supportedV1, ["text_stack"]);

  const doc = figmaPayloadToIr([node]);
  const compact = compactIrForDiagnostics(doc);
  assert.equal(compact.supportedV1Counts.hero_split, 1);
  assert.equal(compact.supportedV1Counts.images_and_video, 1);
  assert.equal(compact.supportedV1Counts.text_stack, 1);
});

test("convertSelectionToElementor compact diagnostics summarize IR only", () => {
  const payload = readJson("../fixtures/simple-heading-input.json");
  const result = convertSelectionToElementor({ ...payload, diagnosticsMode: "compact" });
  assert.equal(result.diagnostics.ir.irVersion, "1.0");
  assert.ok(result.diagnostics.ir.kindCounts);
  assert.ok(result.diagnostics.ir.patternCounts);
  assert.equal(result.diagnostics.ir.patternCounts.single_heading_row, 1);
  assert.equal(result.diagnostics.ir.patternCounts.generic, 1);
  assert.ok(result.diagnostics.ir.supportedV1Counts);
  assert.equal(result.diagnostics.ir.supportedV1Counts.header_row, 1);
  assert.ok(!Object.prototype.hasOwnProperty.call(result.diagnostics.ir, "roots"));
});
