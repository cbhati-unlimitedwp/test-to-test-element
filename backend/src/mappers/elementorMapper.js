const { parseLayout } = require("../utils/layout");
const {
  mapFigmaImageScaleModeToObjectFit,
  mapFigmaImageScaleModeToBackgroundSize,
  readImageScaleModeFromResolvedNode,
} = require("../utils/imageMediaFidelity");
const { resolveElementorShadowAndBorder } = require("../utils/effectsBorders");
const { resolveResponsiveFlexSettings } = require("../utils/responsiveLayout");
const { applyLayoutSizingToChildren, isAbsoluteLayoutChild, mergeElementSettings, shouldSkipSizingHeuristics } = require("../utils/layoutSizing");
const { resolveRootSectionLayoutSettings } = require("../utils/rootContainerLayout");
const {
  detectComponent,
  shouldFlattenContainer,
  isDecorativeNode,
  shouldPromoteImageToWidget,
  shouldConvertImageToContainerBackground,
  shouldRenderImageAsMediaColumn,
} = require("../utils/componentRules");
const { createElementId } = require("../utils/elementId");
const { inferPattern } = require("../utils/patternMatcher");
const {
  resolveRecipeForPattern,
  recipeUsesEqualColumnWidths,
  recipeCenteredTitleRow,
  recipeRowAlignment,
  recipeMediaSplitPercentage,
} = require("../ir/patternRecipes");
const { MAX_RICH_RUNS, MAX_RICH_TEXT_LENGTH } = require("../utils/richTextLimits");
const {
  applyAlternateOnlyVisibility,
  pickResponsiveOverridePatch,
  mergeAlternateOnlyInjectionPlan,
} = require("../utils/elementorResponsiveVisibility");
const { buildPlanIndexBySourceNodeId } = require("../planner/conversionPlanSchema");
const {
  applyLayoutPlanToSettings,
  applyResponsivePlanToSettings,
  applyColumnRatiosFromPlan,
} = require("../planner/planLayoutApply");
const {
  tryBuildProWidgetSection,
  shouldRenderProWidgetRoot,
  findProReplacementNodeId,
  applyProWidgetSiblingPlacement,
} = require("./proWidgetMapper");
const { PRO_WIDGET_CSS_PREFIX } = require("./proWidgetMapper");
const {
  computeVerticalBlockFlowMargins,
  shouldApplyBlockFlowMargins,
  mergeBlockFlowMarginIntoSettings,
} = require("../utils/blockFlowMargins");

/** @type {Map<string, object> | null} */
let responsiveOverridesByNodeId = null;
/** @type {Map<string, { tablet: object[], mobile: object[] }> | null} */
let alternateOnlyByParentId = null;
/** @type {Set<string> | null} */
let rasterSliceFallbackNodeIds = null;
/** @type {Map<string, object> | null} */
let conversionPlanBySourceId = null;
/** @type {object | null} */
let conversionPlanGlobalFlags = null;
/** @type {Map<string, { base64: string, format?: string }> | null} */
let fallbackAssetsByRef = null;

const RASTER_SLICE_CSS_CLASS = "figma-raster-slice-candidate";
const MANUAL_REVIEW_CSS_CLASS = "figma-manual-review";
const SVG_FALLBACK_CSS_CLASS = "figma-svg-fallback";
const PNG_FALLBACK_CSS_CLASS = "figma-png-fallback";

function mapToElementor(node, isInner = false) {
  const strategy = readPlannedStrategy(node);
  if (strategy === "png_fallback" || strategy === "svg_fallback") {
    const raster = createFallbackRasterWidget(node, isInner, strategy);
    if (raster) {
      return raster;
    }
  }

  const componentType = detectComponent(node);

  if (componentType === "button") {
    return createButtonWidget(node, isInner);
  }

  if (componentType === "icon-list") {
    return createIconListWidget(node, isInner);
  }

  if (componentType === "heading") {
    return createHeadingWidget(node, isInner);
  }

  if (componentType === "text") {
    return createTextEditorWidget(node, isInner);
  }

  if (componentType === "divider") {
    return createDividerWidget(node, isInner);
  }

  if (componentType === "spacer") {
    return createSpacerWidget(node, isInner);
  }

  if (componentType === "icon") {
    return createIconWidget(node, isInner);
  }

  if (componentType === "video") {
    return createVideoWidget(node, isInner);
  }

  if (componentType === "image" || componentType === "background-image") {
    if (shouldPromoteImageToWidget(node) || (componentType === "image" && node.image)) {
      return createImageWidget(node, isInner);
    }
  }

  return createContainer(node, isInner);
}

function buildElementorPage(tree, title, options = {}) {
  responsiveOverridesByNodeId =
    options.responsiveOverridesByNodeId instanceof Map ? options.responsiveOverridesByNodeId : null;
  alternateOnlyByParentId =
    options.alternateOnlyByParentId instanceof Map ? options.alternateOnlyByParentId : null;
  rasterSliceFallbackNodeIds =
    options.rasterSliceFallbackNodeIds instanceof Set ? options.rasterSliceFallbackNodeIds : null;
  conversionPlanBySourceId =
    options.conversionPlan && typeof options.conversionPlan === "object"
      ? buildPlanIndexBySourceNodeId(options.conversionPlan)
      : null;
  conversionPlanGlobalFlags =
    options.conversionPlan?.globalFlags && typeof options.conversionPlan.globalFlags === "object"
      ? options.conversionPlan.globalFlags
      : null;
  fallbackAssetsByRef = buildFallbackAssetsMap(options.fallbackAssets);
  try {
    return {
      title,
      type: "page",
      version: "0.4",
      page_settings: [],
      content: normalizeRootNodes(tree),
    };
  } finally {
    responsiveOverridesByNodeId = null;
    alternateOnlyByParentId = null;
    rasterSliceFallbackNodeIds = null;
    conversionPlanBySourceId = null;
    conversionPlanGlobalFlags = null;
    fallbackAssetsByRef = null;
  }
}

/**
 * @param {Record<string, unknown> | undefined} assets
 * @returns {Map<string, { base64: string }>}
 */
function buildFallbackAssetsMap(assets) {
  const map = new Map();
  if (!assets || typeof assets !== "object" || Array.isArray(assets)) {
    return map;
  }
  for (const [ref, asset] of Object.entries(assets)) {
    if (!ref.startsWith("fallback_") || !asset || typeof asset !== "object") {
      continue;
    }
    if (typeof asset.base64 === "string" && asset.base64) {
      const format = String(asset.format || "png").toLowerCase() === "svg" ? "svg" : "png";
      map.set(ref, { base64: asset.base64, format });
    }
  }
  return map;
}

/**
 * @param {object} node
 * @returns {object | null}
 */
function readPlanEntry(node) {
  if (!conversionPlanBySourceId || !node?.id) {
    return null;
  }
  return conversionPlanBySourceId.get(String(node.id)) || null;
}

/**
 * Resolve the image url for a fallback asset reference.
 *
 * @param {object} node
 * @param {{ preferBackgroundOnly?: boolean }} [options]
 * @returns {{ url: string } | null}
 */
function resolveFallbackImageSettings(node, options) {
  const planEntry = readPlanEntry(node);
  const preferBackgroundOnly = Boolean(options?.preferBackgroundOnly);

  const svgRef = planEntry?.fallbackSvgAssetRef;
  if (svgRef && fallbackAssetsByRef?.has(svgRef)) {
    const svgAsset = fallbackAssetsByRef.get(svgRef);
    if (svgAsset?.format === "svg" && svgAsset.base64) {
      return { url: `data:image/svg+xml;base64,${svgAsset.base64}` };
    }
  }
  if (node.fallbackSvg?.base64 && String(node.fallbackSvg.format || "").toLowerCase() === "svg") {
    return { url: `data:image/svg+xml;base64,${node.fallbackSvg.base64}` };
  }

  // For hybrid containers we ONLY accept the background-only PNG. If the
  // planner pruned this level (planEntry.fallbackBgAssetRef === null because
  // a hybrid/png_fallback descendant already paints the decoration) or the
  // plugin didn't ship a bg PNG, we must return null. Falling back to the
  // full-frame PNG here is what produced the "Figma fallback" big baked scene
  // on the outer container — that PNG still contains the text and buttons
  // we render as live widgets, so it would duplicate everything and stack
  // the same scene at every nesting level.
  if (preferBackgroundOnly) {
    const bgRef = planEntry?.fallbackBgAssetRef;
    if (bgRef && fallbackAssetsByRef?.has(bgRef)) {
      const bgAsset = fallbackAssetsByRef.get(bgRef);
      if (bgAsset?.base64) {
        return { url: `data:image/png;base64,${bgAsset.base64}` };
      }
    }
    return null;
  }

  // Non-hybrid path: png_fallback / svg_fallback strategies, or a true Figma
  // background-image node (semantic.isBackgroundImage). In those cases the
  // full PNG IS the section, so it is correct to embed it.
  const ref = planEntry?.fallbackAssetRef || node.fallbackRaster?.assetRef;
  if (node.fallbackRaster?.base64) {
    return { url: `data:image/png;base64,${node.fallbackRaster.base64}` };
  }
  if (ref && fallbackAssetsByRef?.has(ref)) {
    const asset = fallbackAssetsByRef.get(ref);
    return { url: `data:image/png;base64,${asset.base64}` };
  }
  return null;
}

/**
 * @param {object} node
 * @param {boolean} isInner
 * @param {string} strategy
 */
function createFallbackRasterWidget(node, isInner, strategy) {
  const imageSettings = resolveFallbackImageSettings(node);
  if (!imageSettings) {
    return null;
  }

  const fallbackClasses = [strategy === "svg_fallback" ? SVG_FALLBACK_CSS_CLASS : PNG_FALLBACK_CSS_CLASS];
  const planner = plannerCssSettings(node);
  const plannerClasses = planner.css_classes ? planner.css_classes.split(/\s+/).filter(Boolean) : [];
  const css_classes = [...new Set([...plannerClasses, ...fallbackClasses])].join(" ");

  return {
    id: makeId(node.id),
    elType: "widget",
    widgetType: "image",
    isInner,
    settings: {
      image: imageSettings,
      image_size: "full",
      width: {
        unit: "%",
        size: 100,
        sizes: [],
      },
      max_width: {
        unit: "%",
        size: 100,
        sizes: [],
      },
      min_height: shouldSetExplicitMinHeight(node, isInner) ? node.styles?.height || undefined : undefined,
      ...(css_classes ? { css_classes } : {}),
    },
    elements: [],
  };
}

/**
 * @param {object} node
 * @param {Set<string>} preserveIds
 */
function subtreeContainsPreservedId(node, preserveIds) {
  if (!node || preserveIds.size === 0) {
    return false;
  }
  if (node.id && preserveIds.has(String(node.id))) {
    return true;
  }
  const kids = Array.isArray(node.children) ? node.children : [];
  return kids.some((child) => subtreeContainsPreservedId(child, preserveIds));
}

/**
 * @param {object[]} children
 * @param {Set<string>} preserveIds
 */
function shouldKeepChildForHybrid(child, preserveIds) {
  if (String(child?.raw?.layout?.layoutPositioning || "").toUpperCase() === "ABSOLUTE") {
    return true;
  }
  return subtreeContainsPreservedId(child, preserveIds);
}

function filterChildrenForHybridPreservation(children, preserveIds) {
  if (!Array.isArray(children) || preserveIds.size === 0) {
    return children || [];
  }
  return children.filter((child) => shouldKeepChildForHybrid(child, preserveIds));
}

function isRasterSliceFallbackNode(node) {
  if (!rasterSliceFallbackNodeIds || !node?.id) {
    return false;
  }
  return rasterSliceFallbackNodeIds.has(String(node.id));
}

function rasterSliceCssSettings(node) {
  return isRasterSliceFallbackNode(node) ? { css_classes: RASTER_SLICE_CSS_CLASS } : {};
}

function readPlannedStrategy(node) {
  if (!conversionPlanBySourceId || !node?.id) {
    return null;
  }
  const entry = conversionPlanBySourceId.get(String(node.id));
  return entry ? String(entry.strategy || "") : null;
}

function plannerCssSettings(node) {
  const classes = [];
  if (isRasterSliceFallbackNode(node)) {
    classes.push(RASTER_SLICE_CSS_CLASS);
  }
  const strategy = readPlannedStrategy(node);
  if (strategy === "manual_review") {
    classes.push(MANUAL_REVIEW_CSS_CLASS);
  }
  const entry = readPlanEntry(node);
  const wp = entry?.widgetPlan;
  if (wp?.primaryWidget) {
    classes.push(`${PRO_WIDGET_CSS_PREFIX}-${wp.primaryWidget}`);
  }
  if (wp?.renderMode) {
    classes.push(`${PRO_WIDGET_CSS_PREFIX}-mode-${wp.renderMode}`);
  }
  if (
    conversionPlanGlobalFlags?.stickyHeader &&
    String(conversionPlanGlobalFlags.stickyHeaderSectionId || "") === String(node?.id || "")
  ) {
    classes.push("fe-sticky-header");
  }
  if (classes.length === 0) {
    return {};
  }
  return { css_classes: classes.join(" ") };
}

function applyGlobalFlagsToContainerSettings(settings, node) {
  if (
    !conversionPlanGlobalFlags?.stickyHeader ||
    String(conversionPlanGlobalFlags.stickyHeaderSectionId || "") !== String(node?.id || "")
  ) {
    return settings;
  }
  return {
    ...settings,
    sticky: "top",
    z_index: { unit: "custom", size: 100 },
  };
}

function mergeSiblingResponsiveSettings(node, heuristicSettings) {
  if (!responsiveOverridesByNodeId || !node?.id) {
    return heuristicSettings;
  }
  const patch = responsiveOverridesByNodeId.get(String(node.id));
  if (!patch || typeof patch !== "object") {
    return heuristicSettings;
  }
  return {
    ...heuristicSettings,
    ...pickResponsiveOverridePatch(patch),
  };
}

function normalizeRootNodes(nodes) {
  const result = [];

  for (const node of nodes) {
    const componentType = detectComponent(node);

    if (componentType === "section" || componentType === "background-image") {
      result.push(createContainer(node, false));
      continue;
    }

    result.push(
      createContainer(
        {
          id: `${node.id}-root`,
          name: `${node.name} root`,
          type: "section",
          role: "section",
          layout: "vertical",
          styles: {},
          semantic: {
            confidence: 1,
            isBackgroundImage: false,
            isDecorative: false,
            hasImageFill: false,
            inferredFrom: ["root-wrapper"],
          },
          children: [node],
        },
        false,
      ),
    );
  }

  return result;
}

function createContainer(node, isInner) {
  const strategy = readPlannedStrategy(node);
  if (strategy === "png_fallback" || strategy === "svg_fallback") {
    const raster = createFallbackRasterWidget(node, isInner, strategy);
    if (raster) {
      return raster;
    }
  }

  const planEntry = readPlanEntry(node);

  const layout = parseLayout(node);
  const pattern = inferPattern(node);
  const recipe = resolveRecipeForPattern(pattern);
  const hybridStrategy = strategy === "hybrid";
  const hybridPreserveIds = new Set(
    hybridStrategy && Array.isArray(planEntry?.preserveEditableChildIds)
      ? planEntry.preserveEditableChildIds.map((id) => String(id))
      : [],
  );
  const hybridChildren =
    hybridStrategy && hybridPreserveIds.size > 0
      ? filterChildrenForHybridPreservation(node.children || [], hybridPreserveIds)
      : node.children || [];

  const fallbackBackground = hybridStrategy
    ? resolveFallbackImageSettings(node, { preferBackgroundOnly: true })
    : null;
  const backgroundImage =
    fallbackBackground ||
    (node.semantic?.isBackgroundImage && node.image
      ? {
          url: `data:image/${node.image.format};base64,${node.image.base64}`,
          ...(node.image.alt ? { alt: node.image.alt } : {}),
        }
      : null);
  const backgroundScaleMode = backgroundImage
    ? fallbackBackground
      ? "FILL"
      : readImageScaleModeFromResolvedNode(node)
    : undefined;
  const childElements = buildChildElements(hybridStrategy ? hybridChildren : node.children || [], true, {
    promoteImageColumns: true,
    parentNode: node,
    parentLayout: layout,
  });
  let childElementsWithSizing = applyRowSizing(childElements, node, layout, pattern);
  childElementsWithSizing = applyResponsiveChildOverrides(childElementsWithSizing, node, layout);
  childElementsWithSizing = applyLayoutSizingToChildren(childElementsWithSizing, node, layout, pattern);
  childElementsWithSizing = applyColumnImageIntrinsicMaxWidth(childElementsWithSizing, node, layout, pattern);
  const alignment = resolveContainerAlignment(node, layout, recipe);
  const isCenteredTitleRow = recipeCenteredTitleRow(recipe);
  const responsiveSettings = mergeSiblingResponsiveSettings(node, resolveResponsiveFlexSettings(node, layout));
  const rawAppearanceSettings = resolveRawAppearanceSettings(node);
  const flexWrapResolved = layout.flexWrap === "wrap" ? "wrap" : responsiveSettings.flex_wrap;

  if (isCenteredTitleRow) {
    childElementsWithSizing = normalizeSectionTitleElements(childElementsWithSizing);
  }

  if (shouldApplyBlockFlowMargins(node.layout, node)) {
    const marginByFigmaId = computeVerticalBlockFlowMargins(node.children || []);
    if (marginByFigmaId.size > 0) {
      childElementsWithSizing = childElementsWithSizing.map((element) => {
        const figmaChild = (node.children || []).find((c) => makeId(c.id) === element.id);
        if (!figmaChild) {
          return element;
        }
        return mergeBlockFlowMarginIntoSettings(element, marginByFigmaId, figmaChild.id);
      });
    }
  }

  const containsAbsolutePositionedChild =
    Array.isArray(childElementsWithSizing) &&
    childElementsWithSizing.some((element) => element?.settings?.position === "absolute");

  const shadowBorder = resolveElementorShadowAndBorder(node, {
    boxShadowGroup: "box_shadow",
    borderGroup: "border",
  });
  const rootLayout = resolveRootSectionLayoutSettings(node, isInner);

  let settings = {
    content_width: rootLayout.content_width || "full",
    flex_direction: isCenteredTitleRow ? "row" : layout.direction,
    justify_content: isCenteredTitleRow ? "center" : alignment.justifyContent,
    align_items: isCenteredTitleRow ? "center" : alignment.alignItems,
    gap: shouldUseElementorGap(node, layout, pattern) ? String(layout.gap || 0) : "0",
    padding: spacingValue(layout.padding),
    background_background: backgroundImage ? "classic" : node.styles?.backgroundColor ? "classic" : "",
    background_color: backgroundImage && fallbackBackground ? "" : node.styles?.backgroundColor || "",
    background_image: backgroundImage || undefined,
    background_position: backgroundImage ? "center center" : undefined,
    background_repeat: backgroundImage ? "no-repeat" : undefined,
    background_size: backgroundImage
      ? fallbackBackground
        ? "cover"
        : mapFigmaImageScaleModeToBackgroundSize(backgroundScaleMode)
      : undefined,
    border_radius: borderRadiusValue(node.styles?.borderRadius),
    width:
      rootLayout.width ||
      (shouldSetExplicitWidth(node, isInner) ? { unit: "px", size: node.styles.width, sizes: [] } : undefined),
    min_height: shouldSetExplicitMinHeight(node, isInner) ? node.styles?.height || undefined : undefined,
    ...shadowBorder,
    ...responsiveSettings,
    flex_wrap: flexWrapResolved,
    ...rawAppearanceSettings,
    ...(containsAbsolutePositionedChild ? { position: "relative" } : {}),
    ...plannerCssSettings(node),
  };

  if (planEntry?.layoutPlan) {
    const skipPlanAlignment = Boolean(recipeRowAlignment(recipe, layout));
    settings = applyLayoutPlanToSettings(settings, planEntry.layoutPlan, { skipAlignment: skipPlanAlignment });
  }
  if (planEntry?.responsivePlan) {
    settings = applyResponsivePlanToSettings(settings, planEntry.responsivePlan);
  }
  settings = applyGlobalFlagsToContainerSettings(settings, node);

  let finalChildren = childElementsWithSizing;
  if (planEntry && shouldRenderProWidgetRoot(planEntry)) {
    const proWidget = tryBuildProWidgetSection(node, true, planEntry, {
      wordpressMenuSlug: conversionPlanGlobalFlags?.wordpressMenuSlug,
    });
    if (proWidget) {
      const widgetType = String(planEntry.widgetPlan?.primaryWidget || "");
      const replaceId = findProReplacementNodeId(node, widgetType);
      finalChildren = applyProWidgetSiblingPlacement(
        finalChildren,
        hybridStrategy ? hybridChildren : node.children || [],
        proWidget,
        replaceId,
      );
    }
  }

  return {
    id: makeId(node.id),
    elType: "container",
    isInner,
    settings,
    elements: finalChildren,
  };
}

function buildChildElements(children, isInner, options = {}) {
  const elements = [];

  for (const child of children) {
    if (isDecorativeNode(child) && detectComponent(child) !== "image") {
      continue;
    }

    if (shouldFlattenContainer(child)) {
      const flattened = buildChildElements(child.children || [], isInner, {
        ...options,
        skipAlternateInjection: true,
      });
      const patch =
        responsiveOverridesByNodeId && child?.id ? responsiveOverridesByNodeId.get(String(child.id)) : null;
      const responsivePatch = patch ? pickResponsiveOverridePatch(patch) : {};
      if (Object.keys(responsivePatch).length === 0) {
        elements.push(...flattened);
      } else {
        elements.push(
          ...flattened.map((el) => ({
            ...el,
            settings: { ...el.settings, ...responsivePatch },
          })),
        );
      }
      continue;
    }

    if (
      options.promoteImageColumns &&
      shouldRenderImageAsMediaColumn(child, options.parentNode, options.parentLayout)
    ) {
      // Hero-style media column: render as a container with background-image:cover
      // so the image visually fills the column height that the row dictates.
      elements.push(createImageColumnContainer(child, isInner));
      continue;
    }

    if (options.promoteImageColumns && shouldPromoteImageToWidget(child)) {
      elements.push(createImageWidget(child, isInner));
      continue;
    }

    if (options.promoteImageColumns && shouldConvertImageToContainerBackground(child)) {
      elements.push(createImageColumnContainer(child, isInner));
      continue;
    }

    elements.push(mapToElementor(child, isInner));
  }

  if (options.skipAlternateInjection) {
    return elements;
  }

  const parentId = String(options.parentNode?.id || "");
  const injections = parentId && alternateOnlyByParentId ? alternateOnlyByParentId.get(parentId) : null;
  if (injections) {
    const plan = mergeAlternateOnlyInjectionPlan(injections);
    let offset = 0;
    for (const item of plan) {
      const scope = item.tablet && item.mobile ? "tablet_mobile" : item.tablet ? "tablet" : "mobile";
      const element = applyAlternateOnlyVisibility(mapToElementor(item.node, isInner), scope);
      const at = Math.min(Number(item.insertAt || 0) + offset, elements.length);
      elements.splice(at, 0, element);
      offset += 1;
    }
  }

  return elements;
}

function createHeadingWidget(node, isInner) {
  const typo = typographyBaseFromStyles(node.styles);
  return {
    id: makeId(node.id),
    elType: "widget",
    widgetType: "heading",
    isInner,
    settings: {
      title: node.text || node.name,
      align: textAlign(node.styles?.textAlign),
      title_color: node.styles?.textColor || "",
      size: headingSize(node.styles?.fontSize),
      header_size: htmlTag(node.styles?.fontSize),
      typography_typography: "custom",
      typography_font_family: node.styles?.fontFamily || "",
      typography_font_size: sizeControl(node.styles?.fontSize),
      ...typo,
      ...plannerCssSettings(node),
    },
    elements: [],
  };
}

function createTextEditorWidget(node, isInner) {
  const text = sanitizeText(node.text || node.name);
  const richContent = buildRichTextMarkup(node, text);
  const typo = typographyBaseFromStyles(node.styles);

  return {
    id: makeId(node.id),
    elType: "widget",
    widgetType: "text-editor",
    isInner,
    settings: {
      editor: richContent,
      align: textAlign(node.styles?.textAlign),
      text_color: node.styles?.textColor || "",
      typography_typography: "custom",
      typography_font_family: node.styles?.fontFamily || "",
      typography_font_size: sizeControl(node.styles?.fontSize),
      ...typo,
      ...plannerCssSettings(node),
    },
    elements: [],
  };
}

function createButtonWidget(node, isInner) {
  const buttonText = resolveButtonText(node);
  const shadowBorder = resolveElementorShadowAndBorder(node, {
    boxShadowGroup: "button_box_shadow",
    borderGroup: "border",
  });

  return {
    id: makeId(node.id),
    elType: "widget",
    widgetType: "button",
    isInner,
    settings: {
      text: buttonText,
      align: "left",
      selected_icon: {},
      size: "md",
      button_text_color: resolveButtonTextColor(node),
      typography_font_family: resolveButtonFontFamily(node),
      typography_font_weight: resolveButtonFontWeight(node),
      background_color: node.styles?.backgroundColor || "",
      border_radius: borderRadiusValue(node.styles?.borderRadius),
      padding: spacingValue(node.styles?.padding),
      ...shadowBorder,
      ...plannerCssSettings(node),
    },
    elements: [],
  };
}

function createVideoWidget(node, isInner) {
  const posterBase64 = node.video?.poster?.base64;
  const posterUrl = posterBase64 ? `data:image/png;base64,${posterBase64}` : "";
  const alt = String(node.name || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 240);
  const poster = posterUrl ? { url: posterUrl, id: "", alt } : { url: "", id: "" };
  const shadowBorder = resolveElementorShadowAndBorder(node, {
    boxShadowGroup: "box_shadow",
    borderGroup: "border",
  });

  return {
    id: makeId(node.id),
    elType: "widget",
    widgetType: "video",
    isInner,
    settings: {
      video_type: "hosted",
      insert_url: "yes",
      external_url: { url: "", is_external: "", nofollow: "" },
      autoplay: "",
      mute: "",
      loop: "",
      controls: "yes",
      show_image_overlay: posterUrl ? "yes" : "",
      image_overlay: posterUrl ? poster : { url: "", id: "" },
      poster: posterUrl ? poster : { url: "", id: "" },
      show_play_icon: "yes",
      width: {
        unit: "%",
        size: 100,
        sizes: [],
      },
      max_width: {
        unit: "%",
        size: 100,
        sizes: [],
      },
      height: node.styles?.height || "",
      ...shadowBorder,
    },
    elements: [],
  };
}

function createImageWidget(node, isInner) {
  const scaleMode = readImageScaleModeFromResolvedNode(node);
  const objectFit = mapFigmaImageScaleModeToObjectFit(scaleMode);
  const imageSettings = node.image
    ? {
        url: `data:image/${node.image.format};base64,${node.image.base64}`,
        ...(node.image.alt ? { alt: node.image.alt } : {}),
      }
    : {
        url: "",
      };

  const shadowBorder = resolveElementorShadowAndBorder(node, {
    boxShadowGroup: "image_box_shadow",
    borderGroup: "image_border",
  });

  return {
    id: makeId(node.id),
    elType: "widget",
    widgetType: "image",
    isInner,
    settings: {
      image: imageSettings,
      image_size: "full",
      width: {
        unit: "%",
        size: 100,
        sizes: [],
      },
      max_width: {
        unit: "%",
        size: 100,
        sizes: [],
      },
      height: node.styles?.height || "",
      object_fit: objectFit,
      ...shadowBorder,
    },
    elements: [],
  };
}

function createImageColumnContainer(node, isInner) {
  const bgScale = node.image ? readImageScaleModeFromResolvedNode(node) : undefined;
  const shadowBorder = resolveElementorShadowAndBorder(node, {
    boxShadowGroup: "box_shadow",
    borderGroup: "border",
  });
  // Prefer bounds.height (the rendered Figma height) over styles.height so the
  // container actually stretches in tall media columns. Falling back to
  // styles.height keeps backwards compat with very old fixtures.
  const heightPx = Number(node.bounds?.height || node.styles?.height || 0);
  const minHeight = heightPx > 0 ? { unit: "px", size: Math.round(heightPx), sizes: [] } : undefined;

  return {
    id: makeId(node.id),
    elType: "container",
    isInner,
    settings: {
      content_width: "full",
      flex_direction: "column",
      justify_content: "center",
      align_items: "stretch",
      gap: "0",
      padding: spacingValue(node.styles?.padding),
      background_background: node.image ? "classic" : "",
      background_color: node.styles?.backgroundColor || "",
      background_image: node.image
        ? {
            url: `data:image/${node.image.format};base64,${node.image.base64}`,
            ...(node.image.alt ? { alt: node.image.alt } : {}),
          }
        : undefined,
      background_position: "center center",
      background_repeat: "no-repeat",
      background_size: node.image ? mapFigmaImageScaleModeToBackgroundSize(bgScale) : "cover",
      border_radius: borderRadiusValue(node.styles?.borderRadius),
      width: {
        unit: "%",
        size: 100,
        sizes: [],
      },
      ...(minHeight ? { min_height: minHeight } : {}),
      ...shadowBorder,
    },
    elements: [],
  };
}

function resolveButtonText(node) {
  if (node.text && node.text.trim()) {
    return node.text.trim();
  }

  // Walk the subtree looking for the first descendant that actually has text
  // content. We cannot rely on role === "text" or "heading" because the
  // reconstruction pipeline can reclassify child nodes inside a button as
  // role "button" (e.g. when the layer is literally named "Button Text").
  // Falling back to node.name would otherwise return the master component
  // name like "Primary Button" instead of the real label.
  const descendantText = findFirstDescendantText(node, 6);
  if (descendantText) {
    return descendantText;
  }

  return String(node.name || "").trim();
}

function findFirstDescendantText(node, maxDepth) {
  if (!node || maxDepth < 0) {
    return "";
  }
  if (typeof node.text === "string" && node.text.trim()) {
    return node.text.trim();
  }
  const children = Array.isArray(node.children) ? node.children : [];
  for (const child of children) {
    const found = findFirstDescendantText(child, maxDepth - 1);
    if (found) {
      return found;
    }
  }
  return "";
}

function resolveButtonTextColor(node) {
  if (node.styles?.textColor) {
    return node.styles.textColor;
  }

  const textChild = Array.isArray(node.children)
    ? node.children.find((child) => child.styles?.textColor)
    : null;

  return textChild?.styles?.textColor || "";
}

function resolveButtonFontFamily(node) {
  const textChild = Array.isArray(node.children)
    ? node.children.find((child) => child.styles?.fontFamily)
    : null;

  return node.styles?.fontFamily || textChild?.styles?.fontFamily || "";
}

function resolveButtonFontWeight(node) {
  const textChild = Array.isArray(node.children)
    ? node.children.find((child) => child.styles?.fontWeight)
    : null;

  return node.styles?.fontWeight || textChild?.styles?.fontWeight || "";
}

function spacingValue(padding) {
  if (!padding) {
    return {
      unit: "px",
      top: "",
      right: "",
      bottom: "",
      left: "",
      isLinked: false,
    };
  }

  return {
    unit: "px",
    top: String(padding.top ?? ""),
    right: String(padding.right ?? ""),
    bottom: String(padding.bottom ?? ""),
    left: String(padding.left ?? ""),
    isLinked: false,
  };
}

function borderRadiusValue(value) {
  if (!value) {
    return undefined;
  }

  return {
    unit: "px",
    top: String(value),
    right: String(value),
    bottom: String(value),
    left: String(value),
    isLinked: true,
  };
}

function shouldSetExplicitWidth(node, isInner) {
  const width = Number(node.styles?.width || 0);
  if (!width) {
    return false;
  }

  if (!isInner && width >= 1440) {
    return false;
  }

  if (isInner && width >= 1440) {
    return false;
  }

  return true;
}

function shouldSetExplicitMinHeight(node, isInner) {
  const height = Number(node.styles?.height || 0);
  if (!height) {
    return false;
  }

  if (!isInner && height >= 1200) {
    return false;
  }

  return true;
}

function headingSize(fontSize) {
  const size = Number(fontSize || 0);

  if (size >= 56) {
    return "xxl";
  }
  if (size >= 42) {
    return "xl";
  }
  if (size >= 30) {
    return "large";
  }
  if (size >= 22) {
    return "medium";
  }

  return "small";
}

function htmlTag(fontSize) {
  const size = Number(fontSize || 0);

  if (size >= 56) {
    return "h1";
  }
  if (size >= 42) {
    return "h2";
  }
  if (size >= 30) {
    return "h3";
  }
  if (size >= 22) {
    return "h4";
  }

  return "h5";
}

function sizeControl(value) {
  if (!value && value !== 0) {
    return "";
  }

  return {
    unit: "px",
    size: Number(value),
    sizes: [],
  };
}

function pxTypographyControl(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return "";
  }

  return {
    unit: "px",
    size: numeric,
    sizes: [],
  };
}

function elementorFontWeight(value) {
  if (value == null || value === "") {
    return "";
  }
  const numeric = Number(value);
  if (Number.isFinite(numeric)) {
    return String(Math.round(numeric));
  }
  return String(value);
}

function elementorTextTransform(textCase) {
  const normalized = String(textCase || "").toUpperCase();
  if (normalized === "UPPER") {
    return "uppercase";
  }
  if (normalized === "LOWER") {
    return "lowercase";
  }
  if (normalized === "TITLE") {
    return "capitalize";
  }
  return "none";
}

function elementorFontStyle(fontStyle) {
  return isItalicFontStyleName(fontStyle) ? "italic" : "normal";
}

function isItalicFontStyleName(fontStyle) {
  return /italic|oblique/i.test(String(fontStyle || ""));
}

function typographyBaseFromStyles(styles) {
  return {
    typography_font_weight: elementorFontWeight(styles?.fontWeight),
    typography_line_height: pxTypographyControl(styles?.lineHeight),
    typography_letter_spacing: pxTypographyControl(styles?.letterSpacing),
    typography_text_transform: elementorTextTransform(styles?.textCase),
    typography_font_style: elementorFontStyle(styles?.fontStyle),
  };
}

function cssTextTransformFromFigmaCase(textCase) {
  const normalized = String(textCase || "").toUpperCase();
  if (normalized === "UPPER") {
    return "uppercase";
  }
  if (normalized === "LOWER") {
    return "lowercase";
  }
  if (normalized === "TITLE") {
    return "capitalize";
  }
  return null;
}

/**
 * Apply sibling-frame overrides (width %, hide on breakpoint) when Figma child ids align with row children
 * (including flattened pass-through wrappers).
 */
function applyResponsiveChildOverrides(elements, node, layout) {
  if (!responsiveOverridesByNodeId) {
    return elements;
  }
  const children = Array.isArray(node?.children) ? node.children : [];
  if (children.length !== elements.length || children.length === 0) {
    return elements;
  }

  return elements.map((element, index) => {
    const childId = String(children[index]?.id || "");
    if (!childId) {
      return element;
    }
    const patch = responsiveOverridesByNodeId.get(childId);
    if (!patch) {
      return element;
    }
    const responsivePatch = pickResponsiveOverridePatch(patch);
    if (layout.direction !== "row") {
      delete responsivePatch.width_tablet;
      delete responsivePatch.width_mobile;
    }
    if (Object.keys(responsivePatch).length === 0) {
      return element;
    }
    return {
      ...element,
      settings: {
        ...element.settings,
        ...responsivePatch,
      },
    };
  });
}

function applyRowSizing(elements, node, layout, pattern) {
  if (layout.direction !== "row" || !Array.isArray(node.children) || node.children.length !== elements.length) {
    return elements;
  }

  const recipe = resolveRecipeForPattern(pattern);
  const isRepeatedRow = recipeUsesEqualColumnWidths(recipe);
  if (isRepeatedRow && elements.length > 0) {
    const equalWidth = normalizePercentage(100 / elements.length);
    return elements.map((element, index) => {
      const child = node.children[index];
      if (isAbsoluteLayoutChild(child)) {
        return element;
      }
      if (element.elType === "container") {
        return withContainerPercentWidth(element, equalWidth);
      }

      if (element.elType === "widget" && (element.widgetType === "image" || element.widgetType === "video")) {
        return withImagePercentWidth(element, equalWidth, child);
      }

      return element;
    });
  }

  const planEntry = readPlanEntry(node);
  const fromPlan = applyColumnRatiosFromPlan(
    elements,
    node,
    planEntry?.layoutPlan?.columnRatios,
    withContainerPercentWidth,
    withImagePercentWidth,
    isAbsoluteLayoutChild,
  );
  if (fromPlan) {
    return fromPlan;
  }

  const totalWidth = node.children.reduce((sum, child) => sum + Number(child.bounds?.width || 0), 0);
  if (!totalWidth) {
    return elements;
  }

  return elements.map((element, index) => {
    const child = node.children[index];
    if (isAbsoluteLayoutChild(child)) {
      return element;
    }
    const ratio = Number(child.bounds?.width || 0) / totalWidth;
    const basePercentage = normalizePercentage(ratio * 100);

    if (element.elType === "container") {
      const percentage = recipeMediaSplitPercentage(recipe, pattern, index, basePercentage);
      return withContainerPercentWidth(element, percentage);
    }

    if (element.elType === "widget" && (element.widgetType === "image" || element.widgetType === "video")) {
      const percentage = recipeMediaSplitPercentage(recipe, pattern, index, basePercentage);
      return withImagePercentWidth(element, percentage, child);
    }

    return element;
  });
}

function resolveContainerContentWidth(node, isInner) {
  return "full";
}

function resolveContainerAlignment(node, layout, recipe) {
  const primaryAlign = String(node.styles?.primaryAxisAlignItems || "").toUpperCase();
  const counterAlign = String(node.styles?.counterAxisAlignItems || "").toUpperCase();
  const mappedPrimary = mapPrimaryAxisAlignment(primaryAlign);
  const mappedCounter = mapCounterAxisAlignment(counterAlign);

  if (layout.direction === "row" && (mappedPrimary || mappedCounter)) {
    return {
      justifyContent: mappedPrimary || layout.justifyContent,
      alignItems: mappedCounter || layout.alignItems,
    };
  }

  if (layout.direction === "column" && (mappedPrimary || mappedCounter)) {
    return {
      justifyContent: mappedPrimary || layout.justifyContent,
      alignItems: mappedCounter || layout.alignItems,
    };
  }

  const recipeAlign = recipeRowAlignment(recipe, layout);
  if (recipeAlign) {
    return recipeAlign;
  }

  if (layout.direction === "row" && Array.isArray(node.children) && node.children.length === 1) {
    const child = node.children[0];
    const parentWidth = Number(node.bounds?.width || 0);
    const parentX = Number(node.bounds?.x || 0);
    const childCenter = (Number(child.bounds?.x || 0) - parentX) + Number(child.bounds?.width || 0) / 2;
    const parentCenter = parentWidth / 2;

    if (parentWidth > 0 && Math.abs(childCenter - parentCenter) <= parentWidth * 0.08) {
      return {
        justifyContent: "center",
        alignItems: "center",
      };
    }
  }

  return {
    justifyContent: layout.justifyContent,
    alignItems: layout.alignItems,
  };
}

function mapPrimaryAxisAlignment(value) {
  if (value === "CENTER") {
    return "center";
  }
  if (value === "MAX") {
    return "flex-end";
  }
  if (value === "SPACE_BETWEEN") {
    return "space-between";
  }
  if (value === "MIN") {
    return "flex-start";
  }

  return null;
}

function mapCounterAxisAlignment(value) {
  if (value === "CENTER") {
    return "center";
  }
  if (value === "MAX") {
    return "flex-end";
  }
  if (value === "MIN") {
    return "flex-start";
  }

  return null;
}

function shouldUseElementorGap(node, layout, _pattern) {
  if (!Array.isArray(node.children) || node.children.length < 2) {
    return false;
  }

  if (layout.display !== "flex") {
    return false;
  }

  const spacing = Number(node.styles?.itemSpacing || 0);
  const layoutGap = Number(layout.gap || 0);
  return spacing > 0 || layoutGap > 0;
}

function isColumnLikeStack(layout) {
  return (
    layout &&
    layout.direction === "column" &&
    (layout.display === "flex" || layout.display === "block")
  );
}

/**
 * In vertical stacks, cap image stretch using Figma frame width (Phase 3 layout fidelity).
 */
function applyColumnImageIntrinsicMaxWidth(elements, parentNode, layout, pattern) {
  if (!isColumnLikeStack(layout) || shouldSkipSizingHeuristics(pattern)) {
    return elements;
  }

  if (!Array.isArray(elements) || !Array.isArray(parentNode?.children) || elements.length !== parentNode.children.length) {
    return elements;
  }

  return elements.map((element, index) => {
    const child = parentNode.children[index];
    if (element?.elType !== "widget" || element.widgetType !== "image") {
      return element;
    }

    const bw = Math.round(Number(child.bounds?.width || child.styles?.width || 0));
    if (bw <= 0) {
      return element;
    }

    const mw = element.settings?.max_width;
    if (mw && mw.unit === "px" && Number(mw.size) > 0) {
      return element;
    }

    return mergeElementSettings(element, {
      max_width: { unit: "px", size: bw, sizes: [] },
    });
  });
}

function resolveRawAppearanceSettings(node) {
  const clipsContent = node?.raw?.layout?.clipsContent === true;
  const opacity = Number(node?.raw?.appearance?.opacity);
  const blendMode = mapBlendMode(node?.raw?.appearance?.blendMode);

  return {
    overflow: clipsContent ? "hidden" : undefined,
    opacity: Number.isFinite(opacity) && opacity >= 0 && opacity < 1 ? opacity : undefined,
    background_blend_mode: blendMode || undefined,
  };
}

function mapBlendMode(value) {
  if (!value) {
    return null;
  }

  const normalized = String(value).toUpperCase();
  if (normalized === "MULTIPLY") {
    return "multiply";
  }
  if (normalized === "SCREEN") {
    return "screen";
  }
  if (normalized === "OVERLAY") {
    return "overlay";
  }
  if (normalized === "DARKEN") {
    return "darken";
  }
  if (normalized === "LIGHTEN") {
    return "lighten";
  }

  return null;
}

function normalizeSectionTitleElements(elements) {
  return elements.map((element) => {
    if (element.elType === "widget" && element.widgetType === "heading") {
      return {
        ...element,
        settings: {
          ...element.settings,
          align: "center",
        },
      };
    }

    return element;
  });
}

function withContainerPercentWidth(element, percentage) {
  const pct = normalizePercentage(percentage);
  return {
    ...element,
    settings: {
      ...element.settings,
      width: {
        unit: "%",
        size: pct,
        sizes: [],
      },
      // Elementor flex containers size siblings by `_flex_size: custom` +
      // `_inline_size` (flex-basis). Without `_inline_size`, a custom-sized
      // child has `auto` basis and (combined with flex-shrink:0 from FILL
      // children) collapses other siblings to zero width — that is the bug
      // that hid the image column in Two-Columns-Image-Content rows.
      _flex_size: "custom",
      _inline_size: {
        unit: "%",
        size: pct,
        sizes: [],
      },
    },
  };
}

function withImagePercentWidth(element, percentage, child) {
  const pct = normalizePercentage(percentage);
  return {
    ...element,
    settings: {
      ...element.settings,
      width: {
        unit: "%",
        size: pct,
        sizes: [],
      },
      // Image widgets in a flex row need an explicit flex-basis too, otherwise
      // their `width: 60%` is treated as the widget's max-width but they have
      // `flex-basis: auto` and lose the row-split race to a sibling column
      // that has `_flex_size: custom + _flex_shrink: 0`.
      _flex_size: "custom",
      _inline_size: {
        unit: "%",
        size: pct,
        sizes: [],
      },
      max_width: {
        unit: "%",
        size: normalizePercentage(percentage),
        sizes: [],
      },
      height: child?.bounds?.height || element.settings.height,
    },
  };
}

function normalizePercentage(value) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) {
    return 0;
  }

  const rounded = Math.round(numeric * 10) / 10;
  if (rounded < 0) {
    return 0;
  }
  if (rounded > 100) {
    return 100;
  }
  return rounded;
}

function textAlign(value) {
  if (!value) {
    return "left";
  }

  const normalized = String(value).toLowerCase();
  if (normalized === "center") {
    return "center";
  }
  if (normalized === "right") {
    return "right";
  }
  if (normalized === "justified") {
    return "justify";
  }

  return "left";
}

function buildRichTextMarkup(node, fallbackText) {
  const richRuns = Array.isArray(node?.raw?.text?.runs) ? node.raw.text.runs : null;
  if (richRuns && richRuns.length > 0) {
    const constrainedRuns = constrainRichRuns(richRuns);
    if (constrainedRuns) {
      return renderRichTextRuns(constrainedRuns);
    }
  }

  const text = String(node.text || fallbackText || "").trim();
  if (!text) {
    return "<p></p>";
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length <= 1) {
    return `<p>${escapeHtml(text)}</p>`;
  }

  const name = String(node.name || "").toLowerCase();
  const hasLeadLinePattern = /feature|list|benefit|highlights|pillar/i.test(name);
  const isMixedLeadAndList = hasLeadLinePattern || (lines[0].length <= 48 && lines.slice(1).length >= 2);

  if (isMixedLeadAndList) {
    const lead = escapeHtml(lines[0]);
    const items = lines.slice(1).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
    return `<p><strong>${lead}</strong></p><ul>${items}</ul>`;
  }

  return `<p>${lines.map((line) => escapeHtml(line)).join("<br />")}</p>`;
}

function renderRichTextRuns(runs) {
  const mergedRuns = mergeAdjacentRichRuns(runs);
  const content = renderStructuredRichRuns(mergedRuns);
  return content || "<p></p>";
}

function mergeAdjacentRichRuns(runs) {
  const normalized = runs
    .map((run) => normalizeRichRun(run))
    .filter((run) => run && run.text);

  if (normalized.length <= 1) {
    return normalized;
  }

  const merged = [normalized[0]];
  for (let index = 1; index < normalized.length; index += 1) {
    const current = normalized[index];
    const previous = merged[merged.length - 1];
    if (richRunStyleKey(previous) === richRunStyleKey(current)) {
      previous.text += current.text;
    } else {
      merged.push({ ...current });
    }
  }

  return merged;
}

function normalizeRichRun(run) {
  return {
    text: String(run?.text || ""),
    fontFamily: run?.fontFamily ? String(run.fontFamily) : null,
    fontWeight: typeof run?.fontWeight === "number" && Number.isFinite(run.fontWeight) ? run.fontWeight : null,
    fontSize: typeof run?.fontSize === "number" && Number.isFinite(run.fontSize) ? run.fontSize : null,
    textColor: run?.textColor ? String(run.textColor) : null,
    textDecoration: normalizeTextDecoration(run?.textDecoration),
    lineHeight: typeof run?.lineHeight === "number" && Number.isFinite(run.lineHeight) ? run.lineHeight : null,
    letterSpacing: typeof run?.letterSpacing === "number" && Number.isFinite(run.letterSpacing) ? run.letterSpacing : null,
    textCase: run?.textCase ? String(run.textCase) : null,
    italic: Boolean(run?.italic),
  };
}

function richRunStyleKey(run) {
  return [
    run.fontFamily || "",
    run.fontWeight == null ? "" : String(run.fontWeight),
    run.fontSize == null ? "" : String(run.fontSize),
    run.textColor || "",
    run.textDecoration || "",
    run.lineHeight == null ? "" : String(run.lineHeight),
    run.letterSpacing == null ? "" : String(run.letterSpacing),
    run.textCase || "",
    run.italic ? "1" : "0",
  ].join("|");
}

function normalizeTextDecoration(value) {
  const normalized = String(value || "").toUpperCase();
  if (normalized === "UNDERLINE") {
    return "underline";
  }
  return null;
}

function renderSingleRun(run) {
  const text = escapeHtml(String(run?.text || ""));
  if (!text) {
    return "";
  }

  const styleParts = [];
  if (run?.fontFamily) {
    styleParts.push(`font-family:${escapeHtml(String(run.fontFamily))}`);
  }
  if (typeof run?.fontWeight === "number" && Number.isFinite(run.fontWeight)) {
    styleParts.push(`font-weight:${run.fontWeight}`);
  }
  if (typeof run?.fontSize === "number" && Number.isFinite(run.fontSize)) {
    styleParts.push(`font-size:${run.fontSize}px`);
  }
  if (run?.textColor) {
    styleParts.push(`color:${escapeHtml(String(run.textColor))}`);
  }
  if (normalizeTextDecoration(run?.textDecoration) === "underline") {
    styleParts.push("text-decoration:underline");
  }

  if (typeof run?.lineHeight === "number" && Number.isFinite(run.lineHeight)) {
    styleParts.push(`line-height:${run.lineHeight}px`);
  }

  if (typeof run?.letterSpacing === "number" && Number.isFinite(run.letterSpacing)) {
    styleParts.push(`letter-spacing:${run.letterSpacing}px`);
  }

  if (run?.italic) {
    styleParts.push("font-style:italic");
  }

  const textTransform = cssTextTransformFromFigmaCase(run?.textCase);
  if (textTransform) {
    styleParts.push(`text-transform:${textTransform}`);
  }

  const textCaseUpper = String(run?.textCase || "").toUpperCase();
  if (textCaseUpper === "SMALL_CAPS" || textCaseUpper === "SMALL_CAPS_FORCED") {
    styleParts.push("font-variant:small-caps");
  }

  if (styleParts.length === 0) {
    return text;
  }

  return `<span style="${styleParts.join(";")}">${text}</span>`;
}

function renderStructuredRichRuns(runs) {
  const lineGroups = splitRunsIntoLines(runs);
  if (lineGroups.length === 0) {
    return "";
  }

  return renderMixedLineBlocks(lineGroups);
}

function constrainRichRuns(runs) {
  if (!Array.isArray(runs) || runs.length === 0) {
    return null;
  }

  const limitedRuns = runs.slice(0, MAX_RICH_RUNS);
  let totalLength = 0;
  const constrained = [];

  for (const run of limitedRuns) {
    const text = String(run?.text || "");
    if (!text) {
      continue;
    }

    if (totalLength >= MAX_RICH_TEXT_LENGTH) {
      break;
    }

    const remaining = MAX_RICH_TEXT_LENGTH - totalLength;
    const trimmedText = text.length > remaining ? text.slice(0, remaining) : text;
    constrained.push({
      ...run,
      text: trimmedText,
    });
    totalLength += trimmedText.length;
  }

  return constrained.length > 0 ? constrained : null;
}

function splitRunsIntoLines(runs) {
  const lines = [];
  let current = [];

  runs.forEach((run) => {
    const text = String(run?.text || "");
    if (!text) {
      return;
    }

    const chunks = text.split(/\r?\n/);
    chunks.forEach((chunk, index) => {
      if (chunk) {
        current.push({ ...run, text: chunk });
      }
      if (index < chunks.length - 1) {
        lines.push(current);
        current = [];
      }
    });
  });

  if (current.length > 0) {
    lines.push(current);
  }

  return lines;
}

function looksLikeBulletList(lineGroups) {
  if (lineGroups.length < 2) {
    return false;
  }

  let matchCount = 0;
  lineGroups.forEach((lineRuns) => {
    const raw = collectRunText(lineRuns).trim();
    if (/^([*\-•]\s+|\d+\.\s+)/.test(raw)) {
      matchCount += 1;
    }
  });

  return matchCount >= Math.ceil(lineGroups.length * 0.6);
}

function looksLikeOrderedList(lineGroups) {
  if (lineGroups.length < 2) {
    return false;
  }

  let matchCount = 0;
  lineGroups.forEach((lineRuns) => {
    const raw = collectRunText(lineRuns).trim();
    if (/^\d+\.\s+/.test(raw)) {
      matchCount += 1;
    }
  });

  return matchCount >= Math.ceil(lineGroups.length * 0.6);
}

function stripListMarker(lineRuns) {
  if (!Array.isArray(lineRuns) || lineRuns.length === 0) {
    return lineRuns;
  }

  const first = lineRuns[0];
  const text = String(first?.text || "");
  const stripped = text.replace(/^([*\-•]\s+|\d+\.\s+)/, "");
  if (stripped === text) {
    return lineRuns;
  }

  return [{ ...first, text: stripped }, ...lineRuns.slice(1)];
}

function stripOrderedListMarker(lineRuns) {
  if (!Array.isArray(lineRuns) || lineRuns.length === 0) {
    return lineRuns;
  }

  const first = lineRuns[0];
  const text = String(first?.text || "");
  const stripped = text.replace(/^\d+\.\s+/, "");
  if (stripped === text) {
    return lineRuns;
  }

  return [{ ...first, text: stripped }, ...lineRuns.slice(1)];
}

function renderRunsAsInline(runs) {
  return runs
    .map((run) => renderSingleRun(run))
    .filter(Boolean)
    .join("");
}

function collectRunText(runs) {
  return (runs || []).map((run) => String(run?.text || "")).join("");
}

function renderMixedLineBlocks(lineGroups) {
  const blocks = [];
  let index = 0;

  while (index < lineGroups.length) {
    const current = lineGroups[index];
    const marker = getLineMarkerType(current);

    if (marker === "ordered" || marker === "bullet") {
      const listTag = marker === "ordered" ? "ol" : "ul";
      const items = [];
      while (index < lineGroups.length && getLineMarkerType(lineGroups[index]) === marker) {
        const sourceRuns = lineGroups[index];
        const strippedRuns = marker === "ordered" ? stripOrderedListMarker(sourceRuns) : stripListMarker(sourceRuns);
        const itemHtml = renderRunsAsInline(strippedRuns);
        if (itemHtml) {
          items.push(`<li>${itemHtml}</li>`);
        }
        index += 1;
      }
      if (items.length > 0) {
        blocks.push(`<${listTag}>${items.join("")}</${listTag}>`);
      }
      continue;
    }

    const paragraphHtml = renderRunsAsInline(current);
    if (paragraphHtml) {
      blocks.push(`<p>${paragraphHtml}</p>`);
    }
    index += 1;
  }

  return blocks.join("");
}

function getLineMarkerType(lineRuns) {
  const raw = collectRunText(lineRuns).trim();
  if (/^\d+\.\s+/.test(raw)) {
    return "ordered";
  }
  if (/^([*\-•]\s+)/.test(raw)) {
    return "bullet";
  }
  return "paragraph";
}

function createIconListWidget(node, isInner) {
  const items = extractIconListItems(node);
  // Default to a simple filled circle bullet so the icon-list visually behaves
  // like a real bullet list. Without selected_icon Elementor renders the items
  // with no marker at all (looks like plain stacked text).
  const defaultIcon = { value: "fas fa-circle", library: "fa-solid" };
  const iconList = items.map((text, index) => ({
    _id: `item_${index}`,
    text: String(text),
    selected_icon: defaultIcon,
  }));

  const typography = node.styles ? typographyBaseFromStyles(node.styles) : {};
  const textColor = node.styles?.textColor || "";

  return {
    id: makeId(node.id, "icon-list"),
    elType: "widget",
    widgetType: "icon-list",
    isInner,
    settings: {
      icon_list: iconList,
      view: "traditional",
      icon_align: "left",
      space_between: { unit: "px", size: 8, sizes: [] },
      icon_size: { unit: "px", size: 8, sizes: [] },
      icon_color: textColor || "",
      text_color: textColor || "",
      // Propagate Figma typography so list rows match heading/body fidelity
      // instead of falling back to theme defaults.
      ...(node.styles?.fontSize || node.styles?.fontFamily ? { typography_typography: "custom" } : {}),
      ...(node.styles?.fontSize ? { typography_font_size: sizeControl(node.styles.fontSize) } : {}),
      ...(node.styles?.fontFamily ? { typography_font_family: node.styles.fontFamily } : {}),
      ...typography,
      ...plannerCssSettings(node),
    },
    elements: [],
  };
}

/**
 * @param {object} node
 * @returns {string[]}
 */
function extractIconListItems(node) {
  const text = String(node.text || "").trim();
  // Detect whether the raw first line ended with ":" (or "Our solutions:" etc.)
  // BEFORE we strip the bullet markers — we only treat the first line as a
  // section heading when it has no bullet prefix and looks like a label.
  const rawLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lines = rawLines.map((l) => l.replace(/^([*\-•]\s+|\d+\.\s+)/, "").trim()).filter(Boolean);
  if (lines.length >= 2) {
    const name = String(node.name || "").toLowerCase();
    const firstRaw = rawLines[0] || "";
    const firstHasBullet = /^([*\-•]\s+|\d+\.\s+)/.test(firstRaw);
    const firstLooksLikeLabel = !firstHasBullet && /:\s*$/.test(firstRaw);
    // The "skip the first line" rule only fires when the source clearly has a
    // header line before the bullets (e.g. "Solutions:\n- A\n- B"). Otherwise
    // we keep every line — a frame named "Features" can absolutely have its
    // first item be a real bullet.
    if (/feature|list|benefit|pillar|solutions:/i.test(name) && firstLooksLikeLabel && lines.length >= 3) {
      return lines.slice(1);
    }
    return lines;
  }
  const richRuns = Array.isArray(node?.raw?.text?.runs) ? node.raw.text.runs : [];
  if (richRuns.length > 0) {
    const out = [];
    for (const run of richRuns) {
      const t = String(run?.text || "").trim();
      if (!t) continue;
      const cleaned = t.replace(/^([*\-•]\s+|\d+\.\s+)/, "").trim();
      if (cleaned) out.push(cleaned);
    }
    if (out.length >= 2) return out;
  }
  return lines.length ? lines : [text || node.name || "Item"];
}

function createDividerWidget(node, isInner) {
  const color = node.styles?.strokes?.[0] || node.styles?.textColor || "#cccccc";
  return {
    id: makeId(node.id, "divider"),
    elType: "widget",
    widgetType: "divider",
    isInner,
    settings: {
      style: "solid",
      weight: { unit: "px", size: Math.max(1, Math.round(Number(node.bounds?.height || 1))), sizes: [] },
      color,
      gap: { unit: "px", size: 0, sizes: [] },
      ...plannerCssSettings(node),
    },
    elements: [],
  };
}

function createSpacerWidget(node, isInner) {
  const h = Number(node.bounds?.height || node.styles?.height || 40);
  return {
    id: makeId(node.id, "spacer"),
    elType: "widget",
    widgetType: "spacer",
    isInner,
    settings: {
      space: { unit: "px", size: Math.max(8, Math.round(h)), sizes: [] },
      ...plannerCssSettings(node),
    },
    elements: [],
  };
}

function createIconWidget(node, isInner) {
  const url = node.image
    ? `data:image/${node.image.format || "png"};base64,${node.image.base64}`
    : "";
  return {
    id: makeId(node.id, "icon"),
    elType: "widget",
    widgetType: "icon",
    isInner,
    settings: {
      selected_icon: url
        ? { value: { url }, library: "svg" }
        : { value: "", library: "" },
      align: "center",
      ...plannerCssSettings(node),
    },
    elements: [],
  };
}

function makeId(value, suffix) {
  return createElementId(suffix ? `${value}-${suffix}` : value);
}

function sanitizeText(value) {
  return String(value || "").trim();
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

module.exports = {
  mapToElementor,
  buildElementorPage,
};
