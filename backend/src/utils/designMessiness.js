/**
 * Geometry-first "messy Figma" score for diverse client files (weak names, no auto-layout, absolute chaos).
 * Does not depend on layer names matching a template.
 */

const { scoreNodeComplexity, nodeHasAbsoluteChildren, childrenHaveOverlap } = require("../planner/complexityScoring");

const CONTAINER_ROLES = new Set(["section", "group", "frame", "component", "instance"]);

/**
 * @param {object} node
 */
function childAbsoluteRatio(node) {
  const kids = Array.isArray(node?.children) ? node.children : [];
  if (kids.length === 0) {
    return 0;
  }
  let absolute = 0;
  for (const child of kids) {
    if (String(child?.raw?.layout?.layoutPositioning || "").toUpperCase() === "ABSOLUTE") {
      absolute += 1;
    }
  }
  return absolute / kids.length;
}

/**
 * True when the client's Figma file did not use auto-layout on this node (raw API).
 * Backend may still infer row/column — that is a conversion guess, not client structure.
 * @param {object} node
 */
function lacksFigmaAutoLayout(node) {
  const rawMode = String(node?.raw?.layout?.layoutMode || "").toUpperCase();
  if (rawMode === "HORIZONTAL" || rawMode === "VERTICAL") {
    return false;
  }
  return rawMode === "NONE" || rawMode === "";
}

/**
 * @param {object} node
 */
function hasBackendLayoutInference(node) {
  const reasons = node?.semantic?.inferredFrom;
  if (!Array.isArray(reasons)) {
    return false;
  }
  return reasons.some((r) => {
    const s = String(r || "");
    return (
      s.startsWith("backend-") ||
      s.includes("backend-section") ||
      s.includes("backend-column") ||
      s.includes("backend-score")
    );
  });
}

/**
 * @param {object | null | undefined} figmaNode
 * @param {object | null | undefined} [irNode]
 * @returns {{ score: number, level: "low" | "medium" | "high", flags: string[] }}
 */
function scoreDesignMessiness(figmaNode, irNode) {
  if (!figmaNode || typeof figmaNode !== "object") {
    return { score: 0, level: "low", flags: [] };
  }

  const flags = [];
  let score = 0;

  const patternKind =
    irNode?.pattern && typeof irNode.pattern === "object" ? String(irNode.pattern.kind || "generic") : "generic";
  const supportedV1 = Array.isArray(irNode?.supportedV1) ? irNode.supportedV1 : [];
  const band = String(irNode?.confidence?.band || "medium");
  const semantic = Number(figmaNode?.semantic?.confidence || 0);

  if (patternKind === "generic") {
    score += 0.18;
    flags.push("generic_pattern");
  }
  if (supportedV1.length === 0 && Array.isArray(figmaNode.children) && figmaNode.children.length > 0) {
    score += 0.1;
    flags.push("unsupported_v1");
  }

  if (lacksFigmaAutoLayout(figmaNode)) {
    score += 0.24;
    flags.push("no_figma_auto_layout");
    if (hasBackendLayoutInference(figmaNode)) {
      score += 0.12;
      flags.push("backend_inferred_layout_on_raw_none");
    }
  }

  const absRatio = childAbsoluteRatio(figmaNode);
  if (absRatio >= 0.34) {
    score += 0.14 + Math.min(0.12, absRatio * 0.15);
    flags.push("many_absolute_children");
  }

  if (childrenHaveOverlap(figmaNode)) {
    score += 0.12;
    flags.push("overlapping_children");
  }

  const kids = Array.isArray(figmaNode.children) ? figmaNode.children : [];
  if (kids.length >= 6) {
    score += 0.08;
    flags.push("dense_children");
  }

  if (semantic > 0 && semantic < 0.72) {
    score += 0.1;
    flags.push("weak_semantic");
  }

  if (band === "low") {
    score += 0.12;
    flags.push("low_confidence_band");
  }

  const complexity = scoreNodeComplexity(figmaNode);
  if (complexity.score >= 0.45) {
    score += 0.1;
    flags.push("high_paint_complexity");
  }

  const role = String(figmaNode.role || figmaNode.type || "").toLowerCase();
  if (!CONTAINER_ROLES.has(role) && kids.length > 0) {
    score += 0.05;
  }

  const normalized = Math.min(1, Math.round(score * 100) / 100);
  let level = "low";
  if (normalized >= 0.55) {
    level = "high";
  } else if (normalized >= 0.32) {
    level = "medium";
  }

  return { score: normalized, level, flags };
}

/**
 * @param {object} figmaNode
 * @param {object} [irNode]
 */
function shouldPreferRasterFallback(figmaNode, irNode) {
  const messiness = scoreDesignMessiness(figmaNode, irNode);
  const complexity = scoreNodeComplexity(figmaNode);
  return (
    messiness.level === "high" ||
    (messiness.level === "medium" && (complexity.hasGradient || complexity.hasOverlap || complexity.hasBlur))
  );
}

/**
 * Page-level summary for diagnostics (client-agnostic quality hint).
 * @param {object[]} selection
 * @param {object} ir
 */
function summarizeDesignMessiness(selection, ir) {
  const roots = Array.isArray(ir?.roots) ? ir.roots : [];
  const byId = new Map();
  function indexIr(node) {
    if (!node) {
      return;
    }
    byId.set(String(node.id || ""), node);
    for (const child of Array.isArray(node.children) ? node.children : []) {
      indexIr(child);
    }
  }
  for (const root of roots) {
    indexIr(root);
  }

  let high = 0;
  let medium = 0;
  let low = 0;
  let maxScore = 0;

  function walk(node) {
    if (!node) {
      return;
    }
    const irNode = byId.get(String(node.id || "")) || null;
    const m = scoreDesignMessiness(node, irNode);
    if (m.level === "high") {
      high += 1;
    } else if (m.level === "medium") {
      medium += 1;
    } else {
      low += 1;
    }
    maxScore = Math.max(maxScore, m.score);
    for (const child of Array.isArray(node.children) ? node.children : []) {
      walk(child);
    }
  }

  for (const root of Array.isArray(selection) ? selection : []) {
    walk(root);
  }

  return {
    highMessyRegionCount: high,
    mediumMessyRegionCount: medium,
    lowMessyRegionCount: low,
    maxMessinessScore: Math.round(maxScore * 100) / 100,
    recommendation:
      high >= 2 || maxScore >= 0.55
        ? "hybrid_or_perfect_match"
        : maxScore >= 0.35
          ? "hybrid_default"
          : "editable_ok",
  };
}

module.exports = {
  scoreDesignMessiness,
  shouldPreferRasterFallback,
  summarizeDesignMessiness,
  lacksFigmaAutoLayout,
  childAbsoluteRatio,
};
