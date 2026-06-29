const fs = require("fs");
const path = require("path");
const {
  convertSelectionToElementor,
  convertSelectionToElementorAsync,
} = require("../services/figmaTransformService");
const { uploadAssetsAndImport, patchFigmaImportPageMeta } = require("../services/wordpressService");
const { saveConversionDataset } = require("../dataset/saveConversionDataset");
const { captureWordPressPageWithStatus } = require("../services/wpPageScreenshot");
const { compactConversionPlanForMeta } = require("../planner/conversionPlanSchema");
const { validateExportReadiness, pngDimensionsFromBase64 } = require("../validators/exportReadiness");
const { buildAcceptanceReport } = require("../validators/acceptanceReport");
const {
  compareSectionsVisualQa,
  attachSectionQaToPlan,
} = require("../qa/sectionVisualQa");
const {
  runVisualQaAutoFixLoop,
  runHybridSafetyNet,
  shouldRunAutoFixLoop,
} = require("../qa/visualQaAutoFixLoop");
const { maybeRetrainClassifier } = require("../services/classifierAutoRetrain");
const { redactPayloadForSnapshot } = require("../dataset/redactPayload");
const { createRunId, finalizeRunRecord } = require("../services/conversionTelemetry");

async function convertDesign(req, res) {
  const runId = createRunId();
  const startedAt = Date.now();
  const timings = {};
  let result = null;
  let wordpress = null;
  let wordpressImport = null;
  let dataset = null;
  let sectionVisualQa = null;
  let autoFixLoop = null;
  let elementorDocument = null;
  let uploadedMediaIds = [];

  try {
    const convertStarted = Date.now();
    const exportReadiness = validateExportReadiness(req.body);
    result =
      process.env.INTELLIGENCE_LLM === "true"
        ? await convertSelectionToElementorAsync(req.body)
        : convertSelectionToElementor(req.body);
    timings.convertMs = Date.now() - convertStarted;
    if (result.diagnostics?.meta) {
      result.diagnostics.meta.exportReadiness = {
        ok: exportReadiness.ok,
        errors: exportReadiness.errors,
        warnings: exportReadiness.warnings,
        checks: exportReadiness.checks,
      };
    }
    if (!exportReadiness.ok && Array.isArray(result.diagnostics?.warnings)) {
      for (const err of exportReadiness.errors) {
        result.diagnostics.warnings.push(`Export readiness: ${err}`);
      }
    } else if (Array.isArray(result.diagnostics?.warnings)) {
      for (const warn of exportReadiness.warnings) {
        result.diagnostics.warnings.push(`Export readiness: ${warn}`);
      }
    }

    elementorDocument = result.elementorDocument;
    if (req.body.wordpress?.enabled) {
      const wpStarted = Date.now();
      const imported = await uploadAssetsAndImport({
        siteUrl: req.body.wordpress.siteUrl,
        username: req.body.wordpress.username,
        applicationPassword: req.body.wordpress.applicationPassword,
        pageTitle: req.body.wordpress.pageTitle,
        applyKitTokens:
          req.body.wordpress.applyKitTokens ??
          result.diagnostics?.meta?.applyKitGlobals ??
          true,
        postStatus: req.body.wordpress.postStatus,
        mode: req.body.wordpress.mode,
        pageId: req.body.wordpress.pageId,
        pageSlug: req.body.wordpress.pageSlug,
        replaceSectionSourceNodeId: req.body.wordpress.replaceSectionSourceNodeId,
        rollbackOnFailure: req.body.wordpress.rollbackOnFailure,
        assetStrategy: result.diagnostics?.meta?.assetStrategy,
        selection: result.mediaUploadSelection || result.resolvedSelection || req.body.selection,
        elementorDocument: result.elementorDocument,
      });
      timings.wordpressMs = Date.now() - wpStarted;

      wordpress = imported.page;
      wordpressImport = {
        mode: imported.mode,
        pageId: imported.pageId,
        uploadedMediaCount: imported.uploadedMediaIds?.length || 0,
      };
      uploadedMediaIds = imported.uploadedMediaIds || [];
      elementorDocument = imported.elementorDocument;
    }

    let wpScreenshotBase64 = null;
    let wpCaptureStatus = null;
    let wpCaptureWarning = null;
    const autoScreenshot =
      req.body.wordpress?.enabled &&
      (req.body.autoWordpressScreenshot === true || process.env.FIGMA_AUTO_WP_SCREENSHOT === "1");
    if (autoScreenshot && wordpress?.link) {
      // Match the WordPress capture viewport to the Figma frame width so the
      // visual QA compare is fair regardless of source design size
      // (375 mobile, 768 tablet, 1440/1920 desktop, etc.).
      const figmaScreenshotSize =
        (req.body.figmaScreenshot?.base64
          ? pngDimensionsFromBase64(req.body.figmaScreenshot.base64)
          : null) || result.diagnostics?.meta?.exportReadiness?.checks?.figmaScreenshotSize;
      // Phase F1: when global header/footer templates are in use the body
      // becomes Canvas → screenshot only the main content so the QA compare
      // doesn't see theme chrome on the WP side that doesn't exist in Figma.
      const captureMainOnly =
        Boolean(result.diagnostics?.globalTemplates?.headerFound) ||
        Boolean(result.diagnostics?.globalTemplates?.footerFound) ||
        process.env.FIGMA_WP_SCREENSHOT_MAIN_ONLY === "1";
      const captureResult = await captureWordPressPageWithStatus(String(wordpress.link), {
        figmaScreenshotSize,
        mainOnly: captureMainOnly,
      });
      wpCaptureStatus = captureResult.status;
      wpCaptureWarning = captureResult.warning;
      if (captureResult.buffer) {
        wpScreenshotBase64 = captureResult.buffer.toString("base64");
      }
      if (captureResult.warning && Array.isArray(result.diagnostics?.warnings)) {
        result.diagnostics.warnings.push(captureResult.warning);
      }
    }

    const figmaScreenshotBase64 =
      req.body.figmaScreenshot?.base64 ||
      result.diagnostics?.meta?.exportReadiness?.checks?.figmaScreenshotBase64 ||
      null;

    if (
      figmaScreenshotBase64 &&
      wpScreenshotBase64 &&
      result.diagnostics?.conversionPlan &&
      result.resolvedSelection
    ) {
      sectionVisualQa = compareSectionsVisualQa(
        Buffer.from(String(figmaScreenshotBase64).replace(/^data:image\/\w+;base64,/, ""), "base64"),
        Buffer.from(wpScreenshotBase64, "base64"),
        result.diagnostics.conversionPlan,
        result.resolvedSelection,
        { threshold: Number(req.body.visualThreshold) || undefined },
      );
      attachSectionQaToPlan(result.diagnostics.conversionPlan, sectionVisualQa);
      result.diagnostics.sectionVisualQa = sectionVisualQa;

      if (shouldRunAutoFixLoop(req.body)) {
        autoFixLoop = await runVisualQaAutoFixLoop({
          payload: req.body,
          conversionPlan: result.diagnostics.conversionPlan,
          elementorDocument,
          figmaScreenshot: figmaScreenshotBase64,
          wordpressScreenshot: wpScreenshotBase64,
          selection: result.resolvedSelection,
          mediaUploadSelection: result.mediaUploadSelection,
          threshold: Number(req.body.visualThreshold) || undefined,
          wordpress: req.body.wordpress?.enabled ? req.body.wordpress : null,
          figmaScreenshotSize:
            (figmaScreenshotBase64 ? pngDimensionsFromBase64(figmaScreenshotBase64) : null) ||
            result.diagnostics?.meta?.exportReadiness?.checks?.figmaScreenshotSize,
        });
        if (!autoFixLoop.skipped) {
          elementorDocument = autoFixLoop.elementorDocument;
          result.diagnostics.conversionPlan = autoFixLoop.conversionPlan;
          result.diagnostics.sectionVisualQa = autoFixLoop.sectionVisualQa;
          sectionVisualQa = autoFixLoop.sectionVisualQa;
          if (autoFixLoop.iterations > 0 && Array.isArray(result.diagnostics.warnings)) {
            result.diagnostics.warnings.push(
              `Visual QA auto-fix: ${autoFixLoop.iterations} iteration(s); page score ${autoFixLoop.qualityScore?.visualScore} (threshold ${autoFixLoop.qualityScore?.threshold}).`,
            );
          }
        } else if (autoFixLoop.reason && Array.isArray(result.diagnostics.warnings)) {
          result.diagnostics.warnings.push(autoFixLoop.reason);
        }
      }

      if (wordpress?.link && figmaScreenshotBase64 && wpScreenshotBase64) {
        const safetyNet = await runHybridSafetyNet({
          payload: req.body,
          conversionPlan: result.diagnostics.conversionPlan,
          elementorDocument,
          figmaScreenshot: figmaScreenshotBase64,
          wordpressScreenshot: wpScreenshotBase64,
          selection: result.resolvedSelection,
          mediaUploadSelection: result.mediaUploadSelection,
          threshold: Number(req.body.visualThreshold) || undefined,
          wordpress: req.body.wordpress?.enabled
            ? { ...req.body.wordpress, pageId: wordpress.pageId }
            : null,
          pageUrl: wordpress.link,
          figmaScreenshotSize:
            (figmaScreenshotBase64 ? pngDimensionsFromBase64(figmaScreenshotBase64) : null) ||
            result.diagnostics?.meta?.exportReadiness?.checks?.figmaScreenshotSize,
        });
        if (!safetyNet.skipped && safetyNet.elementorDocument) {
          elementorDocument = safetyNet.elementorDocument;
          result.diagnostics.conversionPlan = safetyNet.conversionPlan;
          result.diagnostics.sectionVisualQa = safetyNet.sectionVisualQa;
          sectionVisualQa = safetyNet.sectionVisualQa;
          if (safetyNet.wordpressScreenshot) {
            wpScreenshotBase64 = safetyNet.wordpressScreenshot;
          }
          if (Array.isArray(result.diagnostics.warnings)) {
            result.diagnostics.warnings.push(
              `Hybrid safety net: ${safetyNet.fixesApplied?.length || 0} section(s) after visual score ${safetyNet.qualityScore?.visualScore}.`,
            );
          }
        }
      }
    }

    if (shouldSaveDataset(req.body)) {
      const payloadForDataset = {
        ...req.body,
        ...(wpScreenshotBase64
          ? { wordpressScreenshot: { format: "png", base64: wpScreenshotBase64 } }
          : {}),
      };
      dataset = saveConversionDataset({
        datasetSlug: req.body.datasetSlug,
        payload: payloadForDataset,
        conversionPlan: result.diagnostics?.conversionPlan,
        elementorDocument,
        visualThreshold: req.body.visualThreshold,
        qualityScore: autoFixLoop?.qualityScore || undefined,
        sectionVisualQa: sectionVisualQa || undefined,
      });
      if (dataset.qualityScore && result.diagnostics) {
        result.diagnostics.qualityScore = dataset.qualityScore;
        if (Array.isArray(result.diagnostics.warnings) && !dataset.qualityScore.passedThreshold) {
          result.diagnostics.warnings.push(
            `Visual QA score ${dataset.qualityScore.visualScore} is below threshold ${dataset.qualityScore.threshold}.`,
          );
        }
        if (dataset.qualityScore.placeholderScreenshot) {
          result.diagnostics.warnings.push(
            "Visual QA used placeholder-sized screenshots — not valid client acceptance proof.",
          );
        }
      }

      if (result.diagnostics) {
        result.diagnostics.acceptanceReport = buildAcceptanceReport({
          slug: dataset.slug,
          payload: payloadForDataset,
          diagnostics: result.diagnostics,
          conversionPlan: result.diagnostics.conversionPlan,
          elementorDocument,
          qualityScore: dataset.qualityScore,
          sectionVisualQa: result.diagnostics.sectionVisualQa,
        });
        if (dataset.directory) {
          try {
            fs.writeFileSync(
              path.join(dataset.directory, "acceptance-report.json"),
              `${JSON.stringify(result.diagnostics.acceptanceReport, null, 2)}\n`,
              "utf8",
            );
          } catch {
            /* ignore */
          }
        }

        const retrainResult = maybeRetrainClassifier({
          slug: dataset.slug,
          acceptanceReport: result.diagnostics.acceptanceReport,
          qualityScore: dataset.qualityScore,
          datasetDirectory: dataset.directory,
        });
        result.diagnostics.classifierRetrain = retrainResult;
      }

      if (req.body.wordpress?.enabled && wordpress?.pageId) {
        const compactPlan = compactConversionPlanForMeta(result.diagnostics?.conversionPlan);
        const shouldPatchMeta =
          dataset?.qualityScore ||
          compactPlan ||
          result.diagnostics?.meta?.designMessiness;
        if (shouldPatchMeta) {
          try {
            await patchFigmaImportPageMeta({
              siteUrl: req.body.wordpress.siteUrl,
              username: req.body.wordpress.username,
              applicationPassword: req.body.wordpress.applicationPassword,
              pageId: wordpress.pageId,
              qualityScore: dataset?.qualityScore || undefined,
              conversionPlan: compactPlan || undefined,
              plannerMode: req.body.plannerMode || result.diagnostics?.conversionPlan?.mode,
              designMessiness: result.diagnostics?.meta?.designMessiness || undefined,
            });
          } catch {
            // Older WP plugin without meta route — ignore
          }
        }
      }
    }

    timings.totalMs = Date.now() - startedAt;
    const { runSummary } = finalizeRunRecord({
      runId,
      startedAt,
      req,
      success: true,
      result,
      wordpress: wordpressImport,
      dataset,
      qualityScore: dataset?.qualityScore || autoFixLoop?.qualityScore,
      sectionVisualQa,
      uploadedMediaIds,
      timings,
    });

    const responsePayload = {
      success: true,
      runId,
      runSummary,
      source: result.source,
      elementorDocument,
      manualReviewContract: result.diagnostics?.manualReviewContract || null,
      exportStrategies: {
        assetStrategy: result.diagnostics?.meta?.assetStrategy,
        tokenStrategy: result.diagnostics?.meta?.tokenStrategy,
        applyKitGlobals: result.diagnostics?.meta?.applyKitGlobals,
      },
      diagnostics: result.diagnostics,
      wordpress,
      wordpressImport,
      dataset,
      wordpressScreenshotCaptured: Boolean(wpScreenshotBase64),
      wordpressCapture: {
        attempted: Boolean(autoScreenshot && wordpress?.link),
        captured: Boolean(wpScreenshotBase64),
        httpStatus: wpCaptureStatus,
        warning: wpCaptureWarning,
      },
      sectionVisualQa: sectionVisualQa
        ? {
            pageVisualScore: sectionVisualQa.pageVisualScore,
            failedSectionCount: sectionVisualQa.failedSectionCount,
            sectionCount: sectionVisualQa.sectionCount,
          }
        : null,
      autoVisualQaFix: autoFixLoop
        ? {
            ran: !autoFixLoop.skipped,
            iterations: autoFixLoop.iterations,
            finalVisualScore: autoFixLoop.qualityScore?.visualScore,
          }
        : null,
    };

    writeExportSnapshot({
      requestPayload: req.body,
      responsePayload,
    });

    res.json(responsePayload);
  } catch (error) {
    timings.totalMs = Date.now() - startedAt;
    const { runSummary } = finalizeRunRecord({
      runId,
      startedAt,
      req,
      success: false,
      error: error?.message || String(error),
      result,
      wordpress: wordpressImport,
      dataset,
      qualityScore: dataset?.qualityScore,
      sectionVisualQa,
      uploadedMediaIds,
      wpRollback: error?.wpRollback,
      timings,
    });

    const classified = classifyConvertError(error);
    res.status(classified.status).json({
      success: false,
      runId,
      runSummary,
      error: classified.message,
      source: classified.source,
      wpRollback: error?.wpRollback || null,
      uploadedMediaIds: error?.uploadedMediaIds || uploadedMediaIds,
    });
  }
}

function shouldSaveDataset(body) {
  if (!body || typeof body !== "object") {
    return false;
  }
  if (body.saveDataset === true || body.saveDataset === "true") {
    return Boolean(String(body.datasetSlug || "").trim());
  }
  return false;
}

function writeExportSnapshot(payload) {
  const exportsDir = path.resolve(__dirname, "../../exports");
  if (!fs.existsSync(exportsDir)) {
    fs.mkdirSync(exportsDir, { recursive: true });
  }

  if (process.env.FIGMA_EXPORT_SNAPSHOTS_ENABLED === "0") {
    return;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const latestFile = path.join(exportsDir, "latest-export.json");
  const archiveFile = path.join(exportsDir, `export-${timestamp}.json`);
  const safePayload = {
    ...payload,
    requestPayload: redactPayloadForSnapshot(payload.requestPayload),
  };
  const content = JSON.stringify(safePayload, null, 2);

  const requestPayload = safePayload.requestPayload;
  if (requestPayload && Array.isArray(requestPayload.selection)) {
    const payloadOnlyFile = path.join(exportsDir, "latest-export-payload.json");
    fs.writeFileSync(payloadOnlyFile, `${JSON.stringify(requestPayload, null, 2)}\n`, "utf8");
  }

  fs.writeFileSync(latestFile, content, "utf8");

  if (process.env.FIGMA_EXPORT_ARCHIVE_ENABLED === "1") {
    fs.writeFileSync(archiveFile, content, "utf8");
    pruneArchivedSnapshots(exportsDir);
  }
}

function pruneArchivedSnapshots(exportsDir) {
  const maxFiles = Math.max(0, Number(process.env.FIGMA_EXPORT_ARCHIVE_MAX_FILES || 20));
  if (maxFiles === 0) {
    return;
  }

  const archiveFiles = fs
    .readdirSync(exportsDir)
    .filter((file) => /^export-.*\.json$/i.test(file))
    .map((file) => ({
      file,
      fullPath: path.join(exportsDir, file),
      mtimeMs: fs.statSync(path.join(exportsDir, file)).mtimeMs,
    }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const entry of archiveFiles.slice(maxFiles)) {
    try {
      fs.unlinkSync(entry.fullPath);
    } catch {
      /* ignore retention cleanup failures */
    }
  }
}

function classifyConvertError(error) {
  const message = error?.message || "Conversion failed";
  const responseStatus = Number(error?.response?.status || 0);
  const responseMessage =
    error?.response?.data?.error ||
    error?.response?.data?.message ||
    error?.response?.data?.code ||
    "";

  if (responseStatus === 401 || responseStatus === 403) {
    return {
      status: responseStatus,
      source: "wordpress",
      message: responseMessage ? `WordPress authentication failed: ${responseMessage}` : message,
    };
  }

  if (responseStatus >= 400 && responseStatus < 500) {
    return {
      status: 502,
      source: "wordpress",
      message: responseMessage ? `WordPress request failed: ${responseMessage}` : message,
    };
  }

  if (responseStatus >= 500) {
    return {
      status: 502,
      source: "wordpress",
      message: responseMessage ? `WordPress server error: ${responseMessage}` : message,
    };
  }

  if (
    /required|invalid|unsupported|payload|schema|elementor document|readiness/i.test(message)
  ) {
    return {
      status: 400,
      source: "conversion",
      message,
    };
  }

  return {
    status: 500,
    source: "conversion",
    message,
  };
}

module.exports = {
  convertDesign,
};
