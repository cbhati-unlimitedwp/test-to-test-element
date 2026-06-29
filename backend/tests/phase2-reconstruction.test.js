const test = require("node:test");
const assert = require("node:assert/strict");
const { detectComponentWithScore } = require("../src/utils/componentRules");
const { reconstructSelection } = require("../src/pipeline/reconstructSelection");
const { shouldFlattenContainer } = require("../src/utils/componentRules");

test("score engine detects button without naming hints", () => {
  const node = {
    id: "btn-weak-name",
    name: "Group 17",
    bounds: { x: 0, y: 0, width: 180, height: 52 },
    styles: {
      backgroundColor: "#2a6dff",
      borderRadius: 10,
    },
    children: [
      {
        id: "txt",
        name: "Label",
        role: "text",
        semantic: { role: "text", confidence: 0.9 },
        bounds: { x: 12, y: 10, width: 120, height: 24 },
      },
    ],
  };

  const result = detectComponentWithScore(node);
  assert.equal(result.component, "button");
  assert.ok(result.scores.button > result.scores.section);
});

test("reconstruction infers horizontal layout from geometry", () => {
  const input = [
    {
      id: "parent",
      name: "Group 9",
      role: "group",
      layout: "none",
      bounds: { x: 0, y: 0, width: 900, height: 300 },
      styles: {},
      children: [
        {
          id: "left",
          name: "Layer 1",
          role: "group",
          semantic: { role: "group", confidence: 0.4 },
          bounds: { x: 40, y: 80, width: 360, height: 160 },
          styles: {},
          children: [],
        },
        {
          id: "right",
          name: "Layer 2",
          role: "group",
          semantic: { role: "group", confidence: 0.4 },
          bounds: { x: 460, y: 86, width: 360, height: 160 },
          styles: {},
          children: [],
        },
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  assert.equal(reconstructed.selection[0].layout, "horizontal");
  assert.ok(reconstructed.diagnostics.layoutInferences >= 1);
  assert.ok(reconstructed.diagnostics.semanticReconciliations >= 1);
});

test("reconstruction upgrades vertical-tagged parent to horizontal when geometry is a row", () => {
  const input = [
    {
      id: "wrap",
      name: "Section",
      type: "section",
      role: "section",
      layout: "vertical",
      bounds: { x: 0, y: 0, width: 1440, height: 1200 },
      styles: { width: 1440, height: 1200 },
      semantic: { role: "section", confidence: 0.85 },
      children: [
        {
          id: "col-text",
          name: "Text column",
          type: "section",
          role: "section",
          layout: "vertical",
          bounds: { x: 0, y: 437, width: 624, height: 655 },
          styles: {},
          semantic: { role: "section", confidence: 0.85 },
          children: [],
        },
        {
          id: "col-image",
          name: "Image frame",
          type: "section",
          role: "section",
          layout: "none",
          bounds: { x: 740, y: 414, width: 700, height: 700 },
          styles: {},
          semantic: { role: "section", confidence: 0.85 },
          children: [],
        },
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  assert.equal(reconstructed.selection[0].layout, "horizontal");
  assert.ok(reconstructed.diagnostics.layoutInferences >= 1);
});

test("reconstruction detects horizontal row when a header sits above side-by-side columns", () => {
  const input = [
    {
      id: "wrap",
      name: "MinimallyInvasive-like",
      type: "section",
      role: "section",
      layout: "vertical",
      bounds: { x: 0, y: 0, width: 1440, height: 1114 },
      styles: { width: 1440, height: 1114 },
      semantic: { role: "section", confidence: 0.85 },
      children: [
        {
          id: "header-band",
          name: "Header",
          type: "section",
          role: "section",
          layout: "vertical",
          bounds: { x: 219, y: 0, width: 1000, height: 334 },
          styles: {},
          semantic: { role: "section", confidence: 0.85 },
          children: [],
        },
        {
          id: "col-text",
          name: "Text column",
          type: "section",
          role: "section",
          layout: "vertical",
          bounds: { x: 0, y: 437, width: 624, height: 655 },
          styles: {},
          semantic: { role: "section", confidence: 0.85 },
          children: [],
        },
        {
          id: "col-image",
          name: "Image frame",
          type: "section",
          role: "section",
          layout: "none",
          bounds: { x: 740, y: 414, width: 700, height: 700 },
          styles: {},
          semantic: { role: "section", confidence: 0.85 },
          children: [],
        },
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  assert.equal(reconstructed.selection[0].layout, "horizontal");
});

test("reconstruction normalizes hero-like mixed media and text group", () => {
  const input = [
    {
      id: "hero",
      name: "Group 101",
      role: "group",
      layout: "none",
      bounds: { x: 0, y: 0, width: 1200, height: 520 },
      styles: {},
      children: [
        {
          id: "text-cluster",
          name: "Cluster",
          role: "group",
          semantic: { role: "group", confidence: 0.4 },
          bounds: { x: 80, y: 120, width: 460, height: 260 },
          styles: {},
          children: [
            {
              id: "heading",
              name: "Heading",
              role: "heading",
              semantic: { role: "heading", confidence: 0.9 },
              bounds: { x: 80, y: 120, width: 430, height: 90 },
              styles: { fontSize: 56 },
              children: [],
            },
            {
              id: "desc",
              name: "Description",
              role: "text",
              semantic: { role: "text", confidence: 0.9 },
              bounds: { x: 80, y: 230, width: 420, height: 90 },
              styles: { fontSize: 20 },
              children: [],
            },
          ],
        },
        {
          id: "hero-image",
          name: "Image 22",
          role: "image",
          semantic: { role: "image", confidence: 0.92 },
          bounds: { x: 620, y: 90, width: 500, height: 320 },
          styles: {},
          children: [],
        },
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  const hero = reconstructed.selection[0];
  assert.equal(hero.layout, "horizontal");
  assert.equal(hero.children[0].id, "text-cluster");
  assert.equal(hero.children[1].id, "hero-image");
  assert.ok(reconstructed.diagnostics.heroSplitNormalizations >= 1);
  assert.ok(reconstructed.diagnostics.reorderedChildren >= 0);
});

test("reconstruction groups absolute children into vertical section bands", () => {
  const input = [
    {
      id: "page-root",
      name: "Landing Page",
      role: "group",
      layout: "none",
      bounds: { x: 0, y: 0, width: 1200, height: 1800 },
      styles: {},
      children: [
        makeNode("n1", "heading", 60, 40, 460, 80),
        makeNode("n2", "text", 60, 150, 620, 60),
        makeNode("n3", "image", 640, 70, 460, 260),
        makeNode("n4", "heading", 60, 520, 440, 70),
        makeNode("n5", "text", 60, 620, 520, 60),
        makeNode("n6", "image", 620, 560, 480, 250),
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  const root = reconstructed.selection[0];
  assert.equal(root.layout, "vertical");
  assert.ok(Array.isArray(root.children));
  assert.ok(root.children.length >= 2);
  assert.ok(root.children.every((child) => String(child.id || "").includes("-band-")));
  assert.ok(reconstructed.diagnostics.sectionBandGroups >= 2);
});

test("reconstruction builds horizontal columns from x clusters", () => {
  const input = [
    {
      id: "section-root",
      name: "Services",
      role: "group",
      layout: "none",
      bounds: { x: 0, y: 0, width: 1200, height: 700 },
      styles: {},
      children: [
        makeNode("l1", "heading", 70, 80, 420, 70),
        makeNode("l2", "text", 70, 180, 430, 90),
        makeNode("r1", "image", 650, 90, 430, 250),
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  const root = reconstructed.selection[0];
  assert.equal(root.layout, "horizontal");
  assert.ok(Array.isArray(root.children));
  assert.equal(root.children.length, 2);
  assert.ok(root.children.every((child) => String(child.id || "").includes("-col-")));
  assert.ok(reconstructed.diagnostics.columnGroups >= 2);
});

test("reconstruction filters invisible nodes from raw metadata", () => {
  const input = [
    {
      id: "invisible-root",
      name: "Root",
      role: "group",
      layout: "vertical",
      bounds: { x: 0, y: 0, width: 800, height: 600 },
      styles: {},
      children: [
        {
          ...makeNode("v1", "heading", 40, 40, 400, 60),
          raw: { layout: { visible: true } },
        },
        {
          ...makeNode("v2", "text", 40, 130, 420, 80),
          raw: { layout: { visible: false } },
        },
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  const root = reconstructed.selection[0];
  assert.equal(root.children.length, 1);
  assert.equal(root.children[0].id, "v1");
  assert.ok(reconstructed.diagnostics.invisibleNodesSkipped >= 1);
});

test("reconstruction infers vertical layout from raw constraints", () => {
  const input = [
    {
      id: "constraint-root",
      name: "Constraint Group",
      role: "group",
      layout: "none",
      bounds: { x: 0, y: 0, width: 1000, height: 600 },
      styles: {},
      children: [
        {
          ...makeNode("c1", "heading", 60, 60, 420, 80),
          raw: { layout: { visible: true, constraints: { horizontal: "STRETCH", vertical: "MIN" } } },
        },
        {
          ...makeNode("c2", "text", 60, 180, 420, 100),
          raw: { layout: { visible: true, constraints: { horizontal: "STRETCH", vertical: "MIN" } } },
        },
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  assert.equal(reconstructed.selection[0].layout, "vertical");
  assert.ok(reconstructed.diagnostics.constraintLayoutInferences >= 1);
});

test("reconstruction avoids section/column grouping on heavy overlaps", () => {
  const input = [
    {
      id: "overlap-root",
      name: "Overlay Group",
      role: "group",
      layout: "none",
      bounds: { x: 0, y: 0, width: 1200, height: 900 },
      styles: {},
      children: [
        makeNode("o1", "image", 100, 120, 600, 360),
        makeNode("o2", "text", 220, 200, 500, 240),
        makeNode("o3", "heading", 180, 160, 420, 120),
        makeNode("o4", "button", 260, 360, 240, 80),
      ],
    },
  ];

  const reconstructed = reconstructSelection(input);
  const root = reconstructed.selection[0];
  const hasGeneratedBands = root.children.some((child) => String(child.id || "").includes("-band-"));
  const hasGeneratedCols = root.children.some((child) => String(child.id || "").includes("-col-"));

  assert.equal(hasGeneratedBands, false);
  assert.equal(hasGeneratedCols, false);
});

test("mask/clip containers are not flattened", () => {
  const node = {
    id: "clip-container",
    name: "Mask Group",
    role: "section",
    layout: "none",
    styles: {},
    raw: {
      layout: {
        clipsContent: true,
      },
    },
    semantic: {
      role: "section",
      confidence: 0.8,
    },
    children: [
      makeNode("clip-child", "image", 0, 0, 300, 200),
    ],
  };

  assert.equal(shouldFlattenContainer(node), false);
});

function makeNode(id, role, x, y, width, height) {
  return {
    id,
    name: `${role}-${id}`,
    role,
    semantic: { role, confidence: 0.9 },
    bounds: { x, y, width, height },
    styles: {},
    children: [],
  };
}
