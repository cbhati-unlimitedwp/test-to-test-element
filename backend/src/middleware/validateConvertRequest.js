/**
 * Phase 7 — Route-level validation before expensive convert / WordPress work.
 */

/**
 * @param {unknown} body
 * @returns {{ ok: true, body: object } | { ok: false, status: number, errors: string[] }}
 */
function validateConvertBody(body) {
  const errors = [];

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, errors: ["Request body must be a JSON object."] };
  }

  if (body.selection !== undefined && !Array.isArray(body.selection)) {
    errors.push("selection must be an array when provided.");
  }

  if (Array.isArray(body.selection) && body.selection.length === 0) {
    errors.push("selection must contain at least one exported node.");
  }

  if (body.assets !== undefined && body.assets !== null && typeof body.assets !== "object") {
    errors.push("assets must be an object when provided.");
  }

  if (body.capabilities !== undefined && !Array.isArray(body.capabilities)) {
    errors.push("capabilities must be an array when provided.");
  }

  const contractVersion = body.contractVersion != null ? String(body.contractVersion) : null;
  if (contractVersion && !["1.0", "2.0"].includes(contractVersion)) {
    errors.push(`Unsupported contractVersion "${contractVersion}" (expected 1.0 or 2.0).`);
  }

  const wp = body.wordpress;
  if (wp !== undefined && wp !== null) {
    if (typeof wp !== "object" || Array.isArray(wp)) {
      errors.push("wordpress must be an object when provided.");
    } else if (wp.enabled === true) {
      if (!String(wp.siteUrl || "").trim()) {
        errors.push("wordpress.siteUrl is required when wordpress.enabled is true.");
      }
      if (!String(wp.username || "").trim()) {
        errors.push("wordpress.username is required when wordpress.enabled is true.");
      }
      if (!String(wp.applicationPassword || "").trim()) {
        errors.push("wordpress.applicationPassword is required when wordpress.enabled is true.");
      }
      const mode = wp.mode != null ? String(wp.mode) : "create";
      if (!["create", "update", "replace_section"].includes(mode)) {
        errors.push('wordpress.mode must be "create", "update", or "replace_section".');
      }
      if ((mode === "update" || mode === "replace_section") && !wp.pageId && !wp.pageSlug) {
        errors.push("wordpress.pageId or wordpress.pageSlug is required for update modes.");
      }
      if (mode === "replace_section" && !String(wp.replaceSectionSourceNodeId || "").trim()) {
        errors.push("wordpress.replaceSectionSourceNodeId is required for replace_section mode.");
      }
    }
  }

  if (body.saveDataset === true && !String(body.datasetSlug || "").trim()) {
    errors.push("datasetSlug is required when saveDataset is true.");
  }

  const assetStrategies = ["inline", "upload", "fallback_only", "skip_decorative"];
  const rawAsset = body.assetStrategy || body.export?.assetStrategy;
  if (rawAsset != null && !assetStrategies.includes(String(rawAsset).toLowerCase())) {
    errors.push(`assetStrategy must be one of: ${assetStrategies.join(", ")}.`);
  }

  const tokenStrategies = ["global", "page_only", "page-only", "preview", "skip"];
  const rawToken = body.tokenStrategy || body.export?.tokenStrategy;
  if (rawToken != null && !tokenStrategies.includes(String(rawToken).toLowerCase())) {
    errors.push(`tokenStrategy must be one of: global, page_only, preview, skip.`);
  }

  if (errors.length > 0) {
    return { ok: false, status: 400, errors };
  }

  return { ok: true, body };
}

/**
 * @returns {import('express').RequestHandler}
 */
function validateConvertRequest() {
  return (req, res, next) => {
    const result = validateConvertBody(req.body);
    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        error: "Invalid convert request.",
        validationErrors: result.errors,
      });
    }
    return next();
  };
}

module.exports = {
  validateConvertRequest,
  validateConvertBody,
};
