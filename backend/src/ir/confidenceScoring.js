/**
 * Per-node subtree confidence (Phase 5). Scores 0–1 from layout, pattern, semantic, and text signals.
 */

const { resolveLowConfidenceFallback } = require("./rasterSliceFallback");

const BANDS = {
  high: 0.75,
  medium: 0.5,
};

/**
 * @param {number} score
 * @returns {"high" | "medium" | "low"}
 */
function confidenceBandFromScore(score) {
  if (score >= BANDS.high) {
    return "high";
  }
  if (score >= BANDS.medium) {
    return "medium";
  }
  return "low";
}

function clamp01(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function roundScore(value) {
  return Math.round(clamp01(value) * 100) / 100;
}

function hasBackendInference(node) {
  const reasons = node?.semantic?.inferredFrom;
  if (!Array.isArray(reasons)) {
    return false;
  }
  return reasons.some((r) => String(r || "").startsWith("backend-"));
}

function nodeHasAbsoluteChild(node) {
  const kids = Array.isArray(node?.children) ? node.children : [];
  return kids.some((c) => String(c?.raw?.layout?.layoutPositioning || "").toUpperCase() === "ABSOLUTE");
}

/**
 * @param {object} node Reconstructed Figma node
 * @param {{ kind?: string, pattern?: { kind?: string }, supportedV1?: string[], layout?: { mode?: string }, textPreview?: string }} partialIr
 */
function computeSubtreeConfidence(node, partialIr) {
  const flags = [];
  let score = 0.42;

  const semantic = Number(node?.semantic?.confidence || 0);
  if (semantic >= 0.85) {
    score += 0.18;
  } else if (semantic >= 0.7) {
    score += 0.1;
  } else if (semantic > 0) {
    score += 0.04;
    flags.push("low_semantic_confidence");
  } else {
    flags.push("missing_semantic");
  }

  const layoutMode = String(node?.layout || "").toLowerCase();
  const rawLayoutMode = String(node?.raw?.layout?.layoutMode || "").toUpperCase();
  if (layoutMode === "vertical" || layoutMode === "horizontal") {
    score += 0.16;
  } else if (rawLayoutMode === "VERTICAL" || rawLayoutMode === "HORIZONTAL") {
    score += 0.12;
  } else if (Array.isArray(node?.children) && node.children.length > 1) {
    score += 0.06;
    flags.push("inferred_layout");
  }

  const patternKind = partialIr?.pattern && typeof partialIr.pattern === "object" ? String(partialIr.pattern.kind || "generic") : "generic";
  if (patternKind !== "generic") {
    score += 0.14;
  }
  const supported = Array.isArray(partialIr?.supportedV1) ? partialIr.supportedV1 : [];
  if (supported.length > 0) {
    score += 0.04;
  } else if (Array.isArray(node?.children) && node.children.length > 0 && partialIr?.kind !== "text") {
    flags.push("unsupported_pattern");
  }

  if (partialIr?.kind === "text") {
    const text = String(node?.text || partialIr?.textPreview || "").trim();
    if (text) {
      score += 0.12;
    } else {
      flags.push("empty_text");
      score -= 0.12;
    }
  }

  const layoutIrMode = partialIr?.layout && typeof partialIr.layout === "object" ? String(partialIr.layout.mode || "") : "";
  if (layoutIrMode === "absolute") {
    score -= 0.1;
    flags.push("absolute_positioning");
  }
  if (layoutIrMode === "unknown" && Array.isArray(node?.children) && node.children.length > 0) {
    score -= 0.06;
    flags.push("unknown_layout_mode");
  }

  if (nodeHasAbsoluteChild(node)) {
    score -= 0.08;
    flags.push("absolute_children");
  }

  if (hasBackendInference(node) && semantic < 0.8) {
    score -= 0.05;
    flags.push("backend_reconstructed");
  }

  const rounded = roundScore(score);
  const band = confidenceBandFromScore(rounded);
  const out = {
    score: rounded,
    band,
    flags: flags.sort(),
  };
  const fallback = resolveLowConfidenceFallback(band, flags, node, partialIr);
  if (fallback) {
    out.fallback = fallback;
  }
  return out;
}

function irConfidenceFromNode(node, partialIr) {
  const full = computeSubtreeConfidence(node, partialIr);
  return {
    score: full.score,
    band: full.band,
    ...(full.flags.length > 0 ? { flags: full.flags } : {}),
    ...(full.fallback ? { fallback: full.fallback } : {}),
  };
}

module.exports = {
  BANDS,
  confidenceBandFromScore,
  computeSubtreeConfidence,
  irConfidenceFromNode,
};
