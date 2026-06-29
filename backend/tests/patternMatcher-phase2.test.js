const test = require("node:test");
const assert = require("node:assert/strict");
const { inferPattern } = require("../src/utils/patternMatcher");

test("detects repeated cards row pattern", () => {
  const node = {
    layout: "horizontal",
    bounds: { width: 1200, height: 360 },
    children: [
      buildSectionChild("c1", 40, 220, 320),
      buildSectionChild("c2", 430, 225, 325),
      buildSectionChild("c3", 820, 230, 318),
    ],
  };

  const pattern = inferPattern(node);
  assert.equal(pattern.kind, "repeated_cards_row");
  assert.ok(pattern.repeatedCount >= 3);
});

test("detects logo strip pattern", () => {
  const node = {
    layout: "horizontal",
    bounds: { width: 1200, height: 180 },
    children: [
      buildImageChild("l1", 60, 40),
      buildImageChild("l2", 300, 44),
      buildImageChild("l3", 540, 42),
      buildImageChild("l4", 780, 45),
    ],
  };

  const pattern = inferPattern(node);
  assert.equal(pattern.kind, "logo_strip");
});

test("detects mixed header row (logo + nav + CTA)", () => {
  const node = {
    layout: "horizontal",
    bounds: { width: 1200, height: 72 },
    styles: { itemSpacing: 32 },
    children: [
      buildImageChild("logo", 24, 16),
      buildTextChild("n1", "text", 200, 24),
      buildTextChild("n2", "text", 400, 24),
      {
        id: "cta",
        name: "CTA",
        type: "frame",
        role: "button",
        semantic: { role: "button", confidence: 0.92 },
        bounds: { x: 1040, y: 18, width: 136, height: 36 },
        styles: { backgroundColor: "#2563eb", borderRadius: 8 },
        children: [
          {
            id: "cta-t",
            name: "Go",
            type: "text",
            role: "text",
            text: "Get started",
            semantic: { role: "text", confidence: 0.85 },
            bounds: { x: 16, y: 8, width: 104, height: 20 },
            styles: {},
            children: [],
          },
        ],
      },
    ],
  };

  const pattern = inferPattern(node);
  assert.equal(pattern.kind, "header_mixed_row");
});

test("detects text list column pattern", () => {
  const node = {
    layout: "vertical",
    bounds: { width: 700, height: 560 },
    children: [
      buildTextChild("t1", "heading", 40, 40),
      buildTextChild("t2", "text", 40, 132),
      buildTextChild("t3", "text", 40, 224),
      buildTextChild("t4", "heading", 40, 316),
    ],
  };

  const pattern = inferPattern(node);
  assert.equal(pattern.kind, "text_list_column");
});

test("detects simple FAQ column (adjacent heading/text pairs)", () => {
  const node = {
    layout: "vertical",
    bounds: { width: 720, height: 520 },
    styles: { itemSpacing: 16 },
    children: [
      buildTextChild("q1", "heading", 0, 0),
      buildTextChild("a1", "text", 0, 52),
      buildTextChild("q2", "heading", 0, 116),
      buildTextChild("a2", "text", 0, 168),
    ],
  };

  const pattern = inferPattern(node);
  assert.equal(pattern.kind, "simple_faq");
  assert.equal(pattern.repeatedCount, 2);
});

test("detects stacked sections (vertical section siblings + gap)", () => {
  const node = {
    layout: "vertical",
    bounds: { width: 1200, height: 2000 },
    styles: { width: 1200, height: 2000, itemSpacing: 48 },
    children: [
      buildStackedSectionChild("sec-a", 0, 520),
      buildStackedSectionChild("sec-b", 568, 640),
      buildStackedSectionChild("sec-c", 1256, 320),
    ],
  };

  const pattern = inferPattern(node);
  assert.equal(pattern.kind, "stacked_sections");
});

test("detects equal columns row when widths align but heights differ (footer-style)", () => {
  const node = {
    layout: "horizontal",
    bounds: { width: 920, height: 320 },
    children: [
      buildFooterColumn("f1", 0, 200, 280),
      buildFooterColumn("f2", 216, 200, 95),
      buildFooterColumn("f3", 432, 200, 200),
      buildFooterColumn("f4", 648, 200, 140),
    ],
  };

  const pattern = inferPattern(node);
  assert.equal(pattern.kind, "equal_columns_row");
  assert.equal(pattern.repeatedCount, 4);
});

test("does not label equal columns when child widths diverge", () => {
  const node = {
    layout: "horizontal",
    bounds: { width: 920, height: 200 },
    children: [
      buildFooterColumn("a", 0, 120, 100),
      buildFooterColumn("b", 140, 400, 100),
      buildFooterColumn("c", 560, 120, 100),
    ],
  };

  const pattern = inferPattern(node);
  assert.notEqual(pattern.kind, "equal_columns_row");
});

function buildStackedSectionChild(id, y, height) {
  return {
    id,
    name: "Section panel",
    type: "section",
    role: "section",
    semantic: { role: "section", confidence: 0.9 },
    bounds: { x: 0, y, width: 1200, height },
    styles: { width: 1200, height },
    layout: "vertical",
    children: [],
  };
}

function buildFooterColumn(id, x, width, height) {
  return {
    id,
    name: "Footer column",
    role: "section",
    semantic: { role: "section", confidence: 0.9 },
    bounds: { x, y: 0, width, height },
    styles: {},
    children: [],
  };
}

function buildSectionChild(id, x, y, width) {
  return {
    id,
    name: "Card",
    role: "section",
    semantic: { role: "section", confidence: 0.9 },
    bounds: { x, y, width, height: 220 },
    styles: { backgroundColor: "#ffffff", borderRadius: 12 },
    children: [],
  };
}

function buildImageChild(id, x, y) {
  return {
    id,
    name: "Logo Image",
    role: "image",
    semantic: { role: "image", confidence: 0.95 },
    bounds: { x, y, width: 140, height: 56 },
    styles: {},
    children: [],
  };
}

function buildTextChild(id, role, x, y) {
  return {
    id,
    name: role === "heading" ? "Title" : "Paragraph",
    role,
    semantic: { role, confidence: 0.9 },
    bounds: { x, y, width: 520, height: role === "heading" ? 48 : 64 },
    styles: role === "heading" ? { fontSize: 36 } : { fontSize: 18 },
    children: [],
  };
}
