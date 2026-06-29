function validatePayloadSchema(payload) {
  const errors = [];
  const warnings = [];

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Payload must be an object.");
  }

  if (!Array.isArray(payload.selection) || payload.selection.length === 0) {
    throw new Error("Payload must include a non-empty selection array.");
  }

  if (payload.contractVersion != null && typeof payload.contractVersion !== "string") {
    errors.push("contractVersion must be a string when present");
  }

  if (payload.capabilities != null && !Array.isArray(payload.capabilities)) {
    errors.push("capabilities must be an array when present");
  }

  if (payload.plannerMode != null && typeof payload.plannerMode !== "string") {
    errors.push("plannerMode must be a string when present");
  }

  if (payload.assets != null && (typeof payload.assets !== "object" || Array.isArray(payload.assets))) {
    errors.push("assets must be an object map when present");
  }

  let nodeCount = 0;
  let maxDepth = 0;

  payload.selection.forEach((node, index) => {
    validateNode(node, `selection[${index}]`, 1, errors, (stats) => {
      nodeCount += 1;
      maxDepth = Math.max(maxDepth, stats.depth);
    });
  });

  if (errors.length > 0) {
    throw new Error(`Invalid payload: ${errors.join(" | ")}`);
  }

  if (payload.assets && typeof payload.assets === "object" && !Array.isArray(payload.assets)) {
    Object.entries(payload.assets).forEach(([assetRef, asset]) => {
      if (!asset || typeof asset !== "object") {
        errors.push(`assets.${assetRef} must be an object`);
        return;
      }
      if (typeof asset.base64 !== "string" || !asset.base64) {
        errors.push(`assets.${assetRef}.base64 is required`);
      }
      if (asset.format != null && typeof asset.format !== "string") {
        errors.push(`assets.${assetRef}.format must be a string when present`);
      }
    });
  }

  if (errors.length > 0) {
    throw new Error(`Invalid payload: ${errors.join(" | ")}`);
  }

  if (nodeCount > 2000) {
    warnings.push(`Large selection detected (${nodeCount} nodes).`);
  }

  if (maxDepth > 20) {
    warnings.push(`Deep node tree detected (depth ${maxDepth}).`);
  }

  return {
    nodeCount,
    maxDepth,
    warnings,
  };
}

function validateNode(node, path, depth, errors, onVisit) {
  onVisit({ depth });

  if (!node || typeof node !== "object" || Array.isArray(node)) {
    errors.push(`${path} must be an object`);
    return;
  }

  if (!node.id) {
    errors.push(`${path}.id is required`);
  }

  if (!node.name) {
    errors.push(`${path}.name is required`);
  }

  if (!node.type && !node.figmaType) {
    errors.push(`${path}.type or ${path}.figmaType is required`);
  }

  if (!node.bounds || typeof node.bounds !== "object") {
    errors.push(`${path}.bounds is required`);
  } else {
    validateNumber(node.bounds.x, `${path}.bounds.x`, errors);
    validateNumber(node.bounds.y, `${path}.bounds.y`, errors);
    validateNumber(node.bounds.width, `${path}.bounds.width`, errors);
    validateNumber(node.bounds.height, `${path}.bounds.height`, errors);
  }

  if (node.children != null) {
    if (!Array.isArray(node.children)) {
      errors.push(`${path}.children must be an array when present`);
      return;
    }

    node.children.forEach((child, index) => {
      validateNode(child, `${path}.children[${index}]`, depth + 1, errors, onVisit);
    });
  }
}

function validateNumber(value, path, errors) {
  if (typeof value !== "number" || Number.isNaN(value) || !Number.isFinite(value)) {
    errors.push(`${path} must be a finite number`);
  }
}

module.exports = {
  validatePayloadSchema,
};
