/**
 * MemoryRecord v1.0
 *
 * One record per *section* (root or stable block). A page becomes N records.
 *
 * The record is the unit of retrieval and the unit of feedback. It must be:
 *   - Deterministic: same input → same `id` → same record content.
 *   - Small: no raw payloads, no base64 images, no full IR trees.
 *   - Privacy-safe: text is already redacted by `dataset/redactPayload.js`
 *     before it reaches this layer.
 *
 * See docs/SMART_CONVERSION_ARCHITECTURE.md §8.
 */

const crypto = require("crypto");

const SCHEMA_VERSION = "1.0";

const VALID_STRATEGIES = new Set([
  "editable_elementor",
  "hybrid",
  "png_fallback",
  "svg_fallback",
  "manual_review",
]);

const VALID_SUCCESS = new Set(["pass", "fail", "unknown"]);

/**
 * @typedef {object} SectionFingerprint
 * @property {string[]} layoutSig
 * @property {string[]} typographySig
 * @property {string[]} elementSig
 * @property {string[]} semanticsSig
 * @property {string} geometryHash
 * @property {string} textHash
 */

/**
 * @typedef {object} MemoryRecord
 * @property {"1.0"} schemaVersion
 * @property {string} id
 * @property {string} datasetSlug
 * @property {string} sectionNodeId
 * @property {string} irVersion
 * @property {string} createdAt
 * @property {SectionFingerprint} fingerprint
 * @property {object} irSummary
 * @property {string} sectionType
 * @property {string} strategy
 * @property {{ kind: string, widgets: string[] }} widgetPlan
 * @property {number|null} visualScore
 * @property {number|null} colorScore
 * @property {number|null} structuralScore
 * @property {boolean} needsReview
 * @property {"pass"|"fail"|"unknown"} success
 * @property {number[]} [embedding]
 * @property {string} [humanNotes]
 * @property {string} [llmRationale]
 * @property {{ datasetFolder: string, elementorOutputId?: string, figmaPayloadSha?: string }} pointers
 */

function sha1(value) {
  return crypto.createHash("sha1").update(String(value)).digest("hex");
}

/**
 * Deterministic record id. Two runs that produce the same (slug, sectionId,
 * irVersion) will deduplicate naturally.
 *
 * @param {string} datasetSlug
 * @param {string} sectionNodeId
 * @param {string} irVersion
 * @returns {string}
 */
function makeRecordId(datasetSlug, sectionNodeId, irVersion) {
  return sha1(`${datasetSlug}|${sectionNodeId}|${irVersion}`).slice(0, 24);
}

/**
 * Lightweight runtime validator. Returns an array of error strings; empty
 * array means the record is shaped correctly.
 *
 * Use this instead of importing a third-party validation library — Phase A
 * stays dependency-free.
 *
 * @param {Partial<MemoryRecord>} record
 * @returns {string[]}
 */
function validateMemoryRecord(record) {
  const errors = [];
  if (!record || typeof record !== "object") {
    return ["record is not an object"];
  }
  if (record.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`schemaVersion must be "${SCHEMA_VERSION}"`);
  }
  for (const key of ["id", "datasetSlug", "sectionNodeId", "irVersion", "createdAt", "sectionType", "strategy"]) {
    if (typeof record[key] !== "string" || !record[key]) {
      errors.push(`${key} must be a non-empty string`);
    }
  }
  if (record.strategy && !VALID_STRATEGIES.has(record.strategy)) {
    errors.push(`strategy must be one of ${[...VALID_STRATEGIES].join(", ")}`);
  }
  if (record.success && !VALID_SUCCESS.has(record.success)) {
    errors.push(`success must be one of ${[...VALID_SUCCESS].join(", ")}`);
  }

  const fp = record.fingerprint;
  if (!fp || typeof fp !== "object") {
    errors.push("fingerprint is required");
  } else {
    for (const key of ["layoutSig", "typographySig", "elementSig", "semanticsSig"]) {
      if (!Array.isArray(fp[key])) errors.push(`fingerprint.${key} must be an array`);
    }
    for (const key of ["geometryHash", "textHash"]) {
      if (typeof fp[key] !== "string") errors.push(`fingerprint.${key} must be a string`);
    }
  }

  if (typeof record.needsReview !== "boolean") {
    errors.push("needsReview must be a boolean");
  }
  for (const key of ["visualScore", "colorScore", "structuralScore"]) {
    const v = record[key];
    if (v !== null && (typeof v !== "number" || !Number.isFinite(v))) {
      errors.push(`${key} must be a finite number or null`);
    }
  }

  const plan = record.widgetPlan;
  if (!plan || typeof plan !== "object" || typeof plan.kind !== "string" || !Array.isArray(plan.widgets)) {
    errors.push("widgetPlan must be { kind: string, widgets: string[] }");
  }

  const pointers = record.pointers;
  if (!pointers || typeof pointers !== "object" || typeof pointers.datasetFolder !== "string") {
    errors.push("pointers.datasetFolder is required");
  }

  return errors;
}

module.exports = {
  SCHEMA_VERSION,
  VALID_STRATEGIES,
  VALID_SUCCESS,
  makeRecordId,
  validateMemoryRecord,
  sha1,
};
