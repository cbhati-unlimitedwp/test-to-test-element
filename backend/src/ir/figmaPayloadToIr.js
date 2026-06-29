/**
 * Intermediate representation (IR) v1 — design-agnostic tree parallel to Figma export nodes.
 * Carries inferred layout roles and **pattern hints** (`inferPattern`) for Phase 4 recipes; does not replace the mapper yet.
 */

const { detectComponent } = require("../utils/componentRules");
const { inferPattern } = require("../utils/patternMatcher");
const { supportedV1ForPartialIr } = require("./patternTaxonomy");
const { irRecipeFromPattern } = require("./patternRecipes");
const { irConfidenceFromNode } = require("./confidenceScoring");
const { readNodeBreakpoint } = require("../utils/responsiveFrames");

const IR_VERSION = "1.0";
const MAX_TEXT_PREVIEW = 500;

function truncateText(value) {
  if (value == null || typeof value !== "string") {
    return undefined;
  }
  const t = value.trim();
  if (!t) {
    return undefined;
  }
  return t.length <= MAX_TEXT_PREVIEW ? t : `${t.slice(0, MAX_TEXT_PREVIEW)}…`;
}

function resolveLayoutMode(node) {
  const positioning = String(node?.raw?.layout?.layoutPositioning || "").toUpperCase();
  if (positioning === "ABSOLUTE") {
    return "absolute";
  }
  const layout = String(node.layout || "").toLowerCase();
  if (layout === "vertical" || layout === "horizontal") {
    return "flex";
  }
  return "unknown";
}

function resolveFlexDirection(node) {
  const layout = String(node.layout || "").toLowerCase();
  if (layout === "vertical") {
    return "column";
  }
  if (layout === "horizontal") {
    return "row";
  }
  return null;
}

function resolveStructuralKind(node, componentType) {
  if (componentType === "button") {
    return { kind: "button", textVariant: null };
  }
  if (componentType === "image") {
    return { kind: "image", textVariant: null };
  }
  if (componentType === "video") {
    return { kind: "video", textVariant: null };
  }
  if (componentType === "heading") {
    return { kind: "text", textVariant: "heading" };
  }
  if (componentType === "text") {
    return { kind: "text", textVariant: "body" };
  }
  if (componentType === "background-image") {
    return { kind: "region", textVariant: null, regionFlavor: "background-image" };
  }

  const layout = String(node.layout || "").toLowerCase();
  if (layout === "vertical") {
    return { kind: "stack", textVariant: null };
  }
  if (layout === "horizontal") {
    return { kind: "row", textVariant: null };
  }
  return { kind: "region", textVariant: null };
}

function countIrSubtree(node) {
  if (!node) {
    return 0;
  }
  let n = 1;
  const kids = Array.isArray(node.children) ? node.children : [];
  for (const c of kids) {
    n += countIrSubtree(c);
  }
  return n;
}

function collectKindCounts(roots, bucket) {
  for (const node of roots) {
    walkKinds(node, bucket);
  }
}

function walkKinds(node, bucket) {
  if (!node || typeof node !== "object") {
    return;
  }
  const k = String(node.kind || "unknown");
  bucket[k] = (bucket[k] || 0) + 1;
  const kids = Array.isArray(node.children) ? node.children : [];
  for (const c of kids) {
    walkKinds(c, bucket);
  }
}

/** Compact pattern annotation for IR (no childComponents / roleCounts; those stay on inferPattern for the mapper). */
function irPatternFromInference(inferred) {
  if (!inferred || typeof inferred !== "object") {
    return { kind: "generic" };
  }
  const out = { kind: String(inferred.kind || "generic") };
  if (Number.isFinite(Number(inferred.mediaIndex))) {
    out.mediaIndex = Number(inferred.mediaIndex);
  }
  if (Number.isFinite(Number(inferred.textIndex))) {
    out.textIndex = Number(inferred.textIndex);
  }
  if (Number.isFinite(Number(inferred.repeatedCount))) {
    out.repeatedCount = Number(inferred.repeatedCount);
  }
  return out;
}

function walkPatternKinds(node, bucket) {
  if (!node || typeof node !== "object") {
    return;
  }
  const pk = node.pattern && typeof node.pattern === "object" ? String(node.pattern.kind || "generic") : "generic";
  bucket[pk] = (bucket[pk] || 0) + 1;
  const kids = Array.isArray(node.children) ? node.children : [];
  for (const c of kids) {
    walkPatternKinds(c, bucket);
  }
}

function collectPatternCounts(roots, bucket) {
  for (const node of roots) {
    walkPatternKinds(node, bucket);
  }
}

function walkSupportedV1(node, bucket) {
  if (!node || typeof node !== "object") {
    return;
  }
  const tags = Array.isArray(node.supportedV1) ? node.supportedV1 : [];
  for (const t of tags) {
    const key = String(t || "");
    if (!key) {
      continue;
    }
    bucket[key] = (bucket[key] || 0) + 1;
  }
  const kids = Array.isArray(node.children) ? node.children : [];
  for (const c of kids) {
    walkSupportedV1(c, bucket);
  }
}

function collectSupportedV1Counts(roots, bucket) {
  for (const node of roots) {
    walkSupportedV1(node, bucket);
  }
}

function walkRecipeIds(node, bucket) {
  if (!node || typeof node !== "object") {
    return;
  }
  const rid = node.recipe && typeof node.recipe === "object" ? String(node.recipe.id || "") : "";
  if (rid) {
    bucket[rid] = (bucket[rid] || 0) + 1;
  }
  const kids = Array.isArray(node.children) ? node.children : [];
  for (const c of kids) {
    walkRecipeIds(c, bucket);
  }
}

function collectRecipeCounts(roots, bucket) {
  for (const node of roots) {
    walkRecipeIds(node, bucket);
  }
}

function walkConfidenceBands(node, bucket) {
  if (!node || typeof node !== "object") {
    return;
  }
  const band = node.confidence && typeof node.confidence === "object" ? String(node.confidence.band || "") : "";
  if (band === "high" || band === "medium" || band === "low") {
    bucket[band] = (bucket[band] || 0) + 1;
  }
  const kids = Array.isArray(node.children) ? node.children : [];
  for (const c of kids) {
    walkConfidenceBands(c, bucket);
  }
}

function collectConfidenceBandCounts(roots, bucket) {
  for (const node of roots) {
    walkConfidenceBands(node, bucket);
  }
}

function mapNodeToIr(node, isRoot = false) {
  if (!node || typeof node !== "object") {
    return null;
  }

  const componentType = detectComponent(node);
  const breakpoint = isRoot ? readNodeBreakpoint(node) : null;
  const { kind, textVariant, regionFlavor } = resolveStructuralKind(node, componentType);
  const zRaw = node?.raw?.geometry?.zIndex;
  const zIndex = Number.isFinite(Number(zRaw)) ? Number(zRaw) : null;
  const pattern = irPatternFromInference(inferPattern(node));
  const recipe = irRecipeFromPattern(pattern);
  const supportedV1 = supportedV1ForPartialIr({ kind, pattern, regionFlavor });
  const layout = {
    mode: resolveLayoutMode(node),
    flexDirection: resolveFlexDirection(node),
    bounds: node.bounds && typeof node.bounds === "object" ? { ...node.bounds } : null,
    zIndex,
  };
  const confidence = irConfidenceFromNode(node, {
    kind,
    pattern,
    supportedV1,
    layout,
    ...(kind === "text" ? { textPreview: truncateText(node.text) } : {}),
  });

  const irNode = {
    id: String(node.id || ""),
    kind,
    pattern,
    recipe,
    supportedV1,
    confidence,
    ...(breakpoint ? { breakpoint } : {}),
    source: {
      figmaType: node.figmaType != null ? String(node.figmaType) : null,
      type: node.type != null ? String(node.type) : null,
      role: node.role != null ? String(node.role) : null,
      semanticRole: node.semantic?.role != null ? String(node.semantic.role) : null,
      componentGuess: componentType,
    },
    layout,
    ...(textVariant ? { textVariant } : {}),
    ...(regionFlavor ? { regionFlavor } : {}),
    ...(kind === "text" ? { textPreview: truncateText(node.text) } : {}),
    children: Array.isArray(node.children)
      ? node.children.map((child) => mapNodeToIr(child, false)).filter(Boolean)
      : [],
  };

  return irNode;
}

/**
 * @param {unknown[]} selection Reconstructed Figma selection roots (same input as Elementor mapper).
 * @returns {{ irVersion: string, roots: object[], stats: { rootCount: number, totalNodes: number } }}
 */
function figmaPayloadToIr(selection) {
  const roots = Array.isArray(selection)
    ? selection.map((node) => mapNodeToIr(node, true)).filter(Boolean)
    : [];
  const totalNodes = roots.reduce((sum, r) => sum + countIrSubtree(r), 0);
  return {
    irVersion: IR_VERSION,
    roots,
    stats: {
      rootCount: roots.length,
      totalNodes,
    },
  };
}

function compactIrForDiagnostics(ir) {
  if (!ir || typeof ir !== "object") {
    return {};
  }
  const kindCounts = {};
  collectKindCounts(Array.isArray(ir.roots) ? ir.roots : [], kindCounts);
  const patternCounts = {};
  collectPatternCounts(Array.isArray(ir.roots) ? ir.roots : [], patternCounts);
  const supportedV1Counts = {};
  collectSupportedV1Counts(Array.isArray(ir.roots) ? ir.roots : [], supportedV1Counts);
  const recipeCounts = {};
  collectRecipeCounts(Array.isArray(ir.roots) ? ir.roots : [], recipeCounts);
  const confidenceBandCounts = {};
  collectConfidenceBandCounts(Array.isArray(ir.roots) ? ir.roots : [], confidenceBandCounts);
  return {
    irVersion: ir.irVersion,
    stats: ir.stats || { rootCount: 0, totalNodes: 0 },
    kindCounts,
    patternCounts,
    supportedV1Counts,
    recipeCounts,
    confidenceBandCounts,
  };
}

module.exports = {
  IR_VERSION,
  figmaPayloadToIr,
  compactIrForDiagnostics,
  mapNodeToIr,
};
