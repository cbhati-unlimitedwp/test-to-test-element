function validateElementorDocumentSanity(document) {
  const errors = [];
  const warnings = [];

  if (!document || typeof document !== "object" || Array.isArray(document)) {
    return {
      errors: ["Elementor document must be an object."],
      warnings,
      stats: { nodeCount: 0, maxDepth: 0 },
    };
  }

  if (!Array.isArray(document.content)) {
    errors.push("document.content must be an array.");
    return {
      errors,
      warnings,
      stats: { nodeCount: 0, maxDepth: 0 },
    };
  }

  let nodeCount = 0;
  let maxDepth = 0;

  document.content.forEach((element, index) => {
    visitElement(element, `content[${index}]`, 1, errors, warnings, (stats) => {
      nodeCount += 1;
      maxDepth = Math.max(maxDepth, stats.depth);
    });
  });

  if (maxDepth > 30) {
    errors.push(`Element depth ${maxDepth} exceeds safe limit 30.`);
  }

  if (nodeCount > 5000) {
    warnings.push(`Very large Elementor tree (${nodeCount} elements).`);
  }

  return {
    errors,
    warnings,
    stats: {
      nodeCount,
      maxDepth,
    },
  };
}

function visitElement(element, path, depth, errors, warnings, onVisit) {
  onVisit({ depth });

  if (!element || typeof element !== "object" || Array.isArray(element)) {
    errors.push(`${path} must be an object`);
    return;
  }

  if (typeof element.id !== "string" || !element.id.trim()) {
    errors.push(`${path}.id is required`);
  }

  if (element.elType !== "container" && element.elType !== "widget") {
    errors.push(`${path}.elType must be "container" or "widget"`);
  }

  if (!element.settings || typeof element.settings !== "object" || Array.isArray(element.settings)) {
    errors.push(`${path}.settings must be an object`);
  } else {
    validateWidthSetting(element.settings.width, `${path}.settings.width`, errors, warnings);
    validateWidthSetting(element.settings.max_width, `${path}.settings.max_width`, errors, warnings);
  }

  if (!Array.isArray(element.elements)) {
    errors.push(`${path}.elements must be an array`);
    return;
  }

  element.elements.forEach((child, index) => {
    visitElement(child, `${path}.elements[${index}]`, depth + 1, errors, warnings, onVisit);
  });
}

function validateWidthSetting(widthSetting, path, errors, warnings) {
  if (!widthSetting || typeof widthSetting !== "object") {
    return;
  }

  if (widthSetting.unit !== "%" || typeof widthSetting.size !== "number") {
    return;
  }

  if (Number.isNaN(widthSetting.size) || !Number.isFinite(widthSetting.size)) {
    errors.push(`${path}.size must be a finite number`);
    return;
  }

  if (widthSetting.size < 0 || widthSetting.size > 100) {
    warnings.push(`${path}.size is out of % bounds (${widthSetting.size})`);
  }
}

module.exports = {
  validateElementorDocumentSanity,
};
