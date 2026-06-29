function figmaHexColorToRgba(colorHex) {
  if (!colorHex || typeof colorHex !== "string") {
    return "rgba(0,0,0,0.25)";
  }

  const h = colorHex.replace("#", "").trim();
  if (h.length === 8) {
    const r = Number.parseInt(h.slice(0, 2), 16);
    const g = Number.parseInt(h.slice(2, 4), 16);
    const b = Number.parseInt(h.slice(4, 6), 16);
    const a = Number.parseInt(h.slice(6, 8), 16) / 255;
    if ([r, g, b, a].some((n) => Number.isNaN(n))) {
      return "rgba(0,0,0,0.25)";
    }
    const alpha = Math.round(a * 10000) / 10000;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  if (h.length === 6) {
    const r = Number.parseInt(h.slice(0, 2), 16);
    const g = Number.parseInt(h.slice(2, 4), 16);
    const b = Number.parseInt(h.slice(4, 6), 16);
    if ([r, g, b].some((n) => Number.isNaN(n))) {
      return "rgba(0,0,0,0.25)";
    }
    return `rgba(${r},${g},${b},1)`;
  }

  return "rgba(0,0,0,0.25)";
}

function linkedBorderWidth(px) {
  const size = String(Math.round(Number(px)));
  return {
    unit: "px",
    top: size,
    right: size,
    bottom: size,
    left: size,
    isLinked: true,
  };
}

function isRenderableShadowEffect(effect) {
  if (!effect || effect.visible === false) {
    return false;
  }
  if (effect.type !== "DROP_SHADOW" && effect.type !== "INNER_SHADOW") {
    return false;
  }
  return (
    typeof effect.color === "string" && effect.offset && typeof effect.radius === "number"
  );
}

/**
 * All visible drop/inner shadows in Figma effect list order (for stacked CSS).
 * @param {unknown[]} effects
 * @returns {{ effect: object; inset: boolean }[]}
 */
function collectShadowEffects(effects) {
  if (!Array.isArray(effects)) {
    return [];
  }

  const out = [];
  for (const effect of effects) {
    if (!effect || effect.visible === false) {
      continue;
    }
    if (effect.type === "DROP_SHADOW" && isRenderableShadowEffect(effect)) {
      out.push({ effect, inset: false });
    } else if (effect.type === "INNER_SHADOW" && isRenderableShadowEffect(effect)) {
      out.push({ effect, inset: true });
    }
  }
  return out;
}

/**
 * Which shadow fills Elementor's single box-shadow control (editor + fallback).
 * Prefers the first drop shadow (legacy pickFirstShadowEffect behavior).
 * @param {{ effect: object; inset: boolean }[]} entries
 */
function pickPrimaryShadowEffectEntry(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return null;
  }
  const drop = entries.find((item) => !item.inset);
  return drop || entries[0];
}

function buildBoxShadowCssLayer(effect, inset) {
  const horizontal = Number(effect.offset?.x || 0);
  const vertical = Number(effect.offset?.y || 0);
  const blur = Math.max(0, Number(effect.radius || 0));
  const spread = Number.isFinite(Number(effect.spread)) ? Number(effect.spread) : 0;
  const color = figmaHexColorToRgba(effect.color);
  const insetPrefix = inset ? "inset " : "";
  return `${insetPrefix}${horizontal}px ${vertical}px ${blur}px ${spread}px ${color}`;
}

function buildCompositeBoxShadowCss(entries) {
  if (!Array.isArray(entries) || entries.length < 2) {
    return "";
  }
  return entries.map(({ effect, inset }) => buildBoxShadowCssLayer(effect, inset)).join(", ");
}

function buildBoxShadowSettings(groupName, effect, inset) {
  const horizontal = Number(effect.offset?.x || 0);
  const vertical = Number(effect.offset?.y || 0);
  const blur = Math.max(0, Number(effect.radius || 0));
  const spread = Number.isFinite(Number(effect.spread)) ? Number(effect.spread) : 0;
  const color = figmaHexColorToRgba(effect.color);

  return {
    [`${groupName}_box_shadow_type`]: "yes",
    [groupName]: {
      horizontal,
      vertical,
      blur,
      spread,
      color,
    },
    [`${groupName}_position`]: inset ? "inset" : " ",
  };
}

function buildBorderSettings(borderGroup, strokeWeight, strokeColor) {
  const w = Number(strokeWeight);
  if (!Number.isFinite(w) || w <= 0 || !strokeColor) {
    return {};
  }

  return {
    [`${borderGroup}_border`]: "solid",
    [`${borderGroup}_width`]: linkedBorderWidth(w),
    [`${borderGroup}_color`]: strokeColor,
  };
}

function findFirstVisibleStrokePaint(strokes) {
  if (!Array.isArray(strokes)) {
    return null;
  }
  return strokes.find((paint) => paint && paint.visible !== false) || null;
}

function formatGradientStopsCss(stops) {
  if (!Array.isArray(stops) || stops.length === 0) {
    return "";
  }
  return stops
    .map((stop) => {
      const pct = Math.round(Math.min(1, Math.max(0, Number(stop.position) || 0)) * 100);
      return `${figmaHexColorToRgba(stop.color)} ${pct}%`;
    })
    .join(", ");
}

function linearGradientAngleDegFromTransform(gradientTransform) {
  if (!Array.isArray(gradientTransform) || gradientTransform.length < 2) {
    return 90;
  }
  const a = Number(gradientTransform[0]?.[0] ?? 1);
  const d = Number(gradientTransform[1]?.[0] ?? 0);
  const rad = Math.atan2(d, a);
  return ((90 + (rad * 180) / Math.PI) % 360 + 360) % 360;
}

function buildBorderImageSourceFromStrokePaint(paint) {
  if (!paint || typeof paint !== "object") {
    return "";
  }
  const stopsCss = formatGradientStopsCss(paint.gradientStops);
  if (!stopsCss) {
    return "";
  }
  const type = String(paint.type || "").toUpperCase();
  if (type === "GRADIENT_LINEAR") {
    const deg = linearGradientAngleDegFromTransform(paint.gradientTransform);
    return `linear-gradient(${deg.toFixed(2)}deg, ${stopsCss})`;
  }
  if (type === "GRADIENT_RADIAL") {
    return `radial-gradient(ellipse at center, ${stopsCss})`;
  }
  if (type === "GRADIENT_ANGULAR" || type === "GRADIENT_DIAMOND") {
    const deg = linearGradientAngleDegFromTransform(paint.gradientTransform);
    return `linear-gradient(${deg.toFixed(2)}deg, ${stopsCss})`;
  }
  return "";
}

function buildFigmaGradientBorderVendorCss(weightPx, borderImageSourceCss) {
  const w = Math.max(1, Math.round(Number(weightPx)));
  return `border-width:${w}px;border-style:solid;border-color:transparent;border-image-source:${borderImageSourceCss};border-image-slice:1;border-image-width:1;border-image-outset:0;border-image-repeat:stretch;`;
}

function buildTransparentWidthBorder(borderGroup, strokeWeight) {
  const w = Number(strokeWeight);
  if (!Number.isFinite(w) || w <= 0) {
    return {};
  }
  return {
    [`${borderGroup}_border`]: "solid",
    [`${borderGroup}_width`]: linkedBorderWidth(w),
    [`${borderGroup}_color`]: "#00000000",
  };
}

/**
 * Prefers raw.paint.strokes (gradients + solids); falls back to styles.strokes hex list.
 * @param {object} node
 * @param {string} borderGroup
 */
function resolveStrokeBorder(node, borderGroup) {
  const w = Number(node?.styles?.strokeWeight);
  if (!Number.isFinite(w) || w <= 0) {
    return {};
  }

  const rawFirst = findFirstVisibleStrokePaint(node?.raw?.paint?.strokes);
  const rawType = rawFirst ? String(rawFirst.type || "").toUpperCase() : "";
  if (rawFirst && rawType === "SOLID" && rawFirst.color) {
    return buildBorderSettings(borderGroup, w, rawFirst.color);
  }

  if (
    rawFirst &&
    (rawType === "GRADIENT_LINEAR" ||
      rawType === "GRADIENT_RADIAL" ||
      rawType === "GRADIENT_ANGULAR" ||
      rawType === "GRADIENT_DIAMOND")
  ) {
    const imageSource = buildBorderImageSourceFromStrokePaint(rawFirst);
    if (!imageSource) {
      const strokeColor = Array.isArray(node?.styles?.strokes) ? node.styles.strokes[0] : null;
      return buildBorderSettings(borderGroup, w, strokeColor);
    }
    return {
      ...buildTransparentWidthBorder(borderGroup, w),
      figma_gradient_border_css: buildFigmaGradientBorderVendorCss(w, imageSource),
    };
  }

  const strokeColor = Array.isArray(node?.styles?.strokes) ? node.styles.strokes[0] : null;
  return buildBorderSettings(borderGroup, w, strokeColor);
}

/**
 * @param {object} node - mapped tree node
 * @param {{ boxShadowGroup?: string; borderGroup?: string }} options
 */
function resolveElementorShadowAndBorder(node, options = {}) {
  const boxShadowGroup = options.boxShadowGroup || "box_shadow";
  const borderGroup = options.borderGroup || "border";
  const out = {};

  const shadowEntries = collectShadowEffects(node?.raw?.paint?.effects);
  if (shadowEntries.length === 1) {
    const only = shadowEntries[0];
    Object.assign(out, buildBoxShadowSettings(boxShadowGroup, only.effect, only.inset));
  } else if (shadowEntries.length > 1) {
    const composite = buildCompositeBoxShadowCss(shadowEntries);
    if (composite) {
      out.figma_shadow_stack_css = composite;
    }
    const primary = pickPrimaryShadowEffectEntry(shadowEntries);
    if (primary) {
      Object.assign(out, buildBoxShadowSettings(boxShadowGroup, primary.effect, primary.inset));
    }
  }

  Object.assign(out, resolveStrokeBorder(node, borderGroup));

  return out;
}

module.exports = {
  resolveElementorShadowAndBorder,
  figmaHexColorToRgba,
  collectShadowEffects,
  buildCompositeBoxShadowCss,
  pickPrimaryShadowEffectEntry,
  buildBorderImageSourceFromStrokePaint,
  buildFigmaGradientBorderVendorCss,
  resolveStrokeBorder,
};
