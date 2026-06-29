/**
 * Elementor Advanced → Responsive visibility control values (Flexbox containers / widgets).
 * @see https://elementor.com/help/container-advanced-tab-settings/
 */

const HIDDEN = "hidden";
const VISIBLE = "";

/**
 * Desktop-mapped layer missing on a sibling breakpoint frame.
 * @param {"tablet"|"mobile"} breakpoint
 */
function hideWhenAbsentOnBreakpoint(breakpoint) {
  if (breakpoint === "tablet") {
    return { hide_tablet: HIDDEN };
  }
  return { hide_mobile: HIDDEN };
}

/**
 * Layer exists only on tablet/mobile sibling frames (injected duplicate).
 * @param {"tablet"|"mobile"|"tablet_mobile"} scope
 */
function visibilityForAlternateOnlyScope(scope) {
  if (scope === "tablet_mobile") {
    return { hide_desktop: HIDDEN, hide_tablet: VISIBLE, hide_mobile: VISIBLE };
  }
  if (scope === "tablet") {
    return { hide_desktop: HIDDEN, hide_tablet: VISIBLE, hide_mobile: HIDDEN };
  }
  return { hide_desktop: HIDDEN, hide_tablet: HIDDEN, hide_mobile: VISIBLE };
}

/**
 * @param {object} element
 * @param {"tablet"|"mobile"|"tablet_mobile"} scope
 */
function applyAlternateOnlyVisibility(element, scope) {
  if (!element || typeof element !== "object") {
    return element;
  }
  return {
    ...element,
    settings: {
      ...(element.settings || {}),
      ...visibilityForAlternateOnlyScope(scope),
    },
  };
}

/**
 * Keys merged from sibling-frame overrides onto Elementor settings.
 * @param {object} patch
 */
function pickResponsiveOverridePatch(patch) {
  if (!patch || typeof patch !== "object") {
    return {};
  }
  const out = {};
  const keys = [
    "flex_direction_tablet",
    "flex_direction_mobile",
    "gap_tablet",
    "gap_mobile",
    "width_tablet",
    "width_mobile",
    "hide_desktop",
    "hide_tablet",
    "hide_mobile",
  ];
  for (const key of keys) {
    if (patch[key] != null) {
      out[key] = patch[key];
    }
  }
  return out;
}

function countHideOverrides(overrides) {
  let hide = 0;
  for (const patch of overrides.values()) {
    if (patch.hide_tablet === HIDDEN || patch.hide_mobile === HIDDEN || patch.hide_desktop === HIDDEN) {
      hide += 1;
    }
  }
  return hide;
}

/**
 * @param {Map<string, { tablet?: object[], mobile?: object[] }>} alternateOnlyByParentId
 */
function readAlternateOnlyEntry(entry) {
  if (!entry || typeof entry !== "object") {
    return { node: entry, name: "", insertAt: 0 };
  }
  if (entry.node) {
    return {
      node: entry.node,
      name: String(entry.name || entry.node?.name || "").trim(),
      insertAt: Number(entry.insertAt || 0),
    };
  }
  return {
    node: entry,
    name: String(entry.name || "").trim(),
    insertAt: Number(entry.insertAt || 0),
  };
}

function countAlternateOnlyNodes(alternateOnlyByParentId) {
  let count = 0;
  for (const bucket of alternateOnlyByParentId.values()) {
    const names = new Set();
    for (const bp of ["tablet", "mobile"]) {
      for (const entry of bucket[bp] || []) {
        const { node, name } = readAlternateOnlyEntry(entry);
        const key = name || String(node?.id || "");
        if (key && !names.has(key)) {
          names.add(key);
          count += 1;
        }
      }
    }
  }
  return count;
}

/**
 * Merge tablet/mobile alternate-only entries for injection (dedupe by layer name).
 * @param {{ tablet?: object[], mobile?: object[] }} bucket
 */
function mergeAlternateOnlyInjectionPlan(bucket) {
  const byName = new Map();
  for (const bp of ["tablet", "mobile"]) {
    for (const entry of bucket[bp] || []) {
      const { node, name, insertAt } = readAlternateOnlyEntry(entry);
      const key = name || String(node?.id || "");
      if (!key) {
        continue;
      }
      const prev = byName.get(key);
      if (!prev) {
        byName.set(key, {
          node,
          insertAt,
          tablet: bp === "tablet",
          mobile: bp === "mobile",
        });
        continue;
      }
      prev.tablet = prev.tablet || bp === "tablet";
      prev.mobile = prev.mobile || bp === "mobile";
      prev.insertAt = Math.min(prev.insertAt, insertAt);
    }
  }
  return [...byName.values()].sort((a, b) => a.insertAt - b.insertAt);
}

module.exports = {
  HIDDEN,
  VISIBLE,
  hideWhenAbsentOnBreakpoint,
  visibilityForAlternateOnlyScope,
  applyAlternateOnlyVisibility,
  pickResponsiveOverridePatch,
  countHideOverrides,
  countAlternateOnlyNodes,
  readAlternateOnlyEntry,
  mergeAlternateOnlyInjectionPlan,
};
