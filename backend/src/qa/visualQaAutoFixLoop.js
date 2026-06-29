/**
 * Phase 5 — visual QA auto-fix loop: section scores → plan patches → re-map
 * Elementor JSON → optional WordPress re-import + re-screenshot.
 */

const {
  compareScreenshotBuffers,
  VISUAL_SCORE_THRESHOLD,
  isPlaceholderScreenshotSize,
} = require("./screenshotCompare");
const { compareSectionsVisualQa, attachSectionQaToPlan } = require("./sectionVisualQa");
const { applyAutoFixesToPlan } = require("./planAutoFix");
const { rebuildElementorDocument } = require("../services/figmaTransformService");
const { captureWordPressPageWithStatus } = require("../services/wpPageScreenshot");
const { uploadAssetsAndImport } = require("../services/wordpressService");
const { pngDimensionsFromBase64 } = require("../validators/exportReadiness");

const DEFAULT_MAX_ITERATIONS = 2;
const MIN_IMPROVEMENT = 0.02;

/**
 * @param {Buffer | string} figmaInput
 * @param {Buffer | string} wpInput
 * @param {number} threshold
 */
function comparePageScore(figmaInput, wpInput, threshold) {
  return compareScreenshotBuffers(figmaInput, wpInput, { threshold });
}

/**
 * @param {object} input
 * @returns {Promise<object>}
 */
async function runVisualQaAutoFixLoop(input) {
  const payload = input?.payload;
  const threshold = Number.isFinite(input?.threshold) ? input.threshold : VISUAL_SCORE_THRESHOLD;
  const maxIterations = Number.isFinite(input?.maxIterations)
    ? Math.max(1, Math.min(4, input.maxIterations))
    : DEFAULT_MAX_ITERATIONS;

  let conversionPlan = input?.conversionPlan;
  let elementorDocument = input?.elementorDocument;
  let figmaBuffer = toBuffer(input?.figmaScreenshot);
  let wpBuffer = toBuffer(input?.wordpressScreenshot);

  if (!figmaBuffer || !wpBuffer || !conversionPlan) {
    return {
      skipped: true,
      reason: "Missing figma/wordpress screenshots or conversion plan — auto-fix loop skipped.",
      conversionPlan,
      elementorDocument,
      qualityScore: input?.qualityScore || null,
      sectionVisualQa: null,
      iterations: 0,
    };
  }

  const selection = input?.selection || payload?.selection || [];
  let qualityScore = comparePageScore(figmaBuffer, wpBuffer, threshold);
  let sectionVisualQa = compareSectionsVisualQa(figmaBuffer, wpBuffer, conversionPlan, selection, {
    threshold,
  });

  attachSectionQaToPlan(conversionPlan, sectionVisualQa);

  const iterationLog = [];
  let iteration = 0;

  while (
    iteration < maxIterations &&
    qualityScore.trustworthyVisualScore &&
    !qualityScore.passedThreshold &&
    sectionVisualQa.failedSectionCount > 0
  ) {
    iteration += 1;
    const beforeScore = qualityScore.visualScore;

    const { plan: patchedPlan, fixesApplied } = applyAutoFixesToPlan(
      conversionPlan,
      sectionVisualQa,
      selection,
    );

    if (fixesApplied.length === 0) {
      iterationLog.push({
        iteration,
        action: "no_fixes",
        visualScore: beforeScore,
      });
      break;
    }

    conversionPlan = patchedPlan;

    const rebuilt = rebuildElementorDocument(payload, conversionPlan, {
      rasterSliceFallbackNodeIds: input?.rasterSliceFallbackNodeIds,
    });
    elementorDocument = rebuilt.elementorDocument;

    if (input?.wordpress?.enabled && input?.wordpress?.siteUrl) {
      try {
        const imported = await uploadAssetsAndImport({
          siteUrl: input.wordpress.siteUrl,
          username: input.wordpress.username,
          applicationPassword: input.wordpress.applicationPassword,
          pageTitle: input.wordpress.pageTitle,
          applyKitTokens: input.wordpress.applyKitTokens,
          postStatus: input.wordpress.postStatus,
          selection: input.mediaUploadSelection || selection,
          elementorDocument,
        });
        elementorDocument = imported.elementorDocument;
        const pageUrl = imported.page?.link;
        if (pageUrl) {
          const figmaSize =
            input?.figmaScreenshotSize || pngDimensionsFromBase64(figmaBuffer) || null;
          const capture = await captureWordPressPageWithStatus(pageUrl, { figmaScreenshotSize: figmaSize });
          if (capture.buffer) {
            wpBuffer = capture.buffer;
          }
        }
      } catch (err) {
        iterationLog.push({
          iteration,
          action: "wordpress_reimport_failed",
          error: err instanceof Error ? err.message : String(err),
        });
        break;
      }
    }

    qualityScore = comparePageScore(figmaBuffer, wpBuffer, threshold);
    sectionVisualQa = compareSectionsVisualQa(figmaBuffer, wpBuffer, conversionPlan, selection, {
      threshold,
    });
    attachSectionQaToPlan(conversionPlan, sectionVisualQa);

    iterationLog.push({
      iteration,
      fixesApplied: fixesApplied.length,
      visualScoreBefore: beforeScore,
      visualScoreAfter: qualityScore.visualScore,
      failedSections: sectionVisualQa.failedSectionCount,
    });

    if (qualityScore.visualScore - beforeScore < MIN_IMPROVEMENT) {
      break;
    }
    if (qualityScore.passedThreshold) {
      break;
    }
  }

  conversionPlan.visualQa = {
    ...(conversionPlan.visualQa || {}),
    autoFixLoop: {
      version: "1.0",
      maxIterations,
      iterationsRun: iteration,
      iterationLog,
      finalPageVisualScore: qualityScore.visualScore,
      passedThreshold: qualityScore.passedThreshold,
    },
  };

  return {
    skipped: false,
    conversionPlan,
    elementorDocument,
    qualityScore,
    sectionVisualQa,
    iterations: iteration,
    iterationLog,
  };
}

/**
 * @param {Buffer | string | null | undefined} input
 * @returns {Buffer | null}
 */
function toBuffer(input) {
  if (!input) return null;
  if (Buffer.isBuffer(input)) return input;
  if (typeof input === "string") {
    const normalized = input.replace(/^data:image\/\w+;base64,/, "");
    return Buffer.from(normalized, "base64");
  }
  return null;
}

/**
 * Whether auto-fix should run for this convert request.
 *
 * @param {object} body
 * @returns {boolean}
 */
function shouldRunAutoFixLoop(body) {
  if (!body || typeof body !== "object") return false;
  if (body.autoVisualQaFix === true || body.autoVisualQaFix === "true") return true;
  return process.env.FIGMA_AUTO_VISUAL_QA_FIX === "1";
}

const HYBRID_SAFETY_NET_THRESHOLD = 0.3;

/**
 * One-shot hybrid fallback when page visual QA is critically low.
 *
 * @param {object} input
 * @returns {Promise<object>}
 */
async function runHybridSafetyNet(input) {
  const payload = input?.payload;
  const conversionPlan = input?.conversionPlan;
  let elementorDocument = input?.elementorDocument;
  const figmaBuffer = toBuffer(input?.figmaScreenshot);
  const wpBuffer = toBuffer(input?.wordpressScreenshot);
  const threshold = Number.isFinite(input?.threshold) ? input.threshold : VISUAL_SCORE_THRESHOLD;

  if (!figmaBuffer || !wpBuffer || !conversionPlan) {
    return { skipped: true, reason: "missing inputs", conversionPlan, elementorDocument };
  }

  const qualityScore = comparePageScore(figmaBuffer, wpBuffer, threshold);
  if (!qualityScore.trustworthyVisualScore || qualityScore.visualScore >= HYBRID_SAFETY_NET_THRESHOLD) {
    return { skipped: true, reason: "score above safety-net threshold", conversionPlan, elementorDocument, qualityScore };
  }

  const selection = input?.selection || payload?.selection || [];
  let sectionVisualQa = compareSectionsVisualQa(figmaBuffer, wpBuffer, conversionPlan, selection, { threshold });
  const { plan: patchedPlan, fixesApplied } = applyAutoFixesToPlan(conversionPlan, sectionVisualQa, selection);
  const hybridFixes = fixesApplied.filter((f) => String(f.action || "").includes("hybrid"));
  if (hybridFixes.length === 0) {
    return { skipped: true, reason: "no hybrid fixes applied", conversionPlan, elementorDocument, qualityScore };
  }

  const rebuilt = rebuildElementorDocument(payload, patchedPlan, {
    rasterSliceFallbackNodeIds: input?.rasterSliceFallbackNodeIds,
  });
  elementorDocument = rebuilt.elementorDocument;

  let wpScreenshotBase64 = input?.wordpressScreenshot;
  let pageUrl = input?.pageUrl;
  if (input?.wordpress?.enabled && input?.wordpress?.siteUrl) {
    try {
      const imported = await uploadAssetsAndImport({
        siteUrl: input.wordpress.siteUrl,
        username: input.wordpress.username,
        applicationPassword: input.wordpress.applicationPassword,
        pageTitle: input.wordpress.pageTitle,
        applyKitTokens: input.wordpress.applyKitTokens,
        postStatus: input.wordpress.postStatus,
        selection: input.mediaUploadSelection || selection,
        elementorDocument,
        pageId: input.wordpress.pageId,
      });
      elementorDocument = imported.elementorDocument;
      pageUrl = imported.page?.link || pageUrl;
    } catch {
      /* keep prior document if re-import fails */
    }
  }
  if (pageUrl) {
    const capture = await captureWordPressPageWithStatus(String(pageUrl), {
      figmaScreenshotSize: input?.figmaScreenshotSize,
    });
    if (capture.buffer) {
      wpScreenshotBase64 = capture.buffer.toString("base64");
    }
  }

  const newWpBuffer = toBuffer(wpScreenshotBase64);
  const newQuality =
    newWpBuffer && figmaBuffer
      ? comparePageScore(figmaBuffer, newWpBuffer, threshold)
      : qualityScore;
  sectionVisualQa = compareSectionsVisualQa(figmaBuffer, newWpBuffer || wpBuffer, patchedPlan, selection, {
    threshold,
  });
  attachSectionQaToPlan(patchedPlan, sectionVisualQa);

  return {
    skipped: false,
    conversionPlan: patchedPlan,
    elementorDocument,
    qualityScore: newQuality,
    sectionVisualQa,
    fixesApplied: hybridFixes,
    wordpressScreenshot: wpScreenshotBase64,
  };
}

module.exports = {
  runVisualQaAutoFixLoop,
  runHybridSafetyNet,
  shouldRunAutoFixLoop,
  DEFAULT_MAX_ITERATIONS,
  MIN_IMPROVEMENT,
  HYBRID_SAFETY_NET_THRESHOLD,
};
