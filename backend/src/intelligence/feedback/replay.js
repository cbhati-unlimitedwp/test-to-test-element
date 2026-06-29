/**
 * Replay: re-run a saved dataset payload through the *current* engine and
 * diff the output against the saved one.
 *
 * No network. Convert only — does not republish or capture a new screenshot.
 *
 * This is the primary gate for PRs that touch planner/* or mappers/*. The
 * goldset replay script feeds a list of dataset slugs through this function
 * and fails the run if any of them regress.
 */

const fs = require("fs");
const path = require("path");

const { convertSelectionToElementor } = require("../../services/figmaTransformService");

const DATASET_ROOT = path.resolve(__dirname, "..", "..", "..", "dataset");

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function countWidgets(doc) {
  const counts = {};
  const stack = [...(doc?.content || [])];
  while (stack.length) {
    const el = stack.pop();
    if (!el) continue;
    if (el.widgetType) counts[el.widgetType] = (counts[el.widgetType] || 0) + 1;
    if (Array.isArray(el.elements)) stack.push(...el.elements);
  }
  return counts;
}

function diffWidgetCounts(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const out = {};
  let totalDelta = 0;
  for (const key of keys) {
    const b = before[key] || 0;
    const a = after[key] || 0;
    if (b !== a) {
      out[key] = { before: b, after: a, delta: a - b };
      totalDelta += Math.abs(a - b);
    }
  }
  return { perWidget: out, totalAbsDelta: totalDelta };
}

function strategiesByNodeId(plan) {
  const out = {};
  for (const s of plan?.sections || []) {
    if (s?.sourceNodeId) out[String(s.sourceNodeId)] = s.strategy;
  }
  return out;
}

function diffStrategies(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changed = [];
  for (const k of keys) {
    if (before[k] !== after[k]) {
      changed.push({ sourceNodeId: k, before: before[k] || null, after: after[k] || null });
    }
  }
  return changed;
}

/**
 * Replay a single dataset slug.
 *
 * @param {string} slug
 * @param {object} [opts]
 * @returns {object}
 */
function replayDatasetSlug(slug, opts = {}) {
  const datasetRoot = opts.datasetRoot || DATASET_ROOT;
  const dir = path.join(datasetRoot, slug);
  if (!fs.existsSync(dir)) {
    return { slug, ok: false, reason: `missing dataset folder: ${dir}` };
  }
  const payloadPath = path.join(dir, "figma-payload.json");
  if (!fs.existsSync(payloadPath)) {
    return { slug, ok: false, reason: `missing figma-payload.json in ${dir}` };
  }

  const payload = readJson(payloadPath);

  let savedPlan = null;
  let savedDoc = null;
  try {
    savedPlan = readJson(path.join(dir, "conversion-plan.json"));
  } catch {
    /* optional */
  }
  try {
    savedDoc = readJson(path.join(dir, "elementor-output.json"));
  } catch {
    /* optional */
  }

  const result = convertSelectionToElementor(payload);
  const replayDoc = result.elementorDocument;
  const replayPlan = result.diagnostics?.conversionPlan || null;

  // Determinism canary: a second pass on the same payload must produce
  // byte-identical Elementor JSON.
  const second = convertSelectionToElementor(payload);
  const deterministic =
    JSON.stringify(second.elementorDocument) === JSON.stringify(replayDoc);

  const widgetDiff = diffWidgetCounts(countWidgets(savedDoc), countWidgets(replayDoc));
  const strategyDiff = diffStrategies(
    strategiesByNodeId(savedPlan || {}),
    strategiesByNodeId(replayPlan || {}),
  );

  return {
    slug,
    ok: true,
    deterministic,
    widgetDiff,
    strategyDiff,
    summary: {
      sectionsBefore: savedPlan?.sections?.length || 0,
      sectionsAfter: replayPlan?.sections?.length || 0,
      modeBefore: savedPlan?.mode || null,
      modeAfter: replayPlan?.mode || null,
    },
  };
}

/**
 * @param {string[]} slugs
 * @param {object} [opts]
 */
function replayMany(slugs, opts = {}) {
  const reports = [];
  for (const slug of slugs) {
    reports.push(replayDatasetSlug(slug, opts));
  }
  const regressions = reports.filter(
    (r) =>
      !r.ok ||
      r.deterministic === false ||
      r.widgetDiff?.totalAbsDelta > (opts.allowWidgetDelta ?? 0),
  );
  return {
    reports,
    regressions,
    pass: regressions.length === 0,
  };
}

module.exports = { replayDatasetSlug, replayMany };
