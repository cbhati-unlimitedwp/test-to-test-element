/**
 * JSONL-backed memory store.
 *
 * Local file under backend/intelligence-store/memory.jsonl. Append-only with
 * idempotent upsert by record id. No network, no daemon, zero dependencies.
 *
 * This is the Phase A default and the always-available fallback. Phase E may
 * add a sqlite-backed implementation behind the same interface.
 */

const fs = require("fs");
const path = require("path");

const { validateMemoryRecord } = require("./schema");

const DEFAULT_STORE_DIR = path.resolve(__dirname, "..", "..", "..", "intelligence-store");
const DEFAULT_STORE_FILE = "memory.jsonl";

function resolveStorePath(opts = {}) {
  const dir = typeof opts.storeDir === "string" && opts.storeDir ? opts.storeDir : DEFAULT_STORE_DIR;
  const file = typeof opts.storeFile === "string" && opts.storeFile ? opts.storeFile : DEFAULT_STORE_FILE;
  return { dir, full: path.join(dir, file) };
}

function readAll(opts = {}) {
  const { full } = resolveStorePath(opts);
  if (!fs.existsSync(full)) return [];
  const lines = fs.readFileSync(full, "utf8").split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line);
      out.push(parsed);
    } catch {
      // Skip corrupted lines instead of throwing; the converter is unaffected.
    }
  }
  return out;
}

/**
 * Deduplicate append-only JSONL by record id (latest line wins).
 *
 * @param {object} [opts]
 * @returns {object[]}
 */
function readLatest(opts = {}) {
  const records = readAll(opts);
  const latestById = new Map();
  for (const record of records) {
    if (record && typeof record.id === "string") {
      latestById.set(record.id, record);
    }
  }
  return [...latestById.values()];
}

/**
 * Idempotent upsert. The latest write wins for a given record id; older
 * entries with the same id are dropped on the next compaction. We keep the
 * file append-only at write time to stay fast and crash-safe.
 *
 * @param {object} record
 * @param {object} [opts]
 * @returns {{ stored: boolean, errors: string[], path: string }}
 */
function upsert(record, opts = {}) {
  const errors = validateMemoryRecord(record);
  if (errors.length) {
    return { stored: false, errors, path: resolveStorePath(opts).full };
  }
  const { dir, full } = resolveStorePath(opts);
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(full, `${JSON.stringify(record)}\n`, "utf8");
  return { stored: true, errors: [], path: full };
}

/**
 * Rewrite the file keeping only the latest occurrence of each id. Cheap; can
 * be called from a cron / manual script.
 *
 * @param {object} [opts]
 * @returns {{ before: number, after: number, path: string }}
 */
function compact(opts = {}) {
  const { dir, full } = resolveStorePath(opts);
  if (!fs.existsSync(full)) return { before: 0, after: 0, path: full };
  const records = readAll(opts);
  const latestById = new Map();
  for (const r of records) {
    if (r && typeof r.id === "string") latestById.set(r.id, r);
  }
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${full}.tmp`;
  const lines = [...latestById.values()].map((r) => `${JSON.stringify(r)}\n`).join("");
  fs.writeFileSync(tmp, lines, "utf8");
  fs.renameSync(tmp, full);
  return { before: records.length, after: latestById.size, path: full };
}

function clear(opts = {}) {
  const { full } = resolveStorePath(opts);
  if (fs.existsSync(full)) fs.unlinkSync(full);
}

module.exports = {
  DEFAULT_STORE_DIR,
  DEFAULT_STORE_FILE,
  resolveStorePath,
  readAll,
  readLatest,
  upsert,
  compact,
  clear,
};
