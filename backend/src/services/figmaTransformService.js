const { buildElementorPage } = require("../mappers/elementorMapper");
const { splitGlobalTemplates } = require("../mappers/globalTemplatesSplitter");
const {
  normalizeWordpressIdentity,
  buildTemplateKey,
  buildTemplateTitle,
  buildTemplatePostSlug,
  buildNavMenuSlug,
} = require("../utils/globalTemplatesIdentity");
const { validatePayloadSchema } = require("../validation/payloadSchema");
const { validateElementorDocumentSanity } = require("../validation/documentSanity");
const { reconstructSelection } = require("../pipeline/reconstructSelection");
const { evaluateRichRuns } = require("../utils/richTextLimits");
const {
  collectMappingDiagnostics,
  buildMappingDiagnosticWarnings,
  compactMappingDiagnostics,
} = require("../utils/mappingDiagnostics");
const {
  collectCapabilityDataIntegrityDiagnostics,
  buildCapabilityDataIntegrityWarnings,
} = require("../validation/capabilityDataIntegrity");
const { figmaPayloadToIr, compactIrForDiagnostics } = require("../ir/figmaPayloadToIr");
const {
  collectConfidenceDiagnostics,
  compactConfidenceDiagnostics,
  buildConfidenceWarnings,
  attachFigmaImportMeta,
} = require("../ir/confidenceDiagnostics");
const { collectRasterSliceFallbackFromIr } = require("../ir/rasterSliceFallback");
const {
  collectDesignTokensFromNodes,
  mergeDesignTokens,
  compactDesignTokensForMeta,
} = require("../utils/designTokens");
const {
  buildElementorPageSettingsFromDesignTokens,
  buildDesignTokenCssWarnings,
} = require("../utils/elementorKitTokens");
const {
  buildKitGlobalsPatchFromDesignTokens,
  summarizeKitGlobalsPatch,
  buildKitGlobalsWarnings,
} = require("../utils/elementorKitGlobals");
const { evaluateConversionRubric } = require("../utils/conversionRubric");
const {
  partitionSelectionForResponsiveMapping,
  buildResponsiveFrameWarnings,
  compactResponsiveDiagnostics,
} = require("../utils/responsiveFrames");
const {
  buildResponsiveOverridesFromSiblingFrames,
  collectAlternateRootsByBreakpoint,
  summarizeResponsiveOverrides,
  countAlternateOnlyNodes,
} = require("../utils/responsiveFrameMerge");
const { buildConversionPlan, buildPlannerWarnings } = require("../planner/decisionPlanner");
const { compactConversionPlanForMeta } = require("../planner/conversionPlanSchema");
const { summarizeDesignMessiness } = require("../utils/designMessiness");
const {
  resolveAssetStrategy,
  resolveTokenStrategy,
  shouldApplyKitGlobals,
  shouldApplyPageTokenCss,
} = require("../planner/exportStrategies");
const { buildManualReviewContract } = require("../reports/manualReviewContract");

function convertSelectionToElementor(payload) {
  const payloadValidation = validatePayloadSchema(payload);
  const resolvedSelection = hydrateSelectionAssetRefs(payload.selection, payload.assets);
  const { primary: mappingSelection, responsive: responsiveDiagnostics } =
    partitionSelectionForResponsiveMapping(resolvedSelection);
  const assetDiagnostics = analyzeAssets(payload.selection, payload.assets);
  const reconstructed = reconstructSelection(mappingSelection);
  let responsiveOverridesByNodeId = null;
  let alternateOnlyByParentId = null;
  if (responsiveDiagnostics.mode === "multi_frame_v1") {
    const alternates = collectAlternateRootsByBreakpoint(resolvedSelection);
    const altTablet = alternates.tablet.length > 0 ? reconstructSelection(alternates.tablet).selection : [];
    const altMobile = alternates.mobile.length > 0 ? reconstructSelection(alternates.mobile).selection : [];
    const mergeResult = buildResponsiveOverridesFromSiblingFrames(reconstructed.selection, {
      tablet: altTablet,
      mobile: altMobile,
    });
    responsiveOverridesByNodeId = mergeResult.overrides;
    alternateOnlyByParentId = mergeResult.alternateOnlyByParentId;
    const mergeSummary = summarizeResponsiveOverrides(responsiveOverridesByNodeId);
    responsiveDiagnostics.mergedResponsiveContainerCount = mergeSummary.containers;
    responsiveDiagnostics.mergedGapOverrideCount = mergeSummary.gap;
    responsiveDiagnostics.mergedFlexDirectionOverrideCount = mergeSummary.flexDirection;
    responsiveDiagnostics.mergedWidthOverrideCount = mergeSummary.width;
    responsiveDiagnostics.mergedHideOverrideCount = mergeSummary.hide;
    responsiveDiagnostics.alternateOnlyInjectedCount = countAlternateOnlyNodes(alternateOnlyByParentId);
  }
  const richTextDiagnostics = collectRichTextTruncationDiagnostics(reconstructed.selection);
  const capabilityDiagnostics = analyzeCapabilities(payload);
  const capabilityDataIntegrity = collectCapabilityDataIntegrityDiagnostics(
    reconstructed.selection,
    payload.capabilities,
  );
  const paintFidelityDiagnostics = collectPaintFidelityDiagnostics(reconstructed.selection);
  const mappingDiagnostics = collectMappingDiagnostics(reconstructed.selection);
  const ir = figmaPayloadToIr(reconstructed.selection);
  const confidence = collectConfidenceDiagnostics(ir);
  const rasterSlice = collectRasterSliceFallbackFromIr(ir);
  const rasterSliceFallbackNodeIds = new Set(rasterSlice.rasterSliceCandidateNodeIds);
  const designTokens = mergeDesignTokens(
    payload.designTokens,
    collectDesignTokensFromNodes(reconstructed.selection),
  );
  const assetStrategy = resolveAssetStrategy(payload);
  const tokenStrategy = resolveTokenStrategy(payload);
  const kitGlobalsPatch =
    tokenStrategy === "skip" ? {} : buildKitGlobalsPatchFromDesignTokens(designTokens);
  const kitGlobalsSummary =
    tokenStrategy === "skip" ? null : summarizeKitGlobalsPatch(kitGlobalsPatch);

  const { resolveElementorProEnabled, resolveUseClassifier } = require("../planner/planEnrichment");

  const conversionPlan = buildConversionPlan({
    plannerMode: payload.plannerMode || payload.planner?.mode,
    useClassifier: payload.useClassifier ?? resolveUseClassifier(payload),
    elementorProEnabled: resolveElementorProEnabled(payload),
    pageId: payload.wordpress?.pageTitle || "figma_export",
    selection: reconstructed.selection,
    ir,
    confidence,
    mappingDiagnostics,
    responsiveDiagnostics,
    assetDiagnostics,
    designTokens,
    sectionVisualQa: payload.sectionVisualQa,
  });

  const elementorDocument = buildElementorPage(reconstructed.selection, payload.wordpress?.pageTitle || "Figma Export", {
    responsiveOverridesByNodeId,
    alternateOnlyByParentId,
    rasterSliceFallbackNodeIds,
    conversionPlan,
    fallbackAssets: payload.assets,
  });

  // Phase F1: lift header/footer sections out of the body and emit them as
  // global Elementor Theme Builder templates. Body uses Canvas (no chrome).
  const globalTemplatesSplit = applyGlobalTemplatesSplit(
    elementorDocument,
    conversionPlan,
    payload,
  );

  attachFigmaImportMeta(
    elementorDocument,
    ir,
    confidence,
    responsiveDiagnostics,
    designTokens,
    {
      summary: kitGlobalsSummary,
      patch: kitGlobalsPatch,
    },
    conversionPlan,
    { plannerMode: payload.plannerMode || payload.planner?.mode },
  );
  const tokenPageSettings = shouldApplyPageTokenCss(payload)
    ? buildElementorPageSettingsFromDesignTokens(designTokens)
    : null;
  if (tokenPageSettings) {
    elementorDocument.page_settings = tokenPageSettings;
  }
  const documentSanity = validateElementorDocumentSanity(elementorDocument);
  if (documentSanity.errors.length > 0) {
    throw new Error(`Generated invalid Elementor document: ${documentSanity.errors.join(" | ")}`);
  }

  // Phase B: read-only sparse retrieval telemetry on the conversion plan.
  let retrievalTelemetry = null;
  try {
    // eslint-disable-next-line global-require
    const intelligence = require("../intelligence");
    retrievalTelemetry = intelligence.attachRetrievalToPlan(conversionPlan, elementorDocument);
  } catch {
    retrievalTelemetry = { attached: false, reason: "intelligence-unavailable" };
  }

  const diagnostics = {
    payloadValidation,
    reconstruction: reconstructed.diagnostics,
    richText: richTextDiagnostics,
    capabilities: capabilityDiagnostics,
    dataIntegrity: capabilityDataIntegrity,
    ir,
    confidence,
    responsive: responsiveDiagnostics,
    designTokens,
    kitGlobals: kitGlobalsSummary
      ? { ...kitGlobalsSummary, patch: kitGlobalsPatch }
      : kitGlobalsPatch
        ? { patch: kitGlobalsPatch }
        : undefined,
    paintFidelity: paintFidelityDiagnostics,
    mapping: mappingDiagnostics,
    assets: assetDiagnostics,
    conversionPlan,
    retrieval: retrievalTelemetry,
    globalTemplates: globalTemplatesSplit,
    documentSanity: {
      warnings: documentSanity.warnings,
      stats: documentSanity.stats,
    },
    warnings: [
      ...payloadValidation.warnings,
      ...documentSanity.warnings,
      ...buildRichTextWarnings(richTextDiagnostics),
      ...buildCapabilityWarnings(capabilityDiagnostics),
      ...buildCapabilityDataIntegrityWarnings(capabilityDataIntegrity),
      ...buildPaintFidelityWarnings(paintFidelityDiagnostics),
      ...buildMappingDiagnosticWarnings(mappingDiagnostics),
      ...buildConfidenceWarnings(confidence),
      ...buildResponsiveFrameWarnings(responsiveDiagnostics),
      ...buildAssetWarnings(assetDiagnostics),
      ...buildDesignTokenCssWarnings(tokenPageSettings),
      ...buildKitGlobalsWarnings(kitGlobalsPatch),
      ...buildPlannerWarnings(conversionPlan, payload.assets),
      ...buildGlobalTemplatesWarnings(globalTemplatesSplit),
    ],
  };

  diagnostics.rubric = evaluateConversionRubric({
    source: { itemCount: payload.selection.length },
    elementorDocument,
    diagnostics: {
      documentSanity,
      confidence,
      responsive: responsiveDiagnostics,
      ir,
    },
  });

  const diagnosticsWithMode = applyDiagnosticsMode(diagnostics, payload.diagnosticsMode);
  diagnosticsWithMode.meta = {
    ...(diagnosticsWithMode.meta || {}),
    recommendation: recommendRuntimeModes({
      assetDiagnostics,
      documentSanity,
      capabilityDiagnostics,
    }),
    designMessiness: summarizeDesignMessiness(reconstructed.selection, ir),
    assetStrategy,
    tokenStrategy,
    applyKitGlobals: shouldApplyKitGlobals(payload),
    kitGlobalsPreview: tokenStrategy === "preview" ? kitGlobalsPatch : undefined,
  };

  diagnosticsWithMode.manualReviewContract = buildManualReviewContract(conversionPlan, {
    plannerMode: payload.plannerMode || payload.planner?.mode,
    exportReadiness: diagnosticsWithMode.meta?.exportReadiness,
  });

  return {
    source: {
      exportedAt: payload.exportedAt,
      itemCount: payload.selection.length,
      contractVersion: payload.contractVersion || "1.0",
      exportProfile: payload.exportProfile === "fast" ? "fast" : "full",
      hasFigmaScreenshot: Boolean(payload.figmaScreenshot?.base64),
      plannerMode: payload.plannerMode || payload.planner?.mode || undefined,
      capabilities: Array.isArray(payload.capabilities) ? payload.capabilities : [],
      assetStrategy,
      tokenStrategy,
    },
    elementorDocument,
    /** Desktop-only reconstructed tree (Elementor mapping input). */
    resolvedSelection: reconstructed.selection,
    /**
     * Full hydrated selection including tablet/mobile roots. WordPress media upload must walk
     * this so `replaceDocumentImages` can match widgets built from injected alternate frames.
     */
    mediaUploadSelection: resolvedSelection,
    diagnostics: diagnosticsWithMode,
  };
}

/**
 * Async convert: runs deterministic pipeline, then optional LLM plan enrichment
 * (INTELLIGENCE_LLM=true) and re-renders Elementor when the LLM overrides strategy.
 */
async function convertSelectionToElementorAsync(payload) {
  const result = convertSelectionToElementor(payload);
  if (process.env.INTELLIGENCE_LLM !== "true") {
    return result;
  }

  try {
    const { enrichConversionPlanWithLlm } = require("../intelligence/planner/planLlmEnrichment");
    const plan = result.diagnostics?.conversionPlan;
    if (!plan) {
      return result;
    }

    const stats = await enrichConversionPlanWithLlm(plan, result.resolvedSelection, result.diagnostics.ir, {
      mode: plan.mode,
      responsiveDiagnostics: result.diagnostics.responsive,
    });

    result.diagnostics.llmPlanner = {
      enabled: true,
      consulted: stats.consulted,
      applied: stats.applied,
      ...(plan.llmPlanner || {}),
    };

    if (stats.applied > 0) {
      const rasterSliceFallbackNodeIds = new Set(
        collectRasterSliceFallbackFromIr(result.diagnostics.ir).rasterSliceCandidateNodeIds,
      );
      const rebuilt = rebuildElementorDocument(payload, plan, { rasterSliceFallbackNodeIds });
      result.elementorDocument = rebuilt.elementorDocument;
      result.diagnostics.documentSanity = validateElementorDocumentSanity(result.elementorDocument);

      try {
        const intelligence = require("../intelligence");
        intelligence.attachRetrievalToPlan(plan, result.elementorDocument);
      } catch {
        /* retrieval is best-effort */
      }
    }

    if (Array.isArray(result.diagnostics.warnings)) {
      result.diagnostics.warnings.push(
        `LLM planner: consulted ${stats.consulted} section(s), applied ${stats.applied} override(s).`,
      );
    }
  } catch (error) {
    if (Array.isArray(result.diagnostics.warnings)) {
      result.diagnostics.warnings.push(`LLM planner skipped: ${error?.message || error}`);
    }
  }

  return result;
}

function applyDiagnosticsMode(diagnostics, diagnosticsMode) {
  const mode = diagnosticsMode === "compact" ? "compact" : "full";
  if (mode === "full") {
    return {
      ...diagnostics,
      meta: {
        mode: "full",
      },
    };
  }

  return {
    ...diagnostics,
    dataIntegrity: diagnostics.dataIntegrity || {},
    ir: compactIrForDiagnostics(diagnostics.ir),
    confidence: compactConfidenceDiagnostics(diagnostics.confidence),
    responsive: compactResponsiveDiagnostics(diagnostics.responsive),
    designTokens: compactDesignTokensForMeta(diagnostics.designTokens),
    kitGlobals: diagnostics.kitGlobals?.patch
      ? summarizeKitGlobalsPatch(diagnostics.kitGlobals.patch)
      : diagnostics.kitGlobals?.colorCount != null
        ? {
            colorCount: Number(diagnostics.kitGlobals.colorCount || 0),
            typographyCount: Number(diagnostics.kitGlobals.typographyCount || 0),
          }
        : undefined,
    rubric: diagnostics.rubric
      ? {
          pass: Boolean(diagnostics.rubric.pass),
          score: Number(diagnostics.rubric.score || 0),
          maxScore: Number(diagnostics.rubric.maxScore || 0),
        }
      : undefined,
    richText: {
      truncatedNodeCount: Number(diagnostics.richText?.truncatedNodeCount || 0),
      truncatedNodes: [],
    },
    paintFidelity: {
      ...diagnostics.paintFidelity,
      nodesWithEffects: [],
      nodesWithGradientPaints: [],
      nodesWithAdvancedBlendModes: [],
    },
    mapping: diagnostics.mapping ? compactMappingDiagnostics(diagnostics.mapping) : {},
    conversionPlan: diagnostics.conversionPlan ? compactConversionPlanForMeta(diagnostics.conversionPlan) : undefined,
    assets: {
      ...diagnostics.assets,
      unresolvedRefs: [],
    },
    meta: {
      mode: "compact",
    },
  };
}

function recommendRuntimeModes({ assetDiagnostics, documentSanity, capabilityDiagnostics }) {
  const nodeCount = Number(documentSanity?.stats?.nodeCount || 0);
  const estimatedPayloadBytes = Number(assetDiagnostics?.estimatedPayloadBytes || 0);
  const unresolvedRefCount = Number(assetDiagnostics?.unresolvedRefCount || 0);
  const reducedFidelityAreas = Array.isArray(capabilityDiagnostics?.reducedFidelityAreas)
    ? capabilityDiagnostics.reducedFidelityAreas
    : [];
  const hasReducedFidelity = reducedFidelityAreas.length > 0;

  const veryLarge = nodeCount >= 260 || estimatedPayloadBytes >= 5_000_000;
  const large = nodeCount >= 140 || estimatedPayloadBytes >= 2_000_000;
  const recommendation = {
    exportProfile: veryLarge || large ? "fast" : "full",
    diagnosticsMode: veryLarge ? "compact" : "full",
    estimatedCost: veryLarge ? "high" : large ? "medium" : "low",
    reasons: [],
  };

  if (veryLarge) {
    recommendation.reasons.push("large-design");
  } else if (large) {
    recommendation.reasons.push("medium-design");
  }
  if (estimatedPayloadBytes >= 2_000_000) {
    recommendation.reasons.push("heavy-assets");
  }
  if (unresolvedRefCount > 0) {
    recommendation.reasons.push("asset-followup-needed");
  }
  if (hasReducedFidelity) {
    recommendation.reasons.push("fidelity-gaps-detected");
  }

  return recommendation;
}

/**
 * Phase F1 — apply global header/footer template split in-place.
 *
 * - Lifts header/footer top-level elements out of the document `content`.
 * - Attaches `templates` and `navMenu` to the document for the WP importer.
 * - Sets `globalTemplates` flag on conversionPlan for downstream telemetry.
 *
 * Disabled when payload.disableGlobalTemplates === true or env flag set.
 *
 * @param {object} elementorDocument
 * @param {object} conversionPlan
 * @param {object} payload
 * @returns {{ enabled: boolean, headerFound: boolean, footerFound: boolean, navItemCount: number }}
 */
function buildGlobalTemplatesWarnings(split) {
  if (!split || split.enabled === false) {
    return [];
  }
  const out = [];
  if (split.headerFound && split.navItemCount === 0) {
    out.push("Global header detected but no nav links could be inferred; menu will be created empty.");
  }
  if (split.headerFound && !split.footerFound) {
    out.push("Global header detected (footer not found); only header will become a site-wide template.");
  } else if (!split.headerFound && split.footerFound) {
    out.push("Global footer detected (header not found); only footer will become a site-wide template.");
  }
  if (split.error) {
    out.push(`Global templates split failed: ${split.error}`);
  }
  return out;
}

/**
 * Phase F2 — global templates split is opt-in. Activated when ANY of these are true:
 *   - payload.enableGlobalTemplates === true
 *   - payload.wordpress?.enabled === true (any real publish flow)
 *   - payload.wordpress?.exportType === "header" | "footer" (template-only export)
 *   - process.env.FIGMA_GLOBAL_TEMPLATES === "1"
 *
 * Disabled when payload.disableGlobalTemplates === true (per-export kill switch).
 */
function shouldRunGlobalTemplatesSplit(payload) {
  if (payload?.disableGlobalTemplates === true) return false;
  if (process.env.FIGMA_DISABLE_GLOBAL_TEMPLATES === "1") return false;
  if (payload?.enableGlobalTemplates === true) return true;
  if (payload?.wordpress?.enabled === true) return true;
  const exportType = String(payload?.wordpress?.exportType || "");
  if (exportType === "header" || exportType === "footer") return true;
  if (process.env.FIGMA_GLOBAL_TEMPLATES === "1") return true;
  return false;
}

/**
 * Phase F2 splitter wiring.
 *
 * - Resolves project/design/page slugs + mode/scope from the payload.
 * - When exportType is "header" or "footer", treats the WHOLE selection as a
 *   single header/footer template; no page body is produced.
 * - Otherwise lifts header/footer top-level elements out of body content as
 *   before (Phase F1 behavior).
 */
function applyGlobalTemplatesSplit(elementorDocument, conversionPlan, payload) {
  if (!shouldRunGlobalTemplatesSplit(payload)) {
    return { enabled: false, headerFound: false, footerFound: false, navItemCount: 0 };
  }

  try {
    const identity = normalizeWordpressIdentity(payload?.wordpress);
    const exportType = identity.exportType;

    // exportType=header|footer: package the entire converted output as a single
    // theme builder template; the body content is intentionally empty so the
    // WP importer won't create a page.
    if (exportType === "header" || exportType === "footer") {
      const content = Array.isArray(elementorDocument.content) ? elementorDocument.content : [];
      const envelope = {
        content,
        sourceNodeId: String(content[0]?.id || identity.designSlug || "figma-export"),
        name: identity.designSlug ? `Figma ${exportType} (${identity.designSlug})` : `Figma ${exportType}`,
        kind: exportType,
        key: buildTemplateKey({
          projectSlug: identity.projectSlug,
          designSlug: identity.designSlug,
          kind: exportType,
        }),
        title: buildTemplateTitle({
          projectSlug: identity.projectSlug,
          designSlug: identity.designSlug,
          kind: exportType,
        }),
        postSlug: buildTemplatePostSlug({
          projectSlug: identity.projectSlug,
          designSlug: identity.designSlug,
          kind: exportType,
        }),
      };
      elementorDocument.content = [];
      elementorDocument.templates = {
        header: exportType === "header" ? envelope : null,
        footer: exportType === "footer" ? envelope : null,
      };
      elementorDocument.figmaIdentity = identity;
      // Page template is irrelevant — no page is created on the WP side.
      delete elementorDocument.pageTemplate;

      // Nav menu only for header exports (parsed from the same subtree).
      const navItems = collectNavLabelsFromContent(content).slice(0, 8);
      if (exportType === "header" && navItems.length > 0) {
        elementorDocument.navMenu = {
          slug: buildNavMenuSlug({ projectSlug: identity.projectSlug, designSlug: identity.designSlug }),
          name: `Figma · ${identity.projectSlug} / ${identity.designSlug}`,
          items: navItems,
          key: `${identity.projectSlug}__${identity.designSlug}__nav`,
        };
      }

      if (conversionPlan && typeof conversionPlan === "object") {
        conversionPlan.globalTemplates = {
          enabled: true,
          mode: "template_only_export",
          exportType,
          headerFound: exportType === "header",
          footerFound: exportType === "footer",
          navItemCount: elementorDocument.navMenu?.items?.length || 0,
          projectSlug: identity.projectSlug,
          designSlug: identity.designSlug,
          pageSlug: identity.pageSlug,
          headerFooterMode: identity.headerFooterMode,
          applyTemplatesGlobally: identity.applyTemplatesGlobally,
          globalScope: identity.globalScope,
          importRunId: identity.importRunId,
          templateKey: envelope.key,
        };
      }

      return {
        enabled: true,
        exportType,
        headerFound: exportType === "header",
        footerFound: exportType === "footer",
        navItemCount: elementorDocument.navMenu?.items?.length || 0,
        identity,
      };
    }

    // exportType=page (default) — standard split flow.
    const split = splitGlobalTemplates(elementorDocument, conversionPlan, { identity });
    const headerFound = Boolean(split.templates.header);
    const footerFound = Boolean(split.templates.footer);

    if (identity.headerFooterMode === "skip_header_footer") {
      // Body imports normally; no templates emitted.
      elementorDocument.figmaIdentity = identity;
      if (conversionPlan && typeof conversionPlan === "object") {
        conversionPlan.globalTemplates = {
          enabled: true,
          mode: "skipped",
          headerFound: false,
          footerFound: false,
          navItemCount: 0,
          projectSlug: identity.projectSlug,
          designSlug: identity.designSlug,
          pageSlug: identity.pageSlug,
          headerFooterMode: identity.headerFooterMode,
          applyTemplatesGlobally: false,
          globalScope: identity.globalScope,
          importRunId: identity.importRunId,
        };
      }
      return {
        enabled: true,
        exportType: "page",
        skipped: true,
        headerFound: false,
        footerFound: false,
        navItemCount: 0,
        identity,
      };
    }

    if (headerFound || footerFound) {
      elementorDocument.content = split.bodyContent;
      elementorDocument.templates = {
        header: split.templates.header,
        footer: split.templates.footer,
      };
      if (split.navMenu) {
        elementorDocument.navMenu = split.navMenu;
      }
      elementorDocument.figmaIdentity = identity;
      // Page body is chrome-free → Canvas template; the per-page display
      // condition will tie the new templates only to this page (default).
      elementorDocument.pageTemplate = "elementor_canvas";

      if (conversionPlan && typeof conversionPlan === "object") {
        conversionPlan.globalTemplates = {
          enabled: true,
          mode: "page_with_templates",
          headerFound,
          footerFound,
          navItemCount: split.navMenu?.items?.length || 0,
          headerSourceNodeId: split.templates.header?.sourceNodeId || null,
          footerSourceNodeId: split.templates.footer?.sourceNodeId || null,
          headerTemplateKey: split.templates.header?.key || null,
          footerTemplateKey: split.templates.footer?.key || null,
          projectSlug: identity.projectSlug,
          designSlug: identity.designSlug,
          pageSlug: identity.pageSlug,
          headerFooterMode: identity.headerFooterMode,
          applyTemplatesGlobally: identity.applyTemplatesGlobally,
          globalScope: identity.globalScope,
          importRunId: identity.importRunId,
        };
      }
    } else {
      // No header/footer detected; still record identity for downstream meta.
      elementorDocument.figmaIdentity = identity;
    }

    return {
      enabled: true,
      exportType: "page",
      headerFound,
      footerFound,
      navItemCount: split.navMenu?.items?.length || 0,
      identity,
    };
  } catch (e) {
    if (process.env.NODE_ENV === "test") {
      throw e;
    }
    return {
      enabled: false,
      headerFound: false,
      footerFound: false,
      navItemCount: 0,
      error: String(e?.message || e),
    };
  }
}

/**
 * Extract short text labels from already-built Elementor content (used for
 * exportType=header where there is no plan section to walk).
 *
 * @param {object[]} content
 * @returns {Array<{label: string}>}
 */
function collectNavLabelsFromContent(content) {
  const labels = [];
  const seen = new Set();
  function walk(el) {
    if (!el || typeof el !== "object") return;
    if (el.widgetType === "heading" || el.widgetType === "text-editor") {
      const text = String(el.settings?.title || el.settings?.editor || "")
        .replace(/<[^>]*>/g, "")
        .trim();
      if (text && text.length <= 24 && !/^(login|sign in|sign up|get started|book a demo)$/i.test(text)) {
        const key = text.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          labels.push({ label: text });
        }
      }
    }
    if (Array.isArray(el.elements)) {
      for (const c of el.elements) walk(c);
    }
  }
  for (const el of content || []) walk(el);
  return labels;
}

function hydrateSelectionAssetRefs(selection, assets) {
  if (!Array.isArray(selection)) {
    return [];
  }

  const assetMap = assets && typeof assets === "object" && !Array.isArray(assets) ? assets : {};
  return selection.map((node) => hydrateNodeAssetRef(node, assetMap));
}

const { fallbackAssetRefForSourceNodeId, fallbackSvgAssetRefForSourceNodeId } = require("../planner/fallbackAssetRef");

function hydrateNodeAssetRef(node, assetMap) {
  if (!node || typeof node !== "object" || Array.isArray(node)) {
    return node;
  }

  const children = Array.isArray(node.children)
    ? node.children.map((child) => hydrateNodeAssetRef(child, assetMap))
    : [];
  const fallbackRef = fallbackAssetRefForSourceNodeId(node.id);
  const fallbackAsset = assetMap[fallbackRef];
  let fallbackRaster = node.fallbackRaster;
  if (fallbackAsset?.base64) {
    fallbackRaster = {
      assetRef: fallbackRef,
      format: "png",
      base64: fallbackAsset.base64,
    };
  }

  const svgRef = fallbackSvgAssetRefForSourceNodeId(node.id);
  const svgAsset = assetMap[svgRef];
  let fallbackSvg = node.fallbackSvg;
  if (svgAsset?.base64 && String(svgAsset.format || "").toLowerCase() === "svg") {
    fallbackSvg = {
      assetRef: svgRef,
      format: "svg",
      base64: svgAsset.base64,
    };
  }

  let image = node.image;
  if (node.image?.assetRef && !node.image?.base64) {
    const asset = assetMap[node.image.assetRef];
    if (asset?.base64) {
      image = {
        ...node.image,
        base64: asset.base64,
      };
    }
  }

  let video = node.video;
  if (node.video?.poster?.assetRef && !node.video?.poster?.base64) {
    const posterAsset = assetMap[node.video.poster.assetRef];
    if (posterAsset?.base64) {
      video = {
        ...node.video,
        poster: {
          ...node.video.poster,
          base64: posterAsset.base64,
        },
      };
    }
  }

  return {
    ...node,
    image,
    video,
    fallbackRaster,
    fallbackSvg,
    children,
  };
}

function collectRichTextTruncationDiagnostics(nodes) {
  const truncatedNodes = [];

  visitNodes(nodes, (node) => {
    const runs = node?.raw?.text?.runs;
    const details = evaluateRichRuns(runs);
    if (details.wouldTruncate) {
      truncatedNodes.push({
        id: node.id,
        name: node.name,
        runCount: details.runCount,
        totalLength: details.totalLength,
        droppedRuns: details.droppedRuns,
        droppedChars: details.droppedChars,
      });
    }
  });

  return {
    truncatedNodeCount: truncatedNodes.length,
    truncatedNodes,
  };
}

function visitNodes(nodes, visitor) {
  if (!Array.isArray(nodes)) {
    return;
  }

  nodes.forEach((node) => {
    if (!node || typeof node !== "object") {
      return;
    }
    visitor(node);
    visitNodes(node.children, visitor);
  });
}

function buildRichTextWarnings(richTextDiagnostics) {
  if (!richTextDiagnostics || richTextDiagnostics.truncatedNodeCount <= 0) {
    return [];
  }

  return [
    `Rich text was truncated for ${richTextDiagnostics.truncatedNodeCount} node(s) to keep conversion stable.`,
  ];
}

function analyzeCapabilities(payload) {
  const provided = Array.isArray(payload.capabilities) ? payload.capabilities : [];
  const baseline = [
    "raw-geometry",
    "raw-layout",
    "raw-appearance",
    "raw-component-metadata",
    "asset-registry-v1",
  ];
  const preferred = [
    "raw-geometry",
    "raw-layout",
    "raw-appearance",
    "raw-paint-effects-v1",
    "raw-text-runs",
    "raw-component-metadata",
    "asset-registry-v1",
  ];
  const missingPreferred = preferred.filter((capability) => !provided.includes(capability));
  const contractVersion = payload.contractVersion || "1.0";
  const supportsContractVersions = ["1.0", "2.0"];
  const hasBaseline = baseline.every((capability) => provided.includes(capability));
  const hasFullPreferred = missingPreferred.length === 0;
  const hasPaintEffects = provided.includes("raw-paint-effects-v1");
  const hasTextRuns = provided.includes("raw-text-runs");
  const exportProfile = hasFullPreferred ? "full" : hasBaseline && !hasPaintEffects && !hasTextRuns ? "fast" : "custom";
  const reducedFidelityAreas = [];
  if (!hasPaintEffects) {
    reducedFidelityAreas.push("paint-effects");
  }
  if (!hasTextRuns) {
    reducedFidelityAreas.push("rich-text-runs");
  }

  const upgradeHints = [];
  if (contractVersion === "1.0") {
    upgradeHints.push("Use contractVersion 2.0 to enable capability-based high-fidelity conversion.");
  }
  if (missingPreferred.includes("asset-registry-v1")) {
    upgradeHints.push("Enable asset-registry-v1 to reduce payload duplication and improve media handling.");
  }
  if (missingPreferred.includes("raw-paint-effects-v1")) {
    upgradeHints.push("Enable raw-paint-effects-v1 to improve gradient/effect fidelity diagnostics.");
  }
  if (missingPreferred.includes("raw-text-runs")) {
    upgradeHints.push("Enable raw-text-runs to preserve advanced text styling and list structure.");
  }
  if (exportProfile === "fast") {
    upgradeHints.push("Disable Fast mode in plugin UI to restore full-fidelity export.");
  }

  return {
    provided,
    exportProfile,
    reducedFidelityAreas,
    recommendedCapabilities: preferred,
    missingPreferred,
    contractVersion,
    supportsContractVersions,
    upgradeHints,
  };
}

function buildCapabilityWarnings(capabilityDiagnostics) {
  if (!capabilityDiagnostics) {
    return [];
  }

  const warnings = [];
  if (capabilityDiagnostics.contractVersion === "1.0") {
    warnings.push("Legacy payload contract detected (1.0). Upgrade plugin to enable richer reconstruction.");
  }
  if (capabilityDiagnostics.missingPreferred.length > 0) {
    warnings.push(`Payload missing preferred capabilities: ${capabilityDiagnostics.missingPreferred.join(", ")}`);
  }
  if (capabilityDiagnostics.exportProfile === "fast" && capabilityDiagnostics.reducedFidelityAreas.length > 0) {
    warnings.push(
      `Fast export profile active; reduced fidelity areas: ${capabilityDiagnostics.reducedFidelityAreas.join(", ")}`,
    );
  }
  return warnings;
}

function collectPaintFidelityDiagnostics(nodes) {
  const nodesWithEffects = [];
  const nodesWithGradientPaints = [];
  const nodesWithAdvancedBlendModes = [];

  visitNodes(nodes, (node) => {
    const effects = Array.isArray(node?.raw?.paint?.effects) ? node.raw.paint.effects : [];
    const fills = Array.isArray(node?.raw?.paint?.fills) ? node.raw.paint.fills : [];
    const strokes = Array.isArray(node?.raw?.paint?.strokes) ? node.raw.paint.strokes : [];
    const allPaints = [...fills, ...strokes];

    if (effects.length > 0) {
      nodesWithEffects.push({ id: node.id, name: node.name, effectCount: effects.length });
    }

    const hasGradient = allPaints.some((paint) => String(paint?.type || "").startsWith("GRADIENT"));
    if (hasGradient) {
      nodesWithGradientPaints.push({ id: node.id, name: node.name });
    }

    const hasAdvancedBlend = allPaints.some((paint) => {
      const mode = String(paint?.blendMode || "").toUpperCase();
      return mode && mode !== "NORMAL" && mode !== "PASS_THROUGH";
    });
    if (hasAdvancedBlend) {
      nodesWithAdvancedBlendModes.push({ id: node.id, name: node.name });
    }
  });

  return {
    nodesWithEffects,
    nodesWithGradientPaints,
    nodesWithAdvancedBlendModes,
    totals: {
      effects: nodesWithEffects.length,
      gradients: nodesWithGradientPaints.length,
      advancedBlendModes: nodesWithAdvancedBlendModes.length,
    },
  };
}

function buildPaintFidelityWarnings(paintFidelityDiagnostics) {
  if (!paintFidelityDiagnostics) {
    return [];
  }

  const warnings = [];
  if (paintFidelityDiagnostics.totals.effects > 0) {
    warnings.push(`Detected effects on ${paintFidelityDiagnostics.totals.effects} node(s); visual parity may require manual tuning.`);
  }
  if (paintFidelityDiagnostics.totals.gradients > 0) {
    warnings.push(`Detected gradient paints on ${paintFidelityDiagnostics.totals.gradients} node(s); gradients may not map perfectly in current Elementor output.`);
  }
  if (paintFidelityDiagnostics.totals.advancedBlendModes > 0) {
    warnings.push(
      `Detected advanced blend modes on ${paintFidelityDiagnostics.totals.advancedBlendModes} node(s); blend rendering may differ in Elementor.`,
    );
  }

  return warnings;
}

function analyzeAssets(selection, assets) {
  const assetMap = assets && typeof assets === "object" && !Array.isArray(assets) ? assets : {};
  const assetEntries = Object.entries(assetMap);
  const uniqueAssetCount = assetEntries.length;
  const declaredBytes = assetEntries.reduce((sum, [, asset]) => sum + Number(asset?.byteLength || 0), 0);
  const estimatedBytesFromBase64 = assetEntries.reduce((sum, [, asset]) => sum + estimateBase64Bytes(asset?.base64), 0);
  const fallbackBytes = declaredBytes > 0 ? declaredBytes : estimatedBytesFromBase64;
  const imageRefs = collectImageAssetRefs(selection);
  const totalImageRefs = imageRefs.length;
  const unresolvedRefs = imageRefs.filter((ref) => !assetMap[ref]);
  const dedupeReuseCount = Math.max(0, totalImageRefs - uniqueAssetCount);
  const dedupeRatio = totalImageRefs > 0 ? Number((dedupeReuseCount / totalImageRefs).toFixed(3)) : 0;

  return {
    uniqueAssetCount,
    totalImageRefs,
    dedupeReuseCount,
    dedupeRatio,
    estimatedPayloadBytes: fallbackBytes,
    unresolvedRefCount: unresolvedRefs.length,
    unresolvedRefs: unresolvedRefs.slice(0, 20),
  };
}

function collectImageAssetRefs(nodes) {
  const refs = [];
  visitNodes(nodes, (node) => {
    const ref = node?.image?.assetRef;
    if (typeof ref === "string" && ref) {
      refs.push(ref);
    }
  });
  return refs;
}

function estimateBase64Bytes(base64) {
  if (typeof base64 !== "string" || base64.length === 0) {
    return 0;
  }
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function buildAssetWarnings(assetDiagnostics) {
  if (!assetDiagnostics) {
    return [];
  }

  const warnings = [];
  if (assetDiagnostics.unresolvedRefCount > 0) {
    warnings.push(`Found ${assetDiagnostics.unresolvedRefCount} unresolved assetRef image(s); affected images may be missing.`);
  }
  if (assetDiagnostics.uniqueAssetCount > 200) {
    warnings.push(`Large asset registry detected (${assetDiagnostics.uniqueAssetCount} assets); conversion/upload may be slower.`);
  }
  return warnings;
}

/**
 * Re-build Elementor JSON from an existing conversion plan (Phase 5 auto-fix loop).
 * Skips planner/classifier — only re-runs reconstruction + mapper.
 *
 * @param {object} payload Full Figma export payload
 * @param {object} conversionPlan Patched plan from auto-fix
 * @param {{ rasterSliceFallbackNodeIds?: Set<string> }} [options]
 */
function rebuildElementorDocument(payload, conversionPlan, options = {}) {
  const resolvedSelection = hydrateSelectionAssetRefs(payload.selection, payload.assets);
  const { primary: mappingSelection, responsive: responsiveDiagnostics } =
    partitionSelectionForResponsiveMapping(resolvedSelection);
  const reconstructed = reconstructSelection(mappingSelection);

  let responsiveOverridesByNodeId = null;
  let alternateOnlyByParentId = null;
  if (responsiveDiagnostics.mode === "multi_frame_v1") {
    const alternates = collectAlternateRootsByBreakpoint(resolvedSelection);
    const altTablet = alternates.tablet.length > 0 ? reconstructSelection(alternates.tablet).selection : [];
    const altMobile = alternates.mobile.length > 0 ? reconstructSelection(alternates.mobile).selection : [];
    const mergeResult = buildResponsiveOverridesFromSiblingFrames(reconstructed.selection, {
      tablet: altTablet,
      mobile: altMobile,
    });
    responsiveOverridesByNodeId = mergeResult.overrides;
    alternateOnlyByParentId = mergeResult.alternateOnlyByParentId;
  }

  const ir = figmaPayloadToIr(reconstructed.selection);
  const confidence = collectConfidenceDiagnostics(ir);
  const rasterSliceFallbackNodeIds =
    options.rasterSliceFallbackNodeIds ||
    new Set(collectRasterSliceFallbackFromIr(ir).rasterSliceCandidateNodeIds);

  const designTokens = mergeDesignTokens(
    payload.designTokens,
    collectDesignTokensFromNodes(reconstructed.selection),
  );
  const kitGlobalsPatch = buildKitGlobalsPatchFromDesignTokens(designTokens);
  const kitGlobalsSummary = summarizeKitGlobalsPatch(kitGlobalsPatch);

  const elementorDocument = buildElementorPage(
    reconstructed.selection,
    payload.wordpress?.pageTitle || "Figma Export",
    {
      responsiveOverridesByNodeId,
      alternateOnlyByParentId,
      rasterSliceFallbackNodeIds,
      conversionPlan,
      fallbackAssets: payload.assets,
    },
  );

  applyGlobalTemplatesSplit(elementorDocument, conversionPlan, payload);

  attachFigmaImportMeta(
    elementorDocument,
    ir,
    confidence,
    responsiveDiagnostics,
    designTokens,
    {
      summary: kitGlobalsSummary,
      patch: kitGlobalsPatch,
    },
    conversionPlan,
    { plannerMode: payload.plannerMode || payload.planner?.mode },
  );
  const tokenPageSettings = shouldApplyPageTokenCss(payload)
    ? buildElementorPageSettingsFromDesignTokens(designTokens)
    : null;
  if (tokenPageSettings) {
    elementorDocument.page_settings = tokenPageSettings;
  }
  const documentSanity = validateElementorDocumentSanity(elementorDocument);
  if (documentSanity.errors.length > 0) {
    throw new Error(`Generated invalid Elementor document: ${documentSanity.errors.join(" | ")}`);
  }

  return {
    elementorDocument,
    selection: reconstructed.selection,
    mediaUploadSelection: resolvedSelection,
    ir,
    confidence,
    responsiveDiagnostics,
    documentSanity,
  };
}

module.exports = {
  convertSelectionToElementor,
  convertSelectionToElementorAsync,
  rebuildElementorDocument,
};
