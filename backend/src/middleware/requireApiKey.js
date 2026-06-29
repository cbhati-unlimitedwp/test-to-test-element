/**
 * Phase 7 — API key auth for privileged routes (/convert).
 *
 * When FIGMA_API_KEY is set, every protected request must send:
 *   X-API-Key: <key>
 * or
 *   Authorization: Bearer <key>
 *
 * When the env var is unset, auth is skipped (local dev only).
 */

/**
 * @param {import('express').Request} req
 * @returns {string | null}
 */
function extractApiKey(req) {
  const headerKey = String(req.headers["x-api-key"] || "").trim();
  if (headerKey) {
    return headerKey;
  }
  const auth = String(req.headers.authorization || "").trim();
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return null;
}

/**
 * @param {{ optional?: boolean }} [options]
 * @returns {import('express').RequestHandler}
 */
function requireApiKey(options = {}) {
  const configuredKey = String(process.env.FIGMA_API_KEY || "").trim();
  const optional = options.optional === true;

  return (req, res, next) => {
    if (!configuredKey) {
      if (!optional && process.env.NODE_ENV === "production") {
        return res.status(503).json({
          success: false,
          error: "Server misconfiguration: FIGMA_API_KEY is not set.",
        });
      }
      return next();
    }

    const provided = extractApiKey(req);
    if (!provided || provided !== configuredKey) {
      return res.status(401).json({
        success: false,
        error: "Unauthorized. Provide a valid X-API-Key or Authorization: Bearer token.",
      });
    }
    return next();
  };
}

module.exports = {
  requireApiKey,
  extractApiKey,
};
