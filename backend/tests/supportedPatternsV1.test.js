/**
 * Phase 4 exit gate: every row in docs/SUPPORTED_PATTERNS_V1.md has a fixture + IR supportedV1 + rubric pass.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { reconstructSelection } = require("../src/pipeline/reconstructSelection");
const { figmaPayloadToIr } = require("../src/ir/figmaPayloadToIr");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { evaluateConversionRubric } = require("../src/utils/conversionRubric");

const PATTERN_FIXTURES = [
  {
    supportedV1: "stacked_sections",
    fixture: "stacked-sections-input.json",
    rootPatternKind: "stacked_sections",
  },
  {
    supportedV1: "header_row",
    fixture: "simple-heading-input.json",
    rootPatternKind: "single_heading_row",
  },
  {
    supportedV1: "hero_split",
    fixture: "hero-media-text-split-input.json",
    rootPatternKind: "media_text_split",
    designTokenCss: true,
  },
  {
    supportedV1: "card_grid",
    fixture: "card-grid-row-input.json",
    rootPatternKind: "repeated_cards_row",
    designTokenCss: true,
  },
  {
    supportedV1: "text_stack",
    fixture: "stacked-content-input.json",
    rootPatternKind: "text_cluster",
    designTokenCss: true,
  },
  {
    supportedV1: "simple_faq",
    fixture: "simple-faq-input.json",
    rootPatternKind: "simple_faq",
    designTokenCss: true,
  },
  {
    supportedV1: "footer_columns",
    fixture: "equal-footer-input.json",
    rootPatternKind: "equal_columns_row",
  },
  {
    supportedV1: "buttons",
    fixture: "header-mixed-row-input.json",
    rootPatternKind: "header_mixed_row",
    designTokenCss: true,
    minSupportedV1Count: { buttons: 1 },
  },
  {
    supportedV1: "images_and_video",
    fixture: "video-layer-input.json",
    minSupportedV1OnRoot: "images_and_video",
  },
];

function readFixture(name) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, "fixtures", name), "utf8"));
}

function countSupportedV1(ir) {
  const counts = {};
  function walk(node) {
    if (!node) {
      return;
    }
    const tags = Array.isArray(node.supportedV1) ? node.supportedV1 : [];
    for (const tag of tags) {
      counts[tag] = (counts[tag] || 0) + 1;
    }
    for (const child of Array.isArray(node.children) ? node.children : []) {
      walk(child);
    }
  }
  for (const root of Array.isArray(ir.roots) ? ir.roots : []) {
    walk(root);
  }
  return counts;
}

for (const row of PATTERN_FIXTURES) {
  test(`supported v1: ${row.supportedV1} (${row.fixture})`, () => {
    const payload = readFixture(row.fixture);
    const { selection } = reconstructSelection(payload.selection);
    const ir = figmaPayloadToIr(selection);
    const counts = countSupportedV1(ir);

    if (row.minSupportedV1OnRoot) {
      assert.ok(
        ir.roots.some((r) => Array.isArray(r.supportedV1) && r.supportedV1.includes(row.minSupportedV1OnRoot)),
        `expected root supportedV1 to include ${row.minSupportedV1OnRoot}`,
      );
    } else {
      assert.ok(
        Number(counts[row.supportedV1] || 0) >= 1,
        `expected supportedV1 tag ${row.supportedV1} on IR tree`,
      );
    }

    if (row.minSupportedV1Count) {
      for (const [tag, min] of Object.entries(row.minSupportedV1Count)) {
        assert.ok(Number(counts[tag] || 0) >= min, `expected at least ${min} nodes with ${tag}`);
      }
    }

    if (row.rootPatternKind) {
      assert.equal(ir.roots[0]?.pattern?.kind, row.rootPatternKind);
    }

    const result = convertSelectionToElementor(payload);
    const rubric = evaluateConversionRubric(result, {
      figmaImportMeta: true,
      confidenceBands: true,
      rootPatternKind: row.rootPatternKind,
      designTokenCss: row.designTokenCss,
    });
    assert.ok(rubric.pass, rubric.checks.filter((c) => !c.pass).map((c) => c.message).join("; "));
  });
}

test("logo_strip maps to card_grid supportedV1", () => {
  const payload = readFixture("logo-strip-row-input.json");
  const { selection } = reconstructSelection(payload.selection);
  const ir = figmaPayloadToIr(selection);
  assert.equal(ir.roots[0].pattern.kind, "logo_strip");
  assert.ok(countSupportedV1(ir).card_grid >= 1);
});
