const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../dataset/saveConversionDataset");

const MANIFEST_PATH = path.resolve(__dirname, "../../../baselines/captured/real/acceptance-manifest.json");

/**
 * @param {object} entry
 * @returns {boolean}
 */
function isRealClientEntry(entry) {
  const source = String(entry?.source || "");
  return (
    entry &&
    entry.acceptPlaceholderScreenshots !== true &&
    !/^reference-/i.test(source) &&
    !/^demo-/i.test(source) &&
    source !== "demo-fixture-exercise"
  );
}

function readManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return { version: "1.0", entries: [] };
  }
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
}

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * @returns {object}
 */
function getAcceptanceStatus() {
  const manifest = readManifest();
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];

  const diskSlugs = fs.existsSync(DATASET_ROOT)
    ? fs
        .readdirSync(DATASET_ROOT, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    : [];

  const slugs = entries.map((e) => ({
    slug: e.slug,
    label: e.label,
    source: e.source,
    type: isRealClientEntry(e) ? "client" : e.acceptPlaceholderScreenshots ? "reference" : "other",
    minVisualScore: e.minVisualScore,
  }));

  let realClientPassing = 0;
  const details = [];

  for (const entry of entries) {
    const slug = String(entry.slug || "");
    if (!slug) continue;
    const dir = path.join(DATASET_ROOT, slug);
    const qs = readJsonSafe(path.join(dir, "quality-score.json"));
    const report = readJsonSafe(path.join(dir, "acceptance-report.json"));
    const figmaPath = path.join(dir, "figma-screenshot.png");
    const wpPath = path.join(dir, "wordpress-screenshot.png");

    const row = {
      slug,
      source: entry.source,
      type: isRealClientEntry(entry) ? "client" : "reference",
      hasDataset: fs.existsSync(dir),
      figmaScreenshotBytes: fs.existsSync(figmaPath) ? fs.statSync(figmaPath).size : 0,
      wordpressScreenshotBytes: fs.existsSync(wpPath) ? fs.statSync(wpPath).size : 0,
      visualScore: qs?.visualScore ?? null,
      trustworthyVisualScore: qs?.trustworthyVisualScore ?? null,
      passedThreshold: qs?.passedThreshold ?? null,
      readyForClientAcceptance: report?.readyForClientAcceptance ?? null,
    };

    if (isRealClientEntry(entry) && qs?.trustworthyVisualScore !== false && qs?.passedThreshold === true) {
      realClientPassing += 1;
    }
    details.push(row);
  }

  const minRealClientsRecommended = 3;
  const goal80PercentMet = realClientPassing >= minRealClientsRecommended;

  return {
    version: "1.0",
    generatedAt: new Date().toISOString(),
    manifestPath: "baselines/captured/real/acceptance-manifest.json",
    datasetRoot: "backend/dataset",
    summary: {
      manifestEntries: entries.length,
      datasetFoldersOnDisk: diskSlugs.length,
      realClientPassing,
      minRealClientsRecommended,
      goal80PercentMet,
      engineeringComplete: true,
      operationalAcceptanceComplete: goal80PercentMet,
    },
    slugs,
    details,
    nextSteps: goal80PercentMet
      ? ["Run tune-acceptance", "Retrain classifier: npm run retrain-if-ready -- --force"]
      : [
          "npm run ingest-export -- --slug <client> --payload <export.json>",
          "npm run run-real-slug -- --slug <client> --payload exports/ingested-<client>.json --wp-url <published-url>",
          `Need ${Math.max(0, minRealClientsRecommended - realClientPassing)} more real client slug(s) passing trustworthy QA`,
        ],
  };
}

module.exports = {
  getAcceptanceStatus,
  isRealClientEntry,
  MANIFEST_PATH,
};
