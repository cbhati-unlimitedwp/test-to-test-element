/**
 * Attach read-only retrieval telemetry to a conversion plan (Phase B).
 *
 * Runs after Elementor JSON exists so fingerprints include real widget
 * structure. Does NOT change strategy, widgets, or geometry.
 */

const { buildSectionFingerprint } = require("./sectionFingerprint");
const { retrieveSimilar, summarizeMatches } = require("./retriever");
const { fingerprintTerms } = require("./sparseScore");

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

function resolveElementorElement(doc, section) {
  if (!doc || !section) return null;
  const byId = section.elementorElementId
    ? findElementorElementById(doc, section.elementorElementId)
    : null;
  if (byId) return byId;
  // Fallback: first top-level container (single-root pages).
  const roots = doc.content || [];
  if (roots.length === 1 && roots[0]?.elType === "container") {
    return roots[0];
  }
  return null;
}

/**
 * @param {object} section
 * @param {object} elementorDocument
 * @param {object} [opts]
 * @returns {object|null}
 */
function buildSectionRetrieval(section, elementorDocument, opts = {}) {
  const element = resolveElementorElement(elementorDocument, section);
  if (!element) {
    return {
      topMatches: [],
      queryTerms: [],
      matchedTerms: [],
      storeRecordCount: 0,
      summary: summarizeMatches([]),
      reason: "no-elementor-element",
    };
  }

  const fingerprint = buildSectionFingerprint({ section, elementorElement: element });
  const queryTerms = fingerprintTerms(fingerprint);
  const result = retrieveSimilar(fingerprint, {
    k: opts.k,
    minSparse: opts.minSparse,
    requireSuccess: opts.requireSuccess,
    excludeRecordId: opts.excludeRecordId,
    storeDir: opts.storeDir,
  });

  const matchedTerms = [
    ...new Set(result.matches.flatMap((m) => m.matchedTerms || [])),
  ].sort();

  return {
    topMatches: result.matches,
    queryTerms,
    matchedTerms,
    storeRecordCount: result.storeRecordCount,
    storePath: result.storePath,
    summary: summarizeMatches(result.matches),
  };
}

/**
 * Walk plan sections (including nested children) and attach `.retrieval`.
 *
 * @param {object} plan
 * @param {object} elementorDocument
 * @param {object} [opts]
 * @returns {{ sectionsProcessed: number, sectionsWithMatches: number, storeRecordCount: number }}
 */
function attachRetrievalToPlan(plan, elementorDocument, opts = {}) {
  if (!plan || typeof plan !== "object") {
    return { sectionsProcessed: 0, sectionsWithMatches: 0, storeRecordCount: 0 };
  }

  let sectionsProcessed = 0;
  let sectionsWithMatches = 0;
  let storeRecordCount = 0;

  function walk(section) {
    if (!section || typeof section !== "object") return;
    sectionsProcessed += 1;
    const retrieval = buildSectionRetrieval(section, elementorDocument, opts);
    section.retrieval = retrieval;
    storeRecordCount = Math.max(storeRecordCount, Number(retrieval.storeRecordCount || 0));
    if (Array.isArray(retrieval.topMatches) && retrieval.topMatches.length > 0) {
      sectionsWithMatches += 1;
    }
    for (const child of section.children || []) {
      walk(child);
    }
  }

  for (const section of plan.sections || []) {
    walk(section);
  }

  plan.retrieval = {
    enabled: true,
    store: "json",
    readOnly: true,
    sectionsProcessed,
    sectionsWithMatches,
    storeRecordCount,
  };

  return { sectionsProcessed, sectionsWithMatches, storeRecordCount };
}

module.exports = {
  attachRetrievalToPlan,
  buildSectionRetrieval,
  findElementorElementById,
  resolveElementorElement,
};
