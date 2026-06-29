/**
 * Centralized secret / PII redaction before persisting or snapshotting payloads.
 *
 * Modes:
 *   - dataset  — figma-payload.json in backend/dataset/*
 *   - snapshot — exports/latest-export*.json
 *   - log      — minimal redaction for structured logs
 */

const SECRET_FIELD_NAMES = new Set([
  "applicationpassword",
  "apikey",
  "api_key",
  "bearertoken",
  "bearer_token",
  "accesstoken",
  "access_token",
  "refreshtoken",
  "refresh_token",
  "authtoken",
  "auth_token",
  "token",
  "secret",
  "password",
]);

const REDACTED = "[REDACTED]";

/**
 * @param {string} url
 * @returns {string}
 */
function maskSiteUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) {
    return raw;
  }
  try {
    const parsed = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return `${parsed.protocol}//${parsed.hostname}${parsed.port && parsed.port !== "80" && parsed.port !== "443" ? `:${parsed.port}` : ""}/[REDACTED_PATH]`;
  } catch {
    return REDACTED;
  }
}

/**
 * @param {string} name
 * @returns {boolean}
 */
function isSecretFieldName(name) {
  const key = String(name || "").toLowerCase().replace(/[-_\s]/g, "");
  if (SECRET_FIELD_NAMES.has(key)) {
    return true;
  }
  return key.includes("password") || key.includes("secret") || (key.endsWith("token") && key !== "designtokens");
}

/**
 * @param {unknown} value
 * @param {string} key
 * @param {'dataset' | 'snapshot' | 'log'} mode
 * @returns {unknown}
 */
function redactValue(value, key, mode) {
  if (value == null) {
    return value;
  }

  const keyLower = String(key || "").toLowerCase();

  if (isSecretFieldName(key)) {
    return typeof value === "string" && value.length > 0 ? REDACTED : undefined;
  }

  if (mode !== "log" && keyLower === "username" && typeof value === "string" && value.length > 0) {
    return REDACTED;
  }

  if (keyLower === "siteurl" && typeof value === "string" && value.length > 0) {
    if (mode === "log") {
      return maskSiteUrl(value);
    }
    return maskSiteUrl(value);
  }

  return value;
}

/**
 * Deep-clone and redact secrets. Objects are walked recursively.
 *
 * @param {unknown} input
 * @param {{ mode?: 'dataset' | 'snapshot' | 'log' }} [options]
 * @returns {object}
 */
function redactPayloadSecrets(input, options = {}) {
  const mode = options.mode === "log" ? "log" : options.mode === "snapshot" ? "snapshot" : "dataset";

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }

  function walk(node, parentKey = "") {
    if (node == null || typeof node !== "object") {
      return node;
    }
    if (Array.isArray(node)) {
      return node.map((item) => walk(item, parentKey));
    }

    const out = {};
    for (const [key, value] of Object.entries(node)) {
      if (value != null && typeof value === "object") {
        out[key] = walk(value, key);
        continue;
      }
      out[key] = redactValue(value, key, mode);
    }
    return out;
  }

  return walk(JSON.parse(JSON.stringify(input)));
}

function redactPayloadForDataset(payload) {
  return redactPayloadSecrets(payload, { mode: "dataset" });
}

function redactPayloadForSnapshot(payload) {
  return redactPayloadSecrets(payload, { mode: "snapshot" });
}

function redactPayloadForLog(payload) {
  return redactPayloadSecrets(payload, { mode: "log" });
}

module.exports = {
  REDACTED,
  maskSiteUrl,
  redactPayloadForDataset,
  redactPayloadForSnapshot,
  redactPayloadForLog,
  redactPayloadSecrets,
  isSecretFieldName,
};
