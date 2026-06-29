const fs = require("fs");
const path = require("path");
const { redactPayloadForDataset } = require("./redactPayload");
const { enrichPayloadWithFigmaScreenshot } = require("./payloadScreenshot");
const { compareScreenshotBuffers, VISUAL_SCORE_THRESHOLD } = require("../qa/screenshotCompare");
const { fallbackAssetRefForSourceNodeId } = require("../planner/fallbackAssetRef");

const DATASET_ROOT = path.resolve(__dirname, "../../dataset");

/**
 * @param {string} slug
 * @returns {string}
 */
function sanitizeDatasetSlug(slug) {
  const cleaned = String(slug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 64) || "export";
}

/**
 * @param {object} payload
 * @returns {string | null}
 */
function resolveFigmaScreenshotBase64(payload) {
  if (payload?.figmaScreenshot?.base64) {
    return String(payload.figmaScreenshot.base64);
  }

  const root = Array.isArray(payload?.selection) ? payload.selection[0] : null;
  if (!root?.id || !payload?.assets || typeof payload.assets !== "object") {
    return null;
  }

  const ref = fallbackAssetRefForSourceNodeId(root.id);
  const asset = payload.assets[ref];
  return asset?.base64 ? String(asset.base64) : null;
}

/**
 * @param {object} payload
 * @returns {string | null}
 */
function resolveWordpressScreenshotBase64(payload) {
  if (payload?.wordpressScreenshot?.base64) {
    return String(payload.wordpressScreenshot.base64);
  }
  return null;
}

/**
 * @param {string} dir
 * @param {string} fileName
 * @param {string} base64
 */
function writePngBase64(dir, fileName, base64) {
  const normalized = String(base64).replace(/^data:image\/\w+;base64,/, "");
  fs.writeFileSync(path.join(dir, fileName), Buffer.from(normalized, "base64"));
}

/**
 * @param {string} dir
 * @param {string} fileName
 * @param {unknown} data
 */
function writeJson(dir, fileName, data) {
  fs.writeFileSync(path.join(dir, fileName), `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

/**
 * @param {string} dir
 */
function ensureHumanNotesTemplate(dir) {
  const notesPath = path.join(dir, "human-notes.json");
  if (fs.existsSync(notesPath)) {
    return;
  }
  writeJson(dir, "human-notes.json", {
    version: "1.0",
    notes: "",
    acceptanceStatus: "pending",
    reviewedAt: null,
  });
}

/**
 * @param {object} input
 * @returns {object}
 */
function saveConversionDataset(input) {
  const slug = sanitizeDatasetSlug(input?.datasetSlug || input?.slug);
  const datasetRoot =
    typeof input?.datasetRoot === "string" && input.datasetRoot ? input.datasetRoot : DATASET_ROOT;
  const dir = path.join(datasetRoot, slug);
  fs.mkdirSync(dir, { recursive: true });

  const payload = enrichPayloadWithFigmaScreenshot(
    input?.payload && typeof input.payload === "object" ? input.payload : {},
  );
  const filesWritten = [];

  writeJson(dir, "figma-payload.json", redactPayloadForDataset(payload));
  filesWritten.push("figma-payload.json");

  if (input?.conversionPlan) {
    writeJson(dir, "conversion-plan.json", input.conversionPlan);
    filesWritten.push("conversion-plan.json");
  }

  if (input?.elementorDocument) {
    writeJson(dir, "elementor-output.json", input.elementorDocument);
    filesWritten.push("elementor-output.json");
  }

  const figmaBase64 = resolveFigmaScreenshotBase64(payload);
  if (figmaBase64) {
    writePngBase64(dir, "figma-screenshot.png", figmaBase64);
    filesWritten.push("figma-screenshot.png");
  }

  const wpBase64 = resolveWordpressScreenshotBase64(payload);
  if (wpBase64) {
    writePngBase64(dir, "wordpress-screenshot.png", wpBase64);
    filesWritten.push("wordpress-screenshot.png");
  }

  let qualityScore = null;
  if (input?.qualityScore) {
    qualityScore = { ...input.qualityScore };
    if (input.sectionVisualQa) {
      qualityScore.sectionVisualQa = input.sectionVisualQa;
    }
    writeJson(dir, "quality-score.json", qualityScore);
    filesWritten.push("quality-score.json");
  } else if (figmaBase64 && wpBase64) {
    qualityScore = compareScreenshotBuffers(figmaBase64, wpBase64, {
      threshold: Number(input?.visualThreshold) || VISUAL_SCORE_THRESHOLD,
    });
    if (input.sectionVisualQa) {
      qualityScore.sectionVisualQa = input.sectionVisualQa;
    }
    writeJson(dir, "quality-score.json", qualityScore);
    filesWritten.push("quality-score.json");
  }

  if (input?.sectionVisualQa) {
    writeJson(dir, "section-visual-qa.json", input.sectionVisualQa);
    filesWritten.push("section-visual-qa.json");
  }

  ensureHumanNotesTemplate(dir);
  if (!filesWritten.includes("human-notes.json")) {
    filesWritten.push("human-notes.json");
  }

  const saved = {
    slug,
    directory: dir,
    filesWritten,
    qualityScore,
    hasFigmaScreenshot: Boolean(figmaBase64),
    hasWordpressScreenshot: Boolean(wpBase64),
  };

  // Phase A: best-effort memory indexing. The intelligence facade is safe to
  // call — it swallows errors and never blocks the save. We import lazily so a
  // missing intelligence folder (e.g. stripped builds) does not break datasets.
  try {
    // eslint-disable-next-line global-require
    const intelligence = require("../intelligence");
    const indexResult = intelligence.indexConversionRun(saved);
    if (indexResult?.indexed) {
      saved.memory = {
        indexed: true,
        recordIds: indexResult.recordIds || [indexResult.recordId],
      };
    } else if (indexResult?.reason) {
      saved.memory = { indexed: false, reason: indexResult.reason };
    }
  } catch (err) {
    // Never let intelligence break a save. The deterministic save above is
    // the source of truth.
    saved.memory = { indexed: false, reason: `intelligence-error: ${err.message}` };
  }

  return saved;
}

/**
 * Re-run visual QA for an existing dataset slug (both PNGs on disk).
 * @param {string} slug
 * @param {{ threshold?: number }} [options]
 */
function runDatasetVisualQa(slug, options = {}) {
  const safeSlug = sanitizeDatasetSlug(slug);
  const datasetRoot =
    typeof options?.datasetRoot === "string" && options.datasetRoot ? options.datasetRoot : DATASET_ROOT;
  const dir = path.join(datasetRoot, safeSlug);
  const figmaPath = path.join(dir, "figma-screenshot.png");
  const wpPath = path.join(dir, "wordpress-screenshot.png");

  if (!fs.existsSync(figmaPath)) {
    throw new Error(`Missing ${figmaPath}`);
  }
  if (!fs.existsSync(wpPath)) {
    throw new Error(`Missing ${wpPath}`);
  }

  const qualityScore = compareScreenshotBuffers(fs.readFileSync(figmaPath), fs.readFileSync(wpPath), {
    threshold: Number(options.threshold) || VISUAL_SCORE_THRESHOLD,
  });

  writeJson(dir, "quality-score.json", qualityScore);
  return {
    slug: safeSlug,
    directory: dir,
    qualityScore,
  };
}

module.exports = {
  DATASET_ROOT,
  sanitizeDatasetSlug,
  saveConversionDataset,
  runDatasetVisualQa,
  resolveFigmaScreenshotBase64,
  resolveWordpressScreenshotBase64,
};
