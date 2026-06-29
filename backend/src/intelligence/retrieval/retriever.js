/**
 * Sparse retrieval over the local memory store.
 *
 * Phase B: Jaccard-only. No embeddings, no network, no paid APIs.
 */

const { readLatest, resolveStorePath, DEFAULT_STORE_DIR } = require("../memory/jsonStore");
const { fingerprintTerms, scoreSparseMatch, termSet } = require("./sparseScore");

const DEFAULT_K = 5;
const DEFAULT_MIN_SCORE = 0.12;

function envNumber(key, fallback) {
  const raw = process.env[key];
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * @param {object} record
 * @param {number} sparseScore
 * @param {string[]} matchedTerms
 * @returns {object}
 */
function toMatchSummary(record, sparseScore, matchedTerms) {
  return {
    recordId: String(record.id || ""),
    datasetSlug: String(record.datasetSlug || ""),
    sectionNodeId: String(record.sectionNodeId || ""),
    sectionType: String(record.sectionType || "generic"),
    strategy: String(record.strategy || "editable_elementor"),
    visualScore: record.visualScore != null && Number.isFinite(Number(record.visualScore))
      ? Number(record.visualScore)
      : null,
    success: String(record.success || "unknown"),
    sparseScore: Math.round(sparseScore * 1000) / 1000,
    matchedTerms,
  };
}

/**
 * Retrieve structurally similar prior section conversions.
 *
 * @param {object} fingerprint  SectionFingerprint from buildSectionFingerprint
 * @param {object} [opts]
 * @param {number} [opts.k]
 * @param {number} [opts.minSparse]  minimum Jaccard score (0..1)
 * @param {boolean} [opts.requireSuccess]  only `success: pass` records
 * @param {string} [opts.excludeRecordId]  skip self when re-indexing
 * @param {string} [opts.storeDir]
 * @returns {{ matches: object[], queryTerms: string[], storeRecordCount: number, storePath: string, usedDense: false }}
 */
function retrieveSimilar(fingerprint, opts = {}) {
  const k = Math.max(1, Math.min(20, Number(opts.k) || envNumber("INTELLIGENCE_RETRIEVAL_K", DEFAULT_K)));
  const minSparse =
    Number(opts.minSparse) ||
    envNumber("INTELLIGENCE_RETRIEVAL_MIN_SCORE", DEFAULT_MIN_SCORE);
  const requireSuccess = Boolean(opts.requireSuccess);
  const excludeRecordId = opts.excludeRecordId ? String(opts.excludeRecordId) : null;

  const storeOpts = opts.storeDir ? { storeDir: opts.storeDir } : {};
  const { full: storePath } = resolveStorePath(storeOpts);
  const records = readLatest(storeOpts);
  const queryTerms = fingerprintTerms(fingerprint);
  const querySet = termSet(queryTerms);

  if (querySet.size === 0 || records.length === 0) {
    return {
      matches: [],
      queryTerms,
      storeRecordCount: records.length,
      storePath,
      usedDense: false,
    };
  }

  const scored = [];
  for (const record of records) {
    if (!record?.fingerprint) continue;
    if (excludeRecordId && record.id === excludeRecordId) continue;
    if (requireSuccess && record.success !== "pass") continue;

    const candidateTerms = fingerprintTerms(record.fingerprint);
    const { sparseScore, matchedTerms } = scoreSparseMatch(querySet, candidateTerms);
    if (sparseScore < minSparse) continue;

    scored.push({
      record,
      sparseScore,
      matchedTerms,
      blendedScore: sparseScore,
    });
  }

  scored.sort((a, b) => {
    if (b.sparseScore !== a.sparseScore) return b.sparseScore - a.sparseScore;
    const av = Number(a.record.visualScore || 0);
    const bv = Number(b.record.visualScore || 0);
    return bv - av;
  });

  const matches = scored.slice(0, k).map((row) =>
    toMatchSummary(row.record, row.sparseScore, row.matchedTerms),
  );

  return {
    matches,
    queryTerms,
    storeRecordCount: records.length,
    storePath,
    usedDense: false,
  };
}

/**
 * Aggregate retrieval signals for planner telemetry (read-only).
 *
 * @param {object[]} matches
 * @returns {{ dominantSectionType: string|null, dominantStrategy: string|null, passCount: number }}
 */
function summarizeMatches(matches) {
  if (!Array.isArray(matches) || matches.length === 0) {
    return { dominantSectionType: null, dominantStrategy: null, passCount: 0 };
  }
  const typeVotes = new Map();
  const strategyVotes = new Map();
  let passCount = 0;
  for (const m of matches) {
    if (m.success === "pass") passCount += 1;
    const w = Number(m.sparseScore || 0);
    typeVotes.set(m.sectionType, (typeVotes.get(m.sectionType) || 0) + w);
    strategyVotes.set(m.strategy, (strategyVotes.get(m.strategy) || 0) + w);
  }
  const dominant = (map) => {
    let best = null;
    let bestScore = -1;
    for (const [key, score] of map) {
      if (score > bestScore) {
        best = key;
        bestScore = score;
      }
    }
    return best;
  };
  return {
    dominantSectionType: dominant(typeVotes),
    dominantStrategy: dominant(strategyVotes),
    passCount,
  };
}

module.exports = {
  DEFAULT_K,
  DEFAULT_MIN_SCORE,
  DEFAULT_STORE_DIR,
  retrieveSimilar,
  summarizeMatches,
  toMatchSummary,
};
