/**
 * Sparse similarity scoring for section fingerprints.
 *
 * Pure Jaccard over signature term sets — no embeddings, no network.
 */

/**
 * @param {string[]} terms
 * @returns {Set<string>}
 */
function termSet(terms) {
  if (!Array.isArray(terms)) return new Set();
  return new Set(terms.map((t) => String(t).trim()).filter(Boolean));
}

/**
 * Union of all fingerprint signature arrays into one term list.
 *
 * @param {object} fingerprint
 * @returns {string[]}
 */
function fingerprintTerms(fingerprint) {
  if (!fingerprint || typeof fingerprint !== "object") return [];
  const parts = [
    ...(Array.isArray(fingerprint.layoutSig) ? fingerprint.layoutSig : []),
    ...(Array.isArray(fingerprint.typographySig) ? fingerprint.typographySig : []),
    ...(Array.isArray(fingerprint.elementSig) ? fingerprint.elementSig : []),
    ...(Array.isArray(fingerprint.semanticsSig) ? fingerprint.semanticsSig : []),
  ];
  return [...new Set(parts.map((t) => String(t).trim()).filter(Boolean))];
}

/**
 * Jaccard similarity |A∩B| / |A∪B| in [0, 1].
 *
 * @param {string[]|Set<string>} a
 * @param {string[]|Set<string>} b
 * @returns {number}
 */
function jaccardSimilarity(a, b) {
  const setA = a instanceof Set ? a : termSet(a);
  const setB = b instanceof Set ? b : termSet(b);
  if (setA.size === 0 && setB.size === 0) return 0;
  let intersection = 0;
  for (const term of setA) {
    if (setB.has(term)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

/**
 * @param {string[]|Set<string>} queryTerms
 * @param {string[]|Set<string>} candidateTerms
 * @returns {{ sparseScore: number, matchedTerms: string[] }}
 */
function scoreSparseMatch(queryTerms, candidateTerms) {
  const query = queryTerms instanceof Set ? queryTerms : termSet(queryTerms);
  const candidate = candidateTerms instanceof Set ? candidateTerms : termSet(candidateTerms);
  const matchedTerms = [...query].filter((t) => candidate.has(t)).sort();
  return {
    sparseScore: jaccardSimilarity(query, candidate),
    matchedTerms,
  };
}

module.exports = {
  termSet,
  fingerprintTerms,
  jaccardSimilarity,
  scoreSparseMatch,
};
