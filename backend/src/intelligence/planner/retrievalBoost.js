/**
 * Phase C: retrieval-boosted section classification (read-only memory, local).
 *
 * When the top two deterministic classifier scores are within TIE_GAP_RATIO,
 * we query the memory store and prefer the sectionType that successful prior
 * conversions agree on — only among the current candidate types.
 */

const { retrieveSimilar } = require("../retrieval/retriever");
const { buildIrSectionFingerprint } = require("../retrieval/irFingerprint");

/** Top-two scores within this relative gap are considered a tie. */
const TIE_GAP_RATIO = 0.1;

/** Minimum summed sparse score for a type to win the tie-break. */
const MIN_RETRIEVAL_SUPPORT = 0.12;

function envFlagOff(key) {
  return process.env[key] === "false";
}

function isRetrievalBoostEnabled() {
  if (process.env.INTELLIGENCE_DISABLE === "true") return false;
  if (envFlagOff("INTELLIGENCE_RETRIEVAL_BOOST")) return false;
  if (envFlagOff("INTELLIGENCE_RETRIEVAL")) return false;
  return true;
}

/**
 * @param {Array<{ sectionType: string, confidence: number }>} votes  sorted desc
 * @returns {boolean}
 */
function isClassifierTie(votes) {
  if (!Array.isArray(votes) || votes.length < 2) return false;
  const top = Number(votes[0]?.confidence || 0);
  const second = Number(votes[1]?.confidence || 0);
  if (top <= 0) return false;
  return (top - second) / top <= TIE_GAP_RATIO;
}

/**
 * Weight retrieval matches by sparseScore for types in the candidate set.
 *
 * @param {string[]} candidateTypes
 * @param {object[]} matches
 * @returns {{ winner: string|null, weights: Record<string, number>, matchCount: number }}
 */
function pickTypeFromRetrievalMatches(candidateTypes, matches) {
  const allowed = new Set(candidateTypes.filter(Boolean));
  const weights = {};
  let matchCount = 0;
  for (const m of matches || []) {
    const type = String(m.sectionType || "");
    if (!allowed.has(type)) continue;
    matchCount += 1;
    weights[type] = (weights[type] || 0) + Number(m.sparseScore || 0);
  }
  let winner = null;
  let best = MIN_RETRIEVAL_SUPPORT;
  for (const [type, w] of Object.entries(weights)) {
    if (w >= best) {
      best = w;
      winner = type;
    }
  }
  return { winner, weights, matchCount };
}

/**
 * @param {object} classification  output of classifySection (pre-boost)
 * @param {Array<{ sectionType: string, confidence: number, reason?: string }>} votes
 * @param {object} figmaNode
 * @param {object} irNode
 * @param {object} [pageContext]
 * @param {object} [opts]
 * @returns {object} classification (possibly updated)
 */
function applyRetrievalBoostToClassification(classification, votes, figmaNode, irNode, pageContext, opts = {}) {
  if (!isRetrievalBoostEnabled()) {
    return classification;
  }
  if (!classification || !isClassifierTie(votes)) {
    return classification;
  }

  const candidates = votes
    .slice(0, 3)
    .map((v) => v.sectionType)
    .filter(Boolean);
  if (candidates.length < 2) {
    return classification;
  }

  const fingerprint = buildIrSectionFingerprint({
    figmaNode,
    irNode,
    pageContext,
    candidateTypes: candidates,
  });

  const retrieval = retrieveSimilar(fingerprint, {
    k: opts.k || Number(process.env.INTELLIGENCE_RETRIEVAL_K) || 5,
    minSparse: opts.minSparse,
    requireSuccess: opts.requireSuccess !== false,
    storeDir: opts.storeDir,
  });

  const { winner: retrievalType, weights, matchCount } = pickTypeFromRetrievalMatches(
    candidates,
    retrieval.matches,
  );

  if (!retrievalType || retrievalType === classification.sectionType) {
    return {
      ...classification,
      retrievalBoost: {
        applied: false,
        tied: true,
        reason: matchCount === 0 ? "no-pass-matches" : "retrieval-agreed-with-winner",
        candidates,
        storeRecordCount: retrieval.storeRecordCount,
      },
    };
  }

  const priorWinner = classification.sectionType;
  const voteForType = votes.find((v) => v.sectionType === retrievalType);
  const topConf = Number(votes[0]?.confidence || 0);
  const boostedConfidence = Math.min(
    0.95,
    Math.max(Number(voteForType?.confidence || topConf), topConf) + 0.03,
  );

  return {
    ...classification,
    sectionType: retrievalType,
    confidence: Number(boostedConfidence.toFixed(3)),
    reason: `retrieval tie-break → ${retrievalType} (${matchCount} pass prior(s), support ${weights[retrievalType]?.toFixed(2)})`,
    retrievalBoost: {
      applied: true,
      tied: true,
      priorSectionType: priorWinner,
      retrievalSectionType: retrievalType,
      candidates,
      weights,
      matchCount,
      topMatches: retrieval.matches.slice(0, 3),
      storeRecordCount: retrieval.storeRecordCount,
    },
  };
}

module.exports = {
  TIE_GAP_RATIO,
  MIN_RETRIEVAL_SUPPORT,
  isRetrievalBoostEnabled,
  isClassifierTie,
  applyRetrievalBoostToClassification,
  pickTypeFromRetrievalMatches,
};
