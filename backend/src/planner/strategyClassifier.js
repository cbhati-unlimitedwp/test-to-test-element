/**
 * k-NN strategy classifier (Phase 8f). Predicts conversion strategy only.
 */

const fs = require("fs");
const path = require("path");
const { STRATEGIES } = require("./conversionPlanSchema");
const {
  FEATURE_NAMES,
  extractStrategyFeatureVector,
  extractStrategyFeatureVectorFromPlanSection,
} = require("./strategyFeatures");

const MODEL_VERSION = "1.1";
const DEFAULT_MODEL_PATH = path.resolve(__dirname, "../../dataset/classifier-model.json");
const DEFAULT_K = 5;
const MIN_EXAMPLES_TO_PREDICT = 5;

/**
 * @param {number[][]} vectors
 */
function computeNormalization(vectors) {
  const dim = vectors[0]?.length || FEATURE_NAMES.length;
  const mean = new Array(dim).fill(0);
  const std = new Array(dim).fill(0);

  for (const vector of vectors) {
    for (let i = 0; i < dim; i += 1) {
      mean[i] += vector[i] || 0;
    }
  }
  for (let i = 0; i < dim; i += 1) {
    mean[i] /= vectors.length;
  }

  for (const vector of vectors) {
    for (let i = 0; i < dim; i += 1) {
      const delta = (vector[i] || 0) - mean[i];
      std[i] += delta * delta;
    }
  }
  for (let i = 0; i < dim; i += 1) {
    std[i] = Math.sqrt(std[i] / vectors.length) || 1;
    if (std[i] < 1e-6) {
      std[i] = 1;
    }
  }

  return { mean, std };
}

/**
 * @param {number[]} vector
 * @param {{ mean: number[], std: number[] }} normalization
 */
function normalizeVector(vector, normalization) {
  return vector.map((value, index) => (value - normalization.mean[index]) / normalization.std[index]);
}

/**
 * @param {number[]} a
 * @param {number[]} b
 */
function euclideanDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const delta = (a[i] || 0) - (b[i] || 0);
    sum += delta * delta;
  }
  return Math.sqrt(sum);
}

/**
 * @param {object[]} examples
 * @param {{ k?: number }} [options]
 */
function trainStrategyClassifier(examples, options = {}) {
  const cleaned = (Array.isArray(examples) ? examples : []).filter(
    (row) =>
      row &&
      Array.isArray(row.features) &&
      row.features.length === FEATURE_NAMES.length &&
      STRATEGIES.includes(String(row.strategy || "")),
  );

  if (cleaned.length === 0) {
    throw new Error("No valid training examples for strategy classifier.");
  }

  const vectors = cleaned.map((row) => row.features);
  const normalization = computeNormalization(vectors);
  const k = Math.max(1, Math.min(Number(options.k) || DEFAULT_K, cleaned.length));

  return {
    version: MODEL_VERSION,
    type: "knn",
    k,
    featureNames: FEATURE_NAMES,
    exampleCount: cleaned.length,
    trainedAt: new Date().toISOString(),
    normalization,
    examples: cleaned.map((row) => ({
      features: normalizeVector(row.features, normalization),
      strategy: row.strategy,
      source: row.source || null,
    })),
  };
}

/**
 * @param {object} model
 * @param {number[]} featureVector
 */
function predictStrategy(model, featureVector) {
  if (!model || !Array.isArray(model.examples) || model.examples.length < MIN_EXAMPLES_TO_PREDICT) {
    return null;
  }

  if (!Array.isArray(featureVector) || featureVector.length !== FEATURE_NAMES.length) {
    return null;
  }

  const normalized = normalizeVector(featureVector, model.normalization);
  const k = Math.min(Number(model.k) || DEFAULT_K, model.examples.length);

  const ranked = model.examples
    .map((example) => ({
      strategy: example.strategy,
      distance: euclideanDistance(normalized, example.features),
      source: example.source,
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, k);

  const votes = new Map();
  for (const item of ranked) {
    const weight = 1 / (item.distance + 1e-6);
    votes.set(item.strategy, (votes.get(item.strategy) || 0) + weight);
  }

  let bestStrategy = "manual_review";
  let bestWeight = -1;
  for (const [strategy, weight] of votes.entries()) {
    if (weight > bestWeight) {
      bestStrategy = strategy;
      bestWeight = weight;
    }
  }

  const totalWeight = [...votes.values()].reduce((sum, value) => sum + value, 0);
  const confidence = totalWeight > 0 ? Math.round((bestWeight / totalWeight) * 1000) / 1000 : 0;

  return {
    strategy: bestStrategy,
    confidence,
    k,
    neighbors: ranked,
  };
}

/**
 * @param {object} ruleDecision
 * @param {object | null} prediction
 */
function mergeClassifierWithRules(ruleDecision, prediction) {
  if (!prediction || !STRATEGIES.includes(prediction.strategy)) {
    return ruleDecision;
  }

  if (prediction.strategy === ruleDecision.strategy) {
    return {
      ...ruleDecision,
      reason: `${ruleDecision.reason} Classifier agrees (${Math.round(prediction.confidence * 100)}%).`,
      classifier: prediction,
    };
  }

  const confidence = Number(prediction.confidence || 0);
  const canOverride =
    (ruleDecision.strategy === "manual_review" && confidence >= 0.55) ||
    (confidence >= 0.72 &&
      ["png_fallback", "svg_fallback", "hybrid"].includes(prediction.strategy) &&
      ruleDecision.strategy !== "manual_review");

  if (!canOverride) {
    return {
      ...ruleDecision,
      reason: `${ruleDecision.reason} Classifier suggested ${prediction.strategy} (${Math.round(confidence * 100)}%); rules kept.`,
      classifier: prediction,
    };
  }

  return {
    strategy: prediction.strategy,
    reason: `Classifier override (${Math.round(confidence * 100)}%): ${prediction.strategy}. Rules had ${ruleDecision.strategy}.`,
    preserveEditableChildIds: ruleDecision.preserveEditableChildIds,
    classifier: prediction,
  };
}

/**
 * @param {string} [modelPath]
 */
function loadStrategyClassifierModel(modelPath = DEFAULT_MODEL_PATH) {
  const resolved = modelPath || DEFAULT_MODEL_PATH;
  if (!fs.existsSync(resolved)) {
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(resolved, "utf8"));
    if (!raw || !Array.isArray(raw.examples)) {
      return null;
    }
    if (raw.version !== MODEL_VERSION) {
      return null;
    }
    if (
      Array.isArray(raw.featureNames) &&
      raw.featureNames.length !== FEATURE_NAMES.length
    ) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

/**
 * @param {object} model
 * @param {string} [modelPath]
 */
function saveStrategyClassifierModel(model, modelPath = DEFAULT_MODEL_PATH) {
  const resolved = modelPath || DEFAULT_MODEL_PATH;
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${JSON.stringify(model, null, 2)}\n`, "utf8");
  return resolved;
}

module.exports = {
  MODEL_VERSION,
  DEFAULT_MODEL_PATH,
  MIN_EXAMPLES_TO_PREDICT,
  trainStrategyClassifier,
  predictStrategy,
  mergeClassifierWithRules,
  loadStrategyClassifierModel,
  saveStrategyClassifierModel,
  extractStrategyFeatureVector,
  extractStrategyFeatureVectorFromPlanSection,
};
