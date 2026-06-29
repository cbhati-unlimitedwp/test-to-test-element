/**
 * Phase 6 v2: derive global color / typography tokens from exported Figma nodes.
 */

const MAX_COLORS = 24;
const MAX_TYPOGRAPHY = 16;

function normalizeColor(value) {
  if (value == null) {
    return null;
  }
  const raw = String(value).trim();
  if (!raw) {
    return null;
  }
  if (/^#[0-9a-f]{3,8}$/i.test(raw)) {
    return raw.toLowerCase();
  }
  if (/^rgba?\(/i.test(raw)) {
    return raw.replace(/\s+/g, "");
  }
  return null;
}

function typographyKey(styles) {
  const family = String(styles?.fontFamily || "").trim();
  const size = Number(styles?.fontSize);
  if (!family || !Number.isFinite(size) || size <= 0) {
    return null;
  }
  const weight = Number(styles?.fontWeight);
  const lineHeight = Number(styles?.lineHeight);
  return [
    family,
    Math.round(size * 100) / 100,
    Number.isFinite(weight) ? weight : "",
    Number.isFinite(lineHeight) ? Math.round(lineHeight * 100) / 100 : "",
  ].join("|");
}

/**
 * @param {object[]} nodes
 */
function collectDesignTokensFromNodes(nodes) {
  const colorMap = new Map();
  const typoMap = new Map();

  function walk(list) {
    for (const node of Array.isArray(list) ? list : []) {
      const styles = node?.styles && typeof node.styles === "object" ? node.styles : {};
      const textColor = normalizeColor(styles.textColor);
      if (textColor) {
        const entry = colorMap.get(textColor) || { hex: textColor, roles: new Set(), count: 0 };
        entry.roles.add("text");
        entry.count += 1;
        colorMap.set(textColor, entry);
      }
      const backgroundColor = normalizeColor(styles.backgroundColor);
      if (backgroundColor) {
        const entry = colorMap.get(backgroundColor) || { hex: backgroundColor, roles: new Set(), count: 0 };
        entry.roles.add("background");
        entry.count += 1;
        colorMap.set(backgroundColor, entry);
      }

      const key = typographyKey(styles);
      if (key) {
        const prev = typoMap.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          typoMap.set(key, {
            fontFamily: String(styles.fontFamily || "").trim(),
            fontSize: Number(styles.fontSize),
            fontWeight: Number.isFinite(Number(styles.fontWeight)) ? Number(styles.fontWeight) : undefined,
            lineHeight: Number.isFinite(Number(styles.lineHeight)) ? Number(styles.lineHeight) : undefined,
            count: 1,
          });
        }
      }

      walk(node.children);
    }
  }

  walk(nodes);

  const colors = [...colorMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_COLORS)
    .map((entry, index) => ({
      id: `color-${index + 1}`,
      hex: entry.hex,
      roles: [...entry.roles].sort(),
    }));

  const typography = [...typoMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_TYPOGRAPHY)
    .map((entry, index) => ({
      id: `type-${index + 1}`,
      fontFamily: entry.fontFamily,
      fontSize: entry.fontSize,
      ...(entry.fontWeight != null ? { fontWeight: entry.fontWeight } : {}),
      ...(entry.lineHeight != null ? { lineHeight: entry.lineHeight } : {}),
    }));

  return {
    version: "1.0",
    colors,
    typography,
  };
}

/**
 * @param {object | undefined} payloadTokens
 * @param {object} derived
 */
function mergeDesignTokens(payloadTokens, derived) {
  if (payloadTokens && typeof payloadTokens === "object" && !Array.isArray(payloadTokens)) {
    const colors = Array.isArray(payloadTokens.colors) ? payloadTokens.colors : [];
    const typography = Array.isArray(payloadTokens.typography) ? payloadTokens.typography : [];
    if (colors.length > 0 || typography.length > 0) {
      return {
        version: String(payloadTokens.version || "1.0"),
        source: "payload",
        colors: colors.slice(0, MAX_COLORS),
        typography: typography.slice(0, MAX_TYPOGRAPHY),
      };
    }
  }
  return {
    ...derived,
    source: "derived",
  };
}

function compactDesignTokensForMeta(tokens) {
  if (!tokens || typeof tokens !== "object") {
    return undefined;
  }
  return {
    version: String(tokens.version || "1.0"),
    source: tokens.source != null ? String(tokens.source) : undefined,
    colorCount: Array.isArray(tokens.colors) ? tokens.colors.length : 0,
    typographyCount: Array.isArray(tokens.typography) ? tokens.typography.length : 0,
    colors: Array.isArray(tokens.colors)
      ? tokens.colors.slice(0, 8).map((c) => ({
          id: c.id,
          hex: c.hex,
          roles: Array.isArray(c.roles) ? c.roles : undefined,
        }))
      : [],
    typography: Array.isArray(tokens.typography)
      ? tokens.typography.slice(0, 6).map((t) => ({
          id: t.id,
          fontFamily: t.fontFamily,
          fontSize: t.fontSize,
          fontWeight: t.fontWeight,
        }))
      : [],
  };
}

module.exports = {
  collectDesignTokensFromNodes,
  mergeDesignTokens,
  compactDesignTokensForMeta,
};
