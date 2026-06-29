/**
 * Rule-based conversion planner (Phase 8a).
 * Chooses per-section strategy; does not generate Elementor JSON.
 */

const { createElementId } = require("../utils/elementId");
const { scoreNodeComplexity, subtreeHasVectorGraphics } = require("./complexityScoring");
const {
  PLAN_VERSION,
  PLANNER_MODES,
  normalizeConversionPlan,
  validateConversionPlan,
  summarizePlanSections,
  flattenPlanSections,
} = require("./conversionPlanSchema");
const {
  fallbackAssetRefForSourceNodeId,
  fallbackBgAssetRefForSourceNodeId,
  fallbackSvgAssetRefForSourceNodeId,
} = require("./fallbackAssetRef");
const {
  loadStrategyClassifierModel,
  predictStrategy,
  mergeClassifierWithRules,
  extractStrategyFeatureVector,
  MIN_EXAMPLES_TO_PREDICT,
} = require("./strategyClassifier");
const { scoreDesignMessiness } = require("../utils/designMessiness");
const { classifySection: classifyPageSection } = require("./sectionTypeClassifier");
const { enrichConversionPlan, resolveElementorProEnabled, resolveUseClassifier } = require("./planEnrichment");
const { selectWidgetPlan } = require("./widgetSelector");

const FALLBACK_ASSET_STRATEGIES = new Set(["png_fallback", "svg_fallback", "hybrid"]);

/**
 * @param {object[]} selection
 * @param {string} nodeId
 * @returns {object | null}
 */
function findNodeById(selection, nodeId) {
  const target = String(nodeId || "");
  if (!target) {
    return null;
  }

  function walk(node) {
    if (!node || typeof node !== "object") {
      return null;
    }
    if (String(node.id || "") === target) {
      return node;
    }
    const kids = Array.isArray(node.children) ? node.children : [];
    for (const child of kids) {
      const hit = walk(child);
      if (hit) {
        return hit;
      }
    }
    return null;
  }

  for (const root of Array.isArray(selection) ? selection : []) {
    const hit = walk(root);
    if (hit) {
      return hit;
    }
  }
  return null;
}

/**
 * @param {object} irNode
 */
function resolveSectionType(irNode) {
  const patternKind =
    irNode?.pattern && typeof irNode.pattern === "object" ? String(irNode.pattern.kind || "generic") : "generic";
  if (patternKind !== "generic") {
    return patternKind;
  }
  const supported = Array.isArray(irNode?.supportedV1) ? irNode.supportedV1 : [];
  if (supported.length === 1) {
    return supported[0];
  }
  return String(irNode?.kind || "region");
}

/**
 * @param {object} figmaNode
 * @returns {string[]}
 */
function collectEditableTextChildIds(figmaNode) {
  const ids = [];
  function walk(node) {
    if (!node || typeof node !== "object") {
      return;
    }
    const role = String(node.role || node.type || "").toLowerCase();
    // Images, icons and videos are preserved as live Elementor widgets too —
    // without this, hybrid sections with image columns collapse: the image
    // column is dropped and only baked into the background PNG, while the
    // sibling text widget always lays out at flex-start, overlapping the
    // baked image instead of sitting next to it.
    if (
      role === "heading" ||
      role === "text" ||
      role === "button" ||
      role === "image" ||
      role === "icon" ||
      role === "video"
    ) {
      const id = String(node.id || "");
      if (id) {
        ids.push(id);
      }
    }
    for (const child of Array.isArray(node.children) ? node.children : []) {
      walk(child);
    }
  }
  walk(figmaNode);
  return ids;
}

/**
 * True when subtree content can be represented with free Elementor widgets (no raster-only path).
 *
 * @param {{ figmaNode: object, complexity: object, messiness?: object }} params
 * @returns {boolean}
 */
function canBeFullyEditable({ figmaNode, complexity }) {
  if (!figmaNode || typeof figmaNode !== "object") {
    return false;
  }
  if (complexity.hasVectors || complexity.hasRotation) {
    return false;
  }
  if (complexity.hasAbsoluteChildren && complexity.hasOverlap) {
    return false;
  }
  if (complexity.hasMask && complexity.hasAbsoluteChildren) {
    return false;
  }
  if (complexity.hasBlur && complexity.hasOverlap && complexity.hasAbsoluteChildren) {
    return false;
  }
  const preserveEditableChildIds = collectEditableTextChildIds(figmaNode);
  return preserveEditableChildIds.length > 0;
}

/**
 * Effective messiness level — high band starts at 0.7 when content is fully editable.
 *
 * @param {{ score: number, level: string }} messiness
 * @param {boolean} fullyEditable
 */
function effectiveMessinessLevel(messiness, fullyEditable) {
  const score = Number(messiness?.score || 0);
  if (fullyEditable) {
    if (score >= 0.7) return "high";
    if (score >= 0.32) return "medium";
    return "low";
  }
  return messiness.level;
}

/**
 * @param {object} params
 * @returns {{ strategy: string, reason: string, preserveEditableChildIds: string[] }}
 */
function decideStrategyRules({
  mode,
  irNode,
  figmaNode,
  complexity,
  responsiveDiagnostics,
}) {
  const band = irNode?.confidence?.band || "medium";
  const score = Number(irNode?.confidence?.score || 0);
  const fallback = irNode?.confidence?.fallback;
  const patternKind =
    irNode?.pattern && typeof irNode.pattern === "object" ? String(irNode.pattern.kind || "generic") : "generic";
  const supportedV1 = Array.isArray(irNode?.supportedV1) ? irNode.supportedV1 : [];
  const hasSupportedV1 = supportedV1.length > 0;
  const preserveEditableChildIds = collectEditableTextChildIds(figmaNode);
  const messiness = scoreDesignMessiness(figmaNode, irNode);
  const fullyEditable = canBeFullyEditable({ figmaNode, complexity });
  const messinessLevel = effectiveMessinessLevel(messiness, fullyEditable);
  const absoluteLayoutRisk =
    complexity.hasAbsoluteChildren ||
    (Array.isArray(messiness.flags) && messiness.flags.includes("many_absolute_children")) ||
    (Array.isArray(irNode?.confidence?.flags) && irNode.confidence.flags.includes("absolute_children"));

  const visualRisk =
    complexity.hasGradient ||
    complexity.hasBlur ||
    complexity.hasMask ||
    complexity.hasRotation ||
    (complexity.hasEffects && complexity.hasOverlap);

  const structuralRisk =
    complexity.hasAbsoluteChildren ||
    complexity.hasOverlap ||
    fallback === "raster_slice_candidate" ||
    (band === "low" && patternKind === "generic") ||
    messinessLevel === "high";

  if (
    fullyEditable &&
    messiness.score < 0.7 &&
    !complexity.hasVectors &&
    fallback !== "raster_slice_candidate" &&
    !absoluteLayoutRisk
  ) {
    if (patternKind !== "generic" || hasSupportedV1 || band !== "low") {
      return {
        strategy: "editable_elementor",
        reason: "Structured content maps to editable widgets; prefer full Elementor tree.",
        preserveEditableChildIds,
      };
    }
  }

  if (messinessLevel === "high" && mode !== "editable" && patternKind === "generic") {
    if (
      fullyEditable &&
      preserveEditableChildIds.length > 0 &&
      fallback !== "raster_slice_candidate" &&
      !absoluteLayoutRisk
    ) {
      return {
        strategy: "editable_elementor",
        reason: "Messy generic layout but all leaves are editable widgets.",
        preserveEditableChildIds,
      };
    }
    if (preserveEditableChildIds.length > 0) {
      return {
        strategy: "hybrid",
        reason: "High design messiness (no template match); hybrid preserves copy.",
        preserveEditableChildIds,
      };
    }
    return {
      strategy: visualRisk || complexity.hasVectors ? "png_fallback" : "manual_review",
      reason: "High messiness on generic structure; raster or manual review.",
      preserveEditableChildIds: [],
    };
  }

  if (score < 0.5 || fallback === "needs_manual") {
    return {
      strategy: "manual_review",
      reason: "Low confidence or needs_manual fallback from IR.",
      preserveEditableChildIds,
    };
  }

  if (responsiveDiagnostics?.mode === "multi_frame_v1" && band === "low") {
    return {
      strategy: "manual_review",
      reason: "Multi-frame export with low confidence on this section.",
      preserveEditableChildIds,
    };
  }

  if (mode === "perfect_match") {
    if (visualRisk || structuralRisk || complexity.hasVectors) {
      return {
        strategy: complexity.hasVectors && !visualRisk ? "svg_fallback" : "png_fallback",
        reason: "Perfect match mode prefers raster/SVG for complex visuals.",
        preserveEditableChildIds: [],
      };
    }
  }

  if (fallback === "raster_slice_candidate") {
    if (mode === "editable" && preserveEditableChildIds.length > 0 && !visualRisk) {
      return {
        strategy: "hybrid",
        reason: "Structural risk flagged; keep text editable, rasterize decorative regions (Phase 8c).",
        preserveEditableChildIds,
      };
    }
    return {
      strategy: mode === "perfect_match" ? "png_fallback" : "hybrid",
      reason: "Raster slice candidate from confidence engine.",
      preserveEditableChildIds: mode === "hybrid" ? preserveEditableChildIds : [],
    };
  }

  if (patternKind === "media_text_split" || (hasSupportedV1 && supportedV1.includes("hero_split"))) {
    if (fullyEditable && !complexity.hasVectors && !complexity.hasRotation) {
      return {
        strategy: "editable_elementor",
        reason: "Media/text split with editable widget mapping.",
        preserveEditableChildIds,
      };
    }
    if (visualRisk || complexity.hasVectors) {
      return {
        strategy: "hybrid",
        reason: "Hero/media split with complex visuals; editable copy where possible.",
        preserveEditableChildIds,
      };
    }
    if (band === "high" && score >= 0.75) {
      return {
        strategy: "editable_elementor",
        reason: "Supported hero split with high confidence.",
        preserveEditableChildIds,
      };
    }
  }

  if (complexity.hasVectors && !hasSupportedV1) {
    if (mode === "editable" && preserveEditableChildIds.length > 0) {
      return {
        strategy: "hybrid",
        reason: "Vector artwork with editable text nearby.",
        preserveEditableChildIds,
      };
    }
    return {
      strategy: subtreeHasVectorGraphics(figmaNode) && !visualRisk ? "svg_fallback" : "png_fallback",
      reason: "Vector or decorative graphics without supported V1 pattern.",
      preserveEditableChildIds: [],
    };
  }

  if (visualRisk && (mode === "perfect_match" || mode === "hybrid")) {
    if (fullyEditable && preserveEditableChildIds.length > 0 && mode === "hybrid") {
      return {
        strategy: "editable_elementor",
        reason: "Visual effects present but content remains fully widget-mappable.",
        preserveEditableChildIds,
      };
    }
    if (preserveEditableChildIds.length > 0 && mode === "hybrid") {
      return {
        strategy: "hybrid",
        reason: "Gradients/effects/masks present; hybrid preserves copy.",
        preserveEditableChildIds,
      };
    }
    return {
      strategy: "png_fallback",
      reason: "Complex paint or effects require raster fallback for visual parity.",
      preserveEditableChildIds: [],
    };
  }

  if (structuralRisk && mode !== "editable") {
    if (fullyEditable && messiness.score < 0.7 && !absoluteLayoutRisk) {
      return {
        strategy: "editable_elementor",
        reason: "Structural noise but editable widget mapping is complete.",
        preserveEditableChildIds,
      };
    }
    return {
      strategy: "hybrid",
      reason: "Absolute layout or overlap; hybrid reduces flex breakage.",
      preserveEditableChildIds,
    };
  }

  if (hasSupportedV1 && band === "high" && score >= 0.75 && complexity.score < 0.35) {
    if (messiness.score >= 0.5 && mode !== "editable") {
      return {
        strategy: preserveEditableChildIds.length > 0 ? "hybrid" : "png_fallback",
        reason: "Supported V1 but messy layout signals; hybrid/fallback for visual parity.",
        preserveEditableChildIds: preserveEditableChildIds.length > 0 ? preserveEditableChildIds : [],
      };
    }
    return {
      strategy: "editable_elementor",
      reason: "Supported V1 pattern with high confidence and low complexity.",
      preserveEditableChildIds,
    };
  }

  if (band === "high" && score >= 0.75 && complexity.score < 0.45 && patternKind !== "generic") {
    if (messiness.score >= 0.45 && mode === "hybrid") {
      return {
        strategy: preserveEditableChildIds.length > 0 ? "hybrid" : "editable_elementor",
        reason: "Recognized pattern with residual layout messiness; hybrid when copy exists.",
        preserveEditableChildIds,
      };
    }
    return {
      strategy: "editable_elementor",
      reason: "Recognized pattern with high confidence.",
      preserveEditableChildIds,
    };
  }

  if (mode === "editable" && band !== "low" && messiness.score < 0.65) {
    return {
      strategy: "editable_elementor",
      reason: "Editable mode with acceptable confidence and low messiness.",
      preserveEditableChildIds,
    };
  }

  if (band === "medium" || messiness.level === "medium") {
    return {
      strategy: preserveEditableChildIds.length > 0 ? "hybrid" : "editable_elementor",
      reason:
        messiness.level !== "low"
          ? "Medium confidence or messy client layout; hybrid when copy should stay editable."
          : "Medium confidence; hybrid when copy should stay editable.",
      preserveEditableChildIds,
    };
  }

  return {
    strategy: "manual_review",
    reason: "No rule matched with sufficient confidence.",
    preserveEditableChildIds,
  };
}

/**
 * @param {object} input
 * @returns {object}
 */
function shouldUseStrategyClassifier(input, model) {
  if (input?.useClassifier !== true) {
    return false;
  }
  return Boolean(model && model.exampleCount >= MIN_EXAMPLES_TO_PREDICT);
}

/**
 * @param {object} params
 * @returns {{ strategy: string, reason: string, preserveEditableChildIds: string[], classifier?: object }}
 */
function decideStrategy(params) {
  const ruleDecision = decideStrategyRules(params);
  const model = params.classifierModel !== undefined ? params.classifierModel : loadStrategyClassifierModel();
  if (!params.useClassifier || !model) {
    return ruleDecision;
  }

  const sectionType = resolveSectionType(params.irNode);
  const features = extractStrategyFeatureVector({
    irNode: params.irNode,
    complexity: params.complexity,
    responsiveDiagnostics: params.responsiveDiagnostics,
    sectionType,
    pageSectionType: params.pageSectionType,
    pageSectionConfidence: params.pageSectionConfidence,
    widgetPlan: params.widgetPlan,
    visualQa: params.visualQa,
    visualScore: params.visualScore,
    editableChildCount: ruleDecision.preserveEditableChildIds.length,
  });
  const prediction = predictStrategy(model, features);
  return mergeClassifierWithRules(ruleDecision, prediction);
}

const MAX_PLAN_DEPTH = 4;
const MAX_PLAN_CHILDREN_PER_LEVEL = 16;

/**
 * @param {object} irChild
 * @param {object | null} figmaNode
 */
function shouldPlanIrChild(irChild, figmaNode) {
  if (!irChild || typeof irChild !== "object") {
    return false;
  }
  const kind = String(irChild.kind || "");
  if (kind === "text" || kind === "button" || kind === "image" || kind === "video") {
    return false;
  }
  const pk = String(irChild?.pattern?.kind || "generic");
  if (pk !== "generic") {
    return true;
  }
  if (figmaNode) {
    const messiness = scoreDesignMessiness(figmaNode, irChild);
    if (messiness.score >= 0.32) {
      return true;
    }
    const kids = Array.isArray(figmaNode.children) ? figmaNode.children : [];
    if (kids.length >= 3 && (kind === "stack" || kind === "row" || kind === "region")) {
      return true;
    }
  }
  return kind === "stack" || kind === "row" || kind === "region";
}

/**
 * Recursively clear `fallbackBgAssetRef` on hybrid sections whose subtree
 * already contains another hybrid/png_fallback section. Returns `true` when
 * this section (or any descendant) still wants a fallback background.
 *
 * @param {object} section
 * @returns {boolean}
 */
function pruneRedundantFallbackBg(section) {
  if (!section || typeof section !== "object") {
    return false;
  }
  const children = Array.isArray(section.children) ? section.children : [];
  let descendantPaintsBackground = false;
  for (const child of children) {
    if (pruneRedundantFallbackBg(child)) {
      descendantPaintsBackground = true;
    }
  }

  const strategy = String(section.strategy || "");
  const paintsItsOwnBackground = strategy === "png_fallback" || strategy === "svg_fallback";

  if (strategy === "hybrid" && descendantPaintsBackground) {
    section.fallbackBgAssetRef = null;
  }

  return (
    paintsItsOwnBackground ||
    (strategy === "hybrid" && Boolean(section.fallbackBgAssetRef)) ||
    descendantPaintsBackground
  );
}

/**
 * @param {object} irNode
 * @param {object[]} selection
 * @param {object} ctx
 * @param {number} depth
 * @param {{ sectionIndex: number, totalSections: number, parentSectionType?: string }} [pageCtx]
 */
function buildPlanSectionTree(irNode, selection, ctx, depth, pageCtx) {
  const sourceNodeId = String(irNode?.id || "");
  const figmaNode = findNodeById(selection, sourceNodeId);
  if (!figmaNode || !sourceNodeId) {
    return null;
  }

  const complexity = scoreNodeComplexity(figmaNode);

  // Phase 1: classify before strategy so the k-NN classifier (Phase 6) can use
  // pageSectionType, widget hints, and optional per-section visual QA.
  const pageSection = depth === 0
    ? classifyPageSection(
        figmaNode,
        irNode,
        {
          totalSections: pageCtx?.totalSections || 1,
          sectionIndex: pageCtx?.sectionIndex || 0,
        },
        { retrievalBoost: true },
      )
    : classifyPageSection(
        figmaNode,
        irNode,
        {
          totalSections: 1,
          sectionIndex: 0,
          parentSectionType: pageCtx?.parentSectionType,
        },
        { retrievalBoost: depth <= 1 },
      );

  const rulePreview = decideStrategyRules({
    mode: ctx.mode,
    irNode,
    figmaNode,
    complexity,
    responsiveDiagnostics: ctx.responsiveDiagnostics,
  });

  const widgetPlanPreview = selectWidgetPlan(
    {
      pageSectionType: pageSection.sectionType,
      pageSectionConfidence: pageSection.confidence,
      strategy: rulePreview.strategy,
    },
    figmaNode,
    { elementorProEnabled: ctx.elementorProEnabled },
  );

  const visualQa = ctx.sectionVisualQaById?.[sourceNodeId] || null;

  const decision = decideStrategy({
    mode: ctx.mode,
    irNode,
    figmaNode,
    complexity,
    responsiveDiagnostics: ctx.responsiveDiagnostics,
    useClassifier: ctx.useClassifier,
    classifierModel: ctx.classifierModel,
    visualScore: ctx.visualScore,
    pageSectionType: pageSection.sectionType,
    pageSectionConfidence: pageSection.confidence,
    widgetPlan: widgetPlanPreview,
    visualQa,
  });

  const needsFallbackAsset = FALLBACK_ASSET_STRATEGIES.has(decision.strategy);
  const wantsSvg = decision.strategy === "svg_fallback";

  const section = {
    sourceNodeId,
    elementorElementId: createElementId(sourceNodeId),
    name: String(figmaNode.name || irNode.name || ""),
    sectionType: resolveSectionType(irNode),
    pageSectionType: pageSection.sectionType,
    pageSectionConfidence: pageSection.confidence,
    pageSectionAlternates: pageSection.alternates,
    pageSectionRetrievalBoost:
      pageSection.retrievalBoost && typeof pageSection.retrievalBoost === "object"
        ? pageSection.retrievalBoost
        : null,
    strategy: decision.strategy,
    confidence: Number(irNode?.confidence?.score || 0),
    complexity: {
      hasVectors: complexity.hasVectors,
      hasGradient: complexity.hasGradient,
      hasEffects: complexity.hasEffects,
      hasOverlap: complexity.hasOverlap,
      hasMask: complexity.hasMask,
      hasAbsoluteChildren: complexity.hasAbsoluteChildren,
      messinessScore: scoreDesignMessiness(figmaNode, irNode).score,
    },
    fallbackAssetRef: needsFallbackAsset ? fallbackAssetRefForSourceNodeId(sourceNodeId) : null,
    fallbackBgAssetRef:
      decision.strategy === "hybrid" ? fallbackBgAssetRefForSourceNodeId(sourceNodeId) : null,
    fallbackSvgAssetRef: wantsSvg ? fallbackSvgAssetRefForSourceNodeId(sourceNodeId) : null,
    fallbackFormat: needsFallbackAsset ? (wantsSvg ? "svg" : "png") : null,
    preserveEditableChildIds: decision.preserveEditableChildIds,
    reason: decision.reason,
    classifier: decision.classifier
      ? {
          strategy: decision.classifier.strategy,
          confidence: decision.classifier.confidence,
        }
      : null,
    llmPlanner:
      decision.llmPlanner && typeof decision.llmPlanner === "object" ? decision.llmPlanner : null,
    children: [],
  };

  if (depth >= MAX_PLAN_DEPTH || !Array.isArray(irNode.children)) {
    return section;
  }

  let childCount = 0;
  for (const childIr of irNode.children) {
    if (childCount >= MAX_PLAN_CHILDREN_PER_LEVEL) {
      break;
    }
    const childFigma = findNodeById(selection, String(childIr?.id || ""));
    if (!shouldPlanIrChild(childIr, childFigma)) {
      continue;
    }
    const childSection = buildPlanSectionTree(childIr, selection, ctx, depth + 1, {
      sectionIndex: 0,
      totalSections: 1,
      parentSectionType: section.pageSectionType,
    });
    if (childSection) {
      section.children.push(childSection);
      childCount += 1;
    }
  }

  return section;
}

/**
 * @param {object} [sectionVisualQa]
 * @returns {Record<string, object>}
 */
function sectionVisualQaByNodeId(sectionVisualQa) {
  const map = {};
  if (!sectionVisualQa || !Array.isArray(sectionVisualQa.sectionScores)) {
    return map;
  }
  for (const row of sectionVisualQa.sectionScores) {
    const id = String(row.sourceNodeId || "");
    if (!id) continue;
    map[id] = {
      visualScore: row.visualScore,
      passedThreshold: row.passedThreshold,
      needsReview: row.needsReview,
    };
  }
  return map;
}

function buildConversionPlan(input) {
  const mode = PLANNER_MODES.includes(String(input?.plannerMode || "")) ? String(input.plannerMode) : "hybrid";
  const ir = input?.ir && typeof input.ir === "object" ? input.ir : { roots: [] };
  const selection = Array.isArray(input?.selection) ? input.selection : [];
  const responsiveDiagnostics = input?.responsiveDiagnostics || {};
  const pageId = String(input?.pageId || "figma_export");
  const warnings = [];
  const elementorProEnabled = resolveElementorProEnabled(input, {
    elementorProEnabled: input?.elementorProEnabled,
  });
  const classifierModel =
    input?.classifierModel === null ? null : input?.classifierModel || loadStrategyClassifierModel();
  const useClassifier = shouldUseStrategyClassifier(
    { ...input, useClassifier: input?.useClassifier ?? resolveUseClassifier(input) },
    classifierModel,
  );

  if (useClassifier && classifierModel) {
    warnings.push(
      `Strategy classifier active (${classifierModel.exampleCount} examples, k=${classifierModel.k}).`,
    );
  }

  const roots = Array.isArray(ir.roots) ? ir.roots : [];
  const sections = [];
  const ctx = {
    mode,
    responsiveDiagnostics,
    useClassifier,
    classifierModel,
    visualScore: input?.visualScore,
    elementorProEnabled,
    sectionVisualQaById: sectionVisualQaByNodeId(input?.sectionVisualQa),
  };

  const totalSections = roots.length;
  for (let sectionIndex = 0; sectionIndex < roots.length; sectionIndex += 1) {
    const irNode = roots[sectionIndex];
    const section = buildPlanSectionTree(irNode, selection, ctx, 0, {
      sectionIndex,
      totalSections,
    });
    if (section) {
      sections.push(section);
    } else {
      const sid = String(irNode?.id || "");
      warnings.push(`Planner could not find Figma node for IR root ${sid}.`);
    }
  }

  // Only the deepest hybrid containers should carry a fallback background
  // PNG. If a hybrid container has another hybrid (or png_fallback) descendant,
  // that descendant already paints its own decorative background — applying
  // the same image at every nesting level is what produces the "huge baked
  // scene" you saw in the Elementor editor.
  for (const section of sections) {
    pruneRedundantFallbackBg(section);
  }

  if (sections.length === 0) {
    warnings.push("No IR roots available for conversion planning.");
  }

  const draftPlan = {
    version: PLAN_VERSION,
    mode,
    pageId,
    summary: summarizePlanSections(sections),
    sections,
    warnings,
    elementorProEnabled,
  };

  enrichConversionPlan(draftPlan, selection, {
    responsiveDiagnostics,
    elementorProEnabled,
  });

  const plan = normalizeConversionPlan(draftPlan);

  const validation = validateConversionPlan(plan);
  if (validation.errors.length > 0) {
    warnings.push(...validation.errors.map((e) => `Plan validation: ${e}`));
    plan.warnings = [...(plan.warnings || []), ...warnings];
  }

  return plan;
}

/**
 * @param {object} plan
 * @param {Record<string, { base64?: string }> | undefined} assets
 * @returns {string[]}
 */
function buildPlannerWarnings(plan, assets) {
  if (!plan || typeof plan !== "object") {
    return [];
  }
  const warnings = Array.isArray(plan.warnings) ? [...plan.warnings] : [];
  const summary = plan.summary || {};
  const assetMap = assets && typeof assets === "object" && !Array.isArray(assets) ? assets : {};

  if (Number(summary.manualReviewCount || 0) > 0) {
    warnings.push(
      `Conversion plan: ${summary.manualReviewCount} section(s) need manual_review before publish.`,
    );
  }
  if (Number(summary.pngFallbackCount || 0) + Number(summary.svgFallbackCount || 0) > 0) {
    warnings.push(
      `Conversion plan: ${Number(summary.pngFallbackCount || 0)} PNG and ${Number(summary.svgFallbackCount || 0)} SVG fallback section(s) mapped as raster.`,
    );
  }
  if (Number(summary.hybridCount || 0) > 0) {
    warnings.push(`Conversion plan: ${summary.hybridCount} hybrid section(s) (editable copy + fallback background).`);
  }

  const sections = Array.isArray(plan.sections) ? flattenPlanSections(plan.sections) : [];
  for (const section of sections) {
    if (!FALLBACK_ASSET_STRATEGIES.has(String(section.strategy || ""))) {
      continue;
    }
    const pngRef = section.fallbackAssetRef;
    const bgRef = section.fallbackBgAssetRef;
    const svgRef = section.fallbackSvgAssetRef;
    const needsPng = Boolean(pngRef && !assetMap[pngRef]?.base64);
    const needsSvg =
      String(section.strategy || "") === "svg_fallback" &&
      svgRef &&
      (!assetMap[svgRef]?.base64 || String(assetMap[svgRef]?.format || "").toLowerCase() !== "svg");
    // Only warn when the planner explicitly asked for a bg PNG (bgRef set) but
    // the plugin didn't send it. Pruned levels (bgRef === null because a
    // descendant already paints) must not produce a false positive warning.
    const missingHybridBg =
      String(section.strategy || "") === "hybrid" &&
      Boolean(bgRef) &&
      Array.isArray(section.preserveEditableChildIds) &&
      section.preserveEditableChildIds.length > 0 &&
      !assetMap[bgRef]?.base64;
    if (needsPng) {
      warnings.push(
        `Missing fallback raster for "${section.name || section.sourceNodeId}" (${section.strategy}); re-export with Full profile.`,
      );
    }
    if (needsSvg) {
      warnings.push(
        `Missing SVG fallback for "${section.name || section.sourceNodeId}"; re-export with Full profile (vector export).`,
      );
    }
    if (missingHybridBg) {
      warnings.push(
        `Hybrid "${section.name || section.sourceNodeId}" is missing the text-hidden background PNG (fallback_bg_*); re-export from the latest plugin to avoid duplicated text on the published page.`,
      );
    }
  }

  return warnings;
}

module.exports = {
  buildConversionPlan,
  buildPlannerWarnings,
  decideStrategy,
  decideStrategyRules,
  findNodeById,
  resolveSectionType,
};
