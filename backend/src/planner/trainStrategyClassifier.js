const fs = require("fs");
const path = require("path");
const { DATASET_ROOT } = require("../dataset/saveConversionDataset");
const { reconstructSelection } = require("../pipeline/reconstructSelection");
const { figmaPayloadToIr } = require("../ir/figmaPayloadToIr");
const { scoreNodeComplexity } = require("./complexityScoring");
const { findNodeById, resolveSectionType } = require("./decisionPlanner");
const {
  trainStrategyClassifier,
  saveStrategyClassifierModel,
  DEFAULT_MODEL_PATH,
  extractStrategyFeatureVector,
  extractStrategyFeatureVectorFromPlanSection,
} = require("./strategyClassifier");

const FIXTURES_DIR = path.resolve(__dirname, "../../tests/fixtures");

/**
 * @param {string} dir
 * @returns {string[]}
 */
function listDatasetSlugs(dir) {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name);
}

/**
 * @param {string} slug
 * @param {string} datasetRoot
 */
function loadDatasetExampleRows(slug, datasetRoot) {
  const dir = path.join(datasetRoot, slug);
  const planPath = path.join(dir, "conversion-plan.json");
  if (!fs.existsSync(planPath)) {
    return [];
  }

  const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
  const payloadPath = path.join(dir, "figma-payload.json");
  const payload = fs.existsSync(payloadPath) ? JSON.parse(fs.readFileSync(payloadPath, "utf8")) : null;
  const qualityPath = path.join(dir, "quality-score.json");
  const qualityScore = fs.existsSync(qualityPath) ? JSON.parse(fs.readFileSync(qualityPath, "utf8")) : null;
  const visualScore = Number.isFinite(qualityScore?.visualScore) ? qualityScore.visualScore : undefined;

  const sectionQaPath = path.join(dir, "section-visual-qa.json");
  const sectionQaById = new Map();
  if (fs.existsSync(sectionQaPath)) {
    try {
      const sectionQa = JSON.parse(fs.readFileSync(sectionQaPath, "utf8"));
      for (const row of sectionQa.sectionScores || []) {
        sectionQaById.set(String(row.sourceNodeId || ""), row);
      }
    } catch {
      /* skip malformed section QA */
    }
  }

  let selection = null;
  let ir = null;
  if (payload?.selection) {
    const reconstructed = reconstructSelection(payload.selection);
    selection = reconstructed.selection;
    ir = figmaPayloadToIr(selection);
  }

  const irById = new Map();
  if (ir?.roots) {
    for (const root of ir.roots) {
      irById.set(String(root.id), root);
    }
  }

  const rows = [];
  for (const section of plan.sections || []) {
    const sourceNodeId = String(section.sourceNodeId || "");
    const figmaNode = selection ? findNodeById(selection, sourceNodeId) : null;
    const irNode = irById.get(sourceNodeId) || null;

    const sectionQaRow =
      section.visualQa ||
      sectionQaById.get(sourceNodeId) ||
      qualityScore?.sectionVisualQa?.sectionScores?.find((s) => String(s.sourceNodeId) === sourceNodeId) ||
      null;

    let features;
    if (figmaNode && irNode) {
      const complexity = scoreNodeComplexity(figmaNode);
      features = extractStrategyFeatureVector({
        irNode,
        complexity,
        responsiveDiagnostics: payload?.responsiveDiagnostics || {},
        sectionType: resolveSectionType(irNode),
        pageSectionType: section.pageSectionType,
        pageSectionConfidence: section.pageSectionConfidence,
        widgetPlan: section.widgetPlan,
        visualQa: sectionQaRow,
        visualScore,
        editableChildCount: Array.isArray(section.preserveEditableChildIds)
          ? section.preserveEditableChildIds.length
          : 0,
      });
    } else {
      features = extractStrategyFeatureVectorFromPlanSection({
        ...section,
        visualScore,
        visualQa: sectionQaRow,
      });
    }

    rows.push({
      features,
      strategy: String(section.strategy || ""),
      source: `dataset:${slug}`,
    });
  }

  return rows;
}

/**
 * @returns {object[]}
 */
function loadFixtureBootstrapExamples() {
  if (!fs.existsSync(FIXTURES_DIR)) {
    return [];
  }

  const files = fs
    .readdirSync(FIXTURES_DIR)
    .filter((name) => name.endsWith("-input.json"))
    .sort();

  const rows = [];
  for (const fileName of files) {
    const fixturePath = path.join(FIXTURES_DIR, fileName);
    const payload = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    const { selection } = reconstructSelection(payload.selection);
    const ir = figmaPayloadToIr(selection);

    for (const irNode of ir.roots || []) {
      const sourceNodeId = String(irNode.id || "");
      const figmaNode = findNodeById(selection, sourceNodeId);
      if (!figmaNode) {
        continue;
      }
      const complexity = scoreNodeComplexity(figmaNode);
      const { decideStrategyRules } = require("./decisionPlanner");
      const decision = decideStrategyRules({
        mode: "hybrid",
        irNode,
        figmaNode,
        complexity,
        responsiveDiagnostics: { mode: "single" },
      });

      rows.push({
        features: extractStrategyFeatureVector({
          irNode,
          complexity,
          responsiveDiagnostics: { mode: "single" },
          sectionType: resolveSectionType(irNode),
          editableChildCount: decision.preserveEditableChildIds.length,
        }),
        strategy: decision.strategy,
        source: `fixture:${fileName}`,
      });
    }
  }

  return rows;
}

/**
 * @param {{ datasetRoot?: string, includeFixtures?: boolean, modelPath?: string, k?: number }} [options]
 */
function trainAndSaveStrategyClassifier(options = {}) {
  const datasetRoot = options.datasetRoot || DATASET_ROOT;
  const includeFixtures = options.includeFixtures !== false;
  const examples = [];

  for (const slug of listDatasetSlugs(datasetRoot)) {
    examples.push(...loadDatasetExampleRows(slug, datasetRoot));
  }

  if (includeFixtures) {
    examples.push(...loadFixtureBootstrapExamples());
  }

  const model = trainStrategyClassifier(examples, { k: options.k });
  const savedPath = saveStrategyClassifierModel(model, options.modelPath || DEFAULT_MODEL_PATH);

  return {
    model,
    savedPath,
    exampleCount: examples.length,
    datasetSlugs: listDatasetSlugs(datasetRoot),
    fixtureBootstrap: includeFixtures,
  };
}

module.exports = {
  trainAndSaveStrategyClassifier,
  loadDatasetExampleRows,
  loadFixtureBootstrapExamples,
  listDatasetSlugs,
};
