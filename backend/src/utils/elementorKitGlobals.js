/**
 * Phase 6 v4: map Figma design tokens to Elementor Site Settings kit repeater rows.
 * Applied on WordPress import when `applyKitTokens` is true (see figma-elementor-importer).
 */

const MAX_KIT_COLORS = 12;
const MAX_KIT_TYPOGRAPHY = 8;

function slugKitId(raw, fallback) {
  const base = String(raw || fallback)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base ? `figma_${base}` : `figma_${fallback}`;
}

function sizeControl(px) {
  const size = Number(px);
  if (!Number.isFinite(size) || size <= 0) {
    return { unit: "px", size: 16, sizes: [] };
  }
  return { unit: "px", size: Math.round(size * 100) / 100, sizes: [] };
}

/**
 * @param {{ colors?: object[], typography?: object[] } | null | undefined} tokens
 * @returns {{ custom_colors: object[], custom_typography: object[] } | null}
 */
function buildKitGlobalsPatchFromDesignTokens(tokens) {
  if (!tokens || typeof tokens !== "object") {
    return null;
  }

  const colors = Array.isArray(tokens.colors) ? tokens.colors : [];
  const typography = Array.isArray(tokens.typography) ? tokens.typography : [];
  if (colors.length === 0 && typography.length === 0) {
    return null;
  }

  const custom_colors = colors.slice(0, MAX_KIT_COLORS).map((entry, index) => {
    const hex = String(entry?.hex || "").trim();
    if (!hex) {
      return null;
    }
    const tokenId = String(entry?.id || `color-${index + 1}`);
    return {
      _id: slugKitId(tokenId, `color_${index + 1}`),
      title: `Figma ${tokenId.replace(/-/g, " ")}`,
      color: hex,
    };
  }).filter(Boolean);

  const custom_typography = typography.slice(0, MAX_KIT_TYPOGRAPHY).map((entry, index) => {
    const family = String(entry?.fontFamily || "").trim();
    const fontSize = Number(entry?.fontSize);
    if (!family || !Number.isFinite(fontSize)) {
      return null;
    }
    const tokenId = String(entry?.id || `type-${index + 1}`);
    const row = {
      _id: slugKitId(tokenId, `type_${index + 1}`),
      title: `Figma ${tokenId.replace(/-/g, " ")}`,
      typography_typography: "custom",
      typography_font_family: family,
      typography_font_size: sizeControl(fontSize),
    };
    const weight = Number(entry?.fontWeight);
    if (Number.isFinite(weight)) {
      row.typography_font_weight = String(weight);
    }
    const lineHeight = Number(entry?.lineHeight);
    if (Number.isFinite(lineHeight) && lineHeight > 0) {
      row.typography_line_height = sizeControl(lineHeight);
    }
    return row;
  }).filter(Boolean);

  if (custom_colors.length === 0 && custom_typography.length === 0) {
    return null;
  }

  return {
    ...(custom_colors.length > 0 ? { custom_colors } : {}),
    ...(custom_typography.length > 0 ? { custom_typography } : {}),
  };
}

/**
 * @param {ReturnType<typeof buildKitGlobalsPatchFromDesignTokens>} patch
 */
function summarizeKitGlobalsPatch(patch) {
  if (!patch || typeof patch !== "object") {
    return undefined;
  }
  const colors = Array.isArray(patch.custom_colors) ? patch.custom_colors : [];
  const typography = Array.isArray(patch.custom_typography) ? patch.custom_typography : [];
  if (colors.length === 0 && typography.length === 0) {
    return undefined;
  }
  return {
    colorCount: colors.length,
    typographyCount: typography.length,
  };
}

function buildKitGlobalsWarnings(patch) {
  if (!patch) {
    return [];
  }
  const summary = summarizeKitGlobalsPatch(patch);
  if (!summary) {
    return [];
  }
  return [
    `Kit globals patch ready (${summary.colorCount} color(s), ${summary.typographyCount} type style(s)). Pass applyKitTokens:true on WordPress import to merge into Elementor Site Settings.`,
  ];
}

module.exports = {
  MAX_KIT_COLORS,
  MAX_KIT_TYPOGRAPHY,
  buildKitGlobalsPatchFromDesignTokens,
  summarizeKitGlobalsPatch,
  buildKitGlobalsWarnings,
};
