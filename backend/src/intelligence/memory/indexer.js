/**
 * Indexer: turn a `saveConversionDataset` result into `MemoryRecord`s and
 * append them to the local JSONL store.
 *
 * Hard contract:
 *   - Never throws. Failures must not break the save / publish flow.
 *   - No network.
 *   - One record per section in the conversion plan.
 */

const fs = require("fs");
const path = require("path");

const { makeRecordId, SCHEMA_VERSION, sha1 } = require("./schema");
const { upsert } = require("./jsonStore");
const { buildSectionFingerprint } = require("./fingerprint");
const { scoreQuality } = require("../feedback/qualityScorer");

function readJsonSafe(p) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function findElementorElementById(doc, id) {
  if (!doc || !id) return null;
  const stack = [...(doc.content || [])];
  while (stack.length) {
    const el = stack.pop();
    if (!el) continue;
    if (el.id === id) return el;
    if (Array.isArray(el.elements)) stack.push(...el.elements);
  }
  return null;
}

function findElementorElementBySourceNodeId(doc, sourceNodeId) {
  if (!doc || !sourceNodeId) return null;
  // The mapper emits an id derived from sha1(sourceNodeId); we can't easily
  // reverse, so fall through to first-root match when nothing better is found.
  // The conversion plan already stores `elementorElementId` for us; use that
  // first.
  const stack = [...(doc.content || [])];
  while (stack.length) {
    const el = stack.pop();
    if (!el) continue;
    if (el.settings && String(el.settings.sourceNodeId || "") === String(sourceNodeId)) return el;
    if (Array.isArray(el.elements)) stack.push(...el.elements);
  }
  return null;
}

function summarizeIrNode(node) {
  if (!node) return undefined;
  return {
    kind: node.kind || "region",
    childKinds: Array.isArray(node.children) ? node.children.map((c) => c.kind).filter(Boolean) : [],
    layout: {
      dir: node.layout?.flexDirection || null,
      mode: node.layout?.mode || "unknown",
    },
    bounds: {
      w: Math.round(Number(node.layout?.bounds?.width || 0)),
      h: Math.round(Number(node.layout?.bounds?.height || 0)),
    },
  };
}

function findIrRoot(ir, sourceNodeId) {
  if (!ir || !Array.isArray(ir.roots)) return null;
  for (const root of ir.roots) {
    if (root.id === sourceNodeId) return root;
  }
  return null;
}

/**
 * @param {object} saved   the result from saveConversionDataset()
 * @param {object} [opts]
 * @returns {{ indexed: boolean, recordId: string | null, recordIds?: string[], reason?: string }}
 */
function indexConversionRun(saved, opts = {}) {
  if (!saved || typeof saved !== "object") {
    return { indexed: false, recordId: null, reason: "no-saved-run" };
  }
  const dir = saved.directory;
  if (!dir || !fs.existsSync(dir)) {
    return { indexed: false, recordId: null, reason: "missing-directory" };
  }

  const plan = readJsonSafe(path.join(dir, "conversion-plan.json"));
  const doc = readJsonSafe(path.join(dir, "elementor-output.json"));
  const qs = readJsonSafe(path.join(dir, "quality-score.json"));
  const human = readJsonSafe(path.join(dir, "human-notes.json"));
  const ir = readJsonSafe(path.join(dir, "ir.json")); // optional

  if (!plan || !doc) {
    return { indexed: false, recordId: null, reason: "missing-plan-or-document" };
  }

  const sections = Array.isArray(plan.sections) ? plan.sections : [];
  if (sections.length === 0) {
    return { indexed: false, recordId: null, reason: "no-sections-in-plan" };
  }

  const recordIds = [];
  const errors = [];
  const datasetSlug = String(saved.slug || path.basename(dir));
  const datasetFolder = path.relative(path.resolve(__dirname, "..", "..", "..", "dataset"), dir) || datasetSlug;
  const createdAt = new Date().toISOString();

  // Quality scoring is per-section when section-visual-qa is present;
  // otherwise the page-level visual score is shared across all sections.
  const sectionScores = Array.isArray(qs?.sectionVisualQa?.sectionScores)
    ? qs.sectionVisualQa.sectionScores
    : [];
  const sectionScoreById = new Map();
  for (const s of sectionScores) {
    if (s?.sourceNodeId) sectionScoreById.set(String(s.sourceNodeId), s);
  }
  const pageVisual = Number(qs?.visualScore ?? qs?.details?.visualScore ?? NaN);
  const pageColor = Number(qs?.details?.colorScore ?? NaN);
  const pageStruct = Number(qs?.details?.structuralScore ?? NaN);

  for (const section of sections) {
    const sourceNodeId = String(section.sourceNodeId || "");
    if (!sourceNodeId) continue;

    const elementorElement =
      findElementorElementById(doc, section.elementorElementId) ||
      findElementorElementBySourceNodeId(doc, sourceNodeId);

    const fingerprint = buildSectionFingerprint({
      section,
      elementorElement,
    });

    const sectionScore = sectionScoreById.get(sourceNodeId);
    const visualScore = Number.isFinite(sectionScore?.visualScore)
      ? sectionScore.visualScore
      : Number.isFinite(pageVisual)
        ? pageVisual
        : null;
    const colorScore = Number.isFinite(sectionScore?.colorScore)
      ? sectionScore.colorScore
      : Number.isFinite(pageColor)
        ? pageColor
        : null;
    const structuralScore = Number.isFinite(sectionScore?.structuralScore)
      ? sectionScore.structuralScore
      : Number.isFinite(pageStruct)
        ? pageStruct
        : null;

    const quality = scoreQuality({
      qualityScore: { visualScore, details: { structuralScore, colorScore } },
      humanNotes: human || {},
    });

    const irVersion = String(ir?.irVersion || "1.0");
    const recordId = makeRecordId(datasetSlug, sourceNodeId, irVersion);

    const widgets = [];
    if (elementorElement) {
      const stack = [elementorElement];
      while (stack.length) {
        const el = stack.pop();
        if (el?.widgetType) widgets.push(el.widgetType);
        if (Array.isArray(el?.elements)) stack.push(...el.elements);
      }
    }

    const record = {
      schemaVersion: SCHEMA_VERSION,
      id: recordId,
      datasetSlug,
      sectionNodeId: sourceNodeId,
      irVersion,
      createdAt,
      fingerprint,
      irSummary: summarizeIrNode(findIrRoot(ir, sourceNodeId)) || {
        kind: "section",
        childKinds: [],
        layout: { dir: null, mode: "unknown" },
        bounds: { w: 0, h: 0 },
      },
      sectionType: String(section.sectionType || "generic"),
      strategy: String(section.strategy || "editable_elementor"),
      widgetPlan: {
        kind: String(section.sectionType || "generic"),
        widgets: [...new Set(widgets)].sort(),
      },
      visualScore: visualScore != null && Number.isFinite(visualScore) ? Number(visualScore) : null,
      colorScore: colorScore != null && Number.isFinite(colorScore) ? Number(colorScore) : null,
      structuralScore:
        structuralScore != null && Number.isFinite(structuralScore) ? Number(structuralScore) : null,
      needsReview: Boolean(sectionScore?.needsReview),
      success: quality.success,
      humanNotes: human?.notes ? String(human.notes).slice(0, 500) : undefined,
      pointers: {
        datasetFolder,
        elementorOutputId: elementorElement?.id || undefined,
        figmaPayloadSha: saved?.figmaPayloadSha || undefined,
      },
    };

    const res = upsert(record, opts);
    if (res.stored) {
      recordIds.push(recordId);
    } else {
      errors.push(...res.errors);
    }
  }

  if (recordIds.length === 0) {
    return { indexed: false, recordId: null, reason: errors[0] || "no-records-written" };
  }

  return { indexed: true, recordId: recordIds[0], recordIds };
}

module.exports = { indexConversionRun };
