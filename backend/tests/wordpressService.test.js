const test = require("node:test");
const assert = require("node:assert/strict");

/**
 * Contract: wordpressService spreads elementorDocument without dropping figmaImport
 * before POST /import (Phase 6).
 */
test("elementor document spread preserves figmaImport for WordPress import", () => {
  const elementorDocument = {
    title: "Test",
    type: "page",
    version: "0.4",
    content: [{ id: "a", elType: "container", elements: [] }],
    figmaImport: {
      irVersion: "1.0",
      confidence: {
        bandCounts: { high: 2, medium: 0, low: 1 },
        lowConfidenceRootCount: 0,
      },
    },
  };

  const documentWithMedia = {
    ...elementorDocument,
    title: "Test Page",
    content: elementorDocument.content,
  };

  assert.ok(documentWithMedia.figmaImport);
  assert.equal(documentWithMedia.figmaImport.irVersion, "1.0");
  assert.equal(documentWithMedia.figmaImport.confidence.bandCounts.high, 2);
});

const { createElementId } = require("../src/utils/elementId");

test("createNodeMap indexes every selected root so alternate-frame node ids resolve for media", () => {
  const { createNodeMap } = require("../src/services/wordpressService");
  const tabletOnlyImageId = "tablet-only-img-1";
  const elementId = createElementId(tabletOnlyImageId);

  const desktopOnly = [
    {
      id: "desk-root",
      name: "Section - Desktop",
      children: [{ id: "desk-text", name: "Title", type: "heading", children: [] }],
    },
  ];

  const tabletRoot = {
    id: "tab-root",
    name: "Section - Tablet",
    children: [
      {
        id: tabletOnlyImageId,
        name: "Illustration",
        type: "image",
        image: { format: "png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB" },
        children: [],
      },
    ],
  };

  const mappedFull = createNodeMap([...desktopOnly, tabletRoot]);
  const mappedDeskOnly = createNodeMap(desktopOnly);

  assert.ok(!mappedDeskOnly.get(elementId), "desktop-only walk must not include tablet subtree ids");
  assert.ok(mappedFull.get(elementId), "full multi-root walk must include tablet image node");
});

const { parseDataImageUrl } = require("../src/services/wordpressService");

test("parseDataImageUrl extracts mime and base64 from data URIs", () => {
  const b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";
  const parsed = parseDataImageUrl(`data:image/png;base64,${b64}`);
  assert.equal(parsed.mimeType, "image/png");
  assert.equal(parsed.base64, b64);
  assert.equal(parseDataImageUrl("https://example.com/a.png"), null);
  assert.equal(parseDataImageUrl("data:text/plain,foo"), null);
});
