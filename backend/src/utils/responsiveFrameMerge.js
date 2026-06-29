/**
 * Phase 7 v2: apply tablet/mobile flex_direction from sibling breakpoint frames
 * onto desktop-mapped Elementor containers (matched by layer name).
 */

const { parseLayout } = require("./layout");
const { readNodeBreakpoint } = require("./responsiveFrames");
const { hideWhenAbsentOnBreakpoint, countHideOverrides, countAlternateOnlyNodes } = require("./elementorResponsiveVisibility");

/**
 * @param {object} node
 * @returns {"row"|"column"|null}
 */
function readItemGap(node) {
  if (!node || typeof node !== "object") {
    return null;
  }
  const spacing = Number(node?.styles?.itemSpacing);
  if (Number.isFinite(spacing) && spacing >= 0) {
    return spacing;
  }
  const layout = parseLayout(node);
  const gap = Number(layout?.gap);
  if (Number.isFinite(gap) && gap >= 0) {
    return gap;
  }
  return null;
}

function readFlexDirection(node) {
  if (!node || typeof node !== "object") {
    return null;
  }
  const layout = parseLayout(node);
  if (layout.display === "flex" && (layout.direction === "row" || layout.direction === "column")) {
    return layout.direction;
  }
  const mode = String(node.layout || "").toLowerCase();
  if (mode === "horizontal") {
    return "row";
  }
  if (mode === "vertical") {
    return "column";
  }
  return null;
}

/**
 * Insert index among desktop-mapped siblings using sibling frame child order.
 */
function computeAlternateOnlyInsertAt(parentA, parentB, altChild) {
  const kidsA = Array.isArray(parentA?.children) ? parentA.children : [];
  const kidsB = Array.isArray(parentB?.children) ? parentB.children : [];
  const altName = String(altChild?.name || "").trim();
  const altIndex = kidsB.findIndex(
    (child) => child === altChild || (altName && String(child?.name || "").trim() === altName),
  );
  if (altIndex < 0) {
    return kidsA.length;
  }
  let insertAt = 0;
  for (let i = 0; i < altIndex; i += 1) {
    const name = String(kidsB[i]?.name || "").trim();
    if (name && kidsA.some((desk) => String(desk?.name || "").trim() === name)) {
      insertAt += 1;
    }
  }
  return insertAt;
}

function recordAlternateOnly(parentA, parentB, breakpoint, altChild, alternateOnlyByParentId) {
  const parentId = String(parentA?.id || "");
  if (!parentId) {
    return;
  }
  if (!alternateOnlyByParentId.has(parentId)) {
    alternateOnlyByParentId.set(parentId, { tablet: [], mobile: [] });
  }
  const bucket = alternateOnlyByParentId.get(parentId);
  const list = bucket[breakpoint];
  const name = String(altChild?.name || "").trim();
  if (name && list.some((entry) => String(entry?.name || entry?.node?.name || "").trim() === name)) {
    return;
  }
  list.push({
    node: altChild,
    name,
    insertAt: computeAlternateOnlyInsertAt(parentA, parentB, altChild),
  });
}

function markHiddenWhenMissingOnBreakpoint(overrides, deskChild, breakpoint) {
  const id = String(deskChild?.id || "");
  const name = String(deskChild?.name || "").trim();
  if (!id || !name) {
    return;
  }
  const prev = overrides.get(id) || {};
  Object.assign(prev, hideWhenAbsentOnBreakpoint(breakpoint));
  overrides.set(id, prev);
}

/**
 * @param {object} parentA
 * @param {object} parentB
 * @param {Map<string, object>} overrides
 * @param {"tablet"|"mobile"} breakpoint
 * @param {Map<string, { tablet: object[], mobile: object[] }>} alternateOnlyByParentId
 * @param {number} [depth] 0 = direct children of the mapped desktop/tablet pair; single-child index fallback only at this depth.
 */
function compareMatchedChildren(parentA, parentB, overrides, breakpoint, alternateOnlyByParentId, depth = 0) {
  const kidsA = Array.isArray(parentA?.children) ? parentA.children : [];
  const kidsB = Array.isArray(parentB?.children) ? parentB.children : [];
  const kidsBByName = new Map();
  for (const child of kidsB) {
    const key = String(child?.name || "").trim();
    if (key && !kidsBByName.has(key)) {
      kidsBByName.set(key, child);
    }
  }

  const flexKey = breakpoint === "tablet" ? "flex_direction_tablet" : "flex_direction_mobile";
  const gapKey = breakpoint === "tablet" ? "gap_tablet" : "gap_mobile";
  const deskNames = new Set();
  /** @type {object[]} */
  const deskUnmatchedByName = [];

  for (const deskChild of kidsA) {
    const name = String(deskChild?.name || "").trim();
    if (name) {
      deskNames.add(name);
    }
    const altChild = name ? kidsBByName.get(name) : null;
    if (!altChild) {
      if (name) {
        deskUnmatchedByName.push(deskChild);
      }
      continue;
    }

    const id = String(deskChild.id || "");
    if (!id) {
      continue;
    }

    const prev = overrides.get(id) || {};
    let touched = false;

    const deskDir = readFlexDirection(deskChild);
    const altDir = readFlexDirection(altChild);
    if (deskDir === "row" && altDir === "column") {
      prev[flexKey] = "column";
      touched = true;
    }

    const deskGap = readItemGap(deskChild);
    const altGap = readItemGap(altChild);
    if (altGap != null && (deskGap == null || Math.abs(deskGap - altGap) >= 2)) {
      prev[gapKey] = String(Math.round(altGap));
      touched = true;
    }

    if (touched) {
      overrides.set(id, prev);
    }

    if (Array.isArray(deskChild.children) && deskChild.children.length > 0) {
      compareMatchedChildren(deskChild, altChild, overrides, breakpoint, alternateOnlyByParentId, depth + 1);
    }
  }

  const altUnmatchedByName = [];
  for (const child of kidsB) {
    const name = String(child?.name || "").trim();
    if (name && !deskNames.has(name)) {
      altUnmatchedByName.push(child);
    }
  }

  if (depth === 0 && deskUnmatchedByName.length === 1 && altUnmatchedByName.length === 1) {
    const deskOnly = deskUnmatchedByName[0];
    const altOnly = altUnmatchedByName[0];
    const id = String(deskOnly?.id || "");
    if (id) {
      const prev = overrides.get(id) || {};
      let touched = false;
      const deskDir = readFlexDirection(deskOnly);
      const altDir = readFlexDirection(altOnly);
      if (deskDir === "row" && altDir === "column") {
        prev[flexKey] = "column";
        touched = true;
      }
      const deskGap = readItemGap(deskOnly);
      const altGap = readItemGap(altOnly);
      if (altGap != null && (deskGap == null || Math.abs(deskGap - altGap) >= 2)) {
        prev[gapKey] = String(Math.round(altGap));
        touched = true;
      }
      if (touched) {
        overrides.set(id, prev);
      }
    }
    if (Array.isArray(deskOnly?.children) && deskOnly.children.length > 0) {
      compareMatchedChildren(deskOnly, altOnly, overrides, breakpoint, alternateOnlyByParentId, depth + 1);
    }
  } else {
    for (const deskChild of deskUnmatchedByName) {
      markHiddenWhenMissingOnBreakpoint(overrides, deskChild, breakpoint);
    }
    for (const altChild of altUnmatchedByName) {
      recordAlternateOnly(parentA, parentB, breakpoint, altChild, alternateOnlyByParentId);
    }
  }

  compareSiblingWidthRatios(parentA, parentB, overrides, breakpoint, kidsA, kidsBByName);
}

function readChildBoundsWidth(child) {
  return Math.max(0, Number(child?.bounds?.width || child?.styles?.width || 0));
}

function normalizePercent(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
}

/**
 * When a desktop row's children use different width ratios than the sibling frame, set width_tablet / width_mobile.
 */
function compareSiblingWidthRatios(parentA, parentB, overrides, breakpoint, kidsA, kidsBByName) {
  if (readFlexDirection(parentA) !== "row" || kidsA.length < 2) {
    return;
  }

  const widthKey = breakpoint === "tablet" ? "width_tablet" : "width_mobile";
  const deskTotal = kidsA.reduce((sum, child) => sum + readChildBoundsWidth(child), 0);
  if (deskTotal <= 0) {
    return;
  }

  const matchedDesk = [];
  const matchedAlt = [];
  for (const deskChild of kidsA) {
    const name = String(deskChild?.name || "").trim();
    const altChild = name ? kidsBByName.get(name) : null;
    if (!altChild) {
      continue;
    }
    matchedDesk.push(deskChild);
    matchedAlt.push(altChild);
  }
  if (matchedDesk.length < 2) {
    return;
  }

  const altTotal = matchedAlt.reduce((sum, child) => sum + readChildBoundsWidth(child), 0);
  if (altTotal <= 0) {
    return;
  }

  for (let i = 0; i < matchedDesk.length; i += 1) {
    const deskChild = matchedDesk[i];
    const altChild = matchedAlt[i];
    const deskPct = (readChildBoundsWidth(deskChild) / deskTotal) * 100;
    const altPct = (readChildBoundsWidth(altChild) / altTotal) * 100;
    if (Math.abs(deskPct - altPct) < 4) {
      continue;
    }
    const id = String(deskChild.id || "");
    if (!id) {
      continue;
    }
    const prev = overrides.get(id) || {};
    prev[widthKey] = {
      unit: "%",
      size: normalizePercent(altPct),
      sizes: [],
    };
    overrides.set(id, prev);
  }
}

/**
 * @param {Map<string, object>} overrides
 * @returns {{ containers: number, gap: number, flexDirection: number, width: number, hide: number }}
 */
function summarizeResponsiveOverrides(overrides) {
  let containers = 0;
  let gap = 0;
  let flexDirection = 0;
  let width = 0;
  for (const patch of overrides.values()) {
    containers += 1;
    if (patch.gap_tablet != null || patch.gap_mobile != null) {
      gap += 1;
    }
    if (patch.flex_direction_tablet != null || patch.flex_direction_mobile != null) {
      flexDirection += 1;
    }
    if (patch.width_tablet != null || patch.width_mobile != null) {
      width += 1;
    }
  }
  return { containers, gap, flexDirection, width, hide: countHideOverrides(overrides) };
}

/**
 * @param {object} desktopRoot
 * @param {object[]} alternateRoots
 */
function pickAlternateRoot(desktopRoot, alternateRoots) {
  const alts = Array.isArray(alternateRoots) ? alternateRoots : [];
  if (alts.length === 0) {
    return null;
  }
  if (alts.length === 1) {
    return alts[0];
  }
  const deskName = String(desktopRoot?.name || "").trim().toLowerCase();
  const stripped = deskName.replace(/\bdesktop\b/gi, "").trim();
  if (stripped) {
    const match = alts.find((r) => String(r?.name || "").toLowerCase().includes(stripped));
    if (match) {
      return match;
    }
  }
  return alts[0];
}

/**
 * @param {object[]} primaryRoots Reconstructed desktop selection roots.
 * @param {{ tablet?: object[], mobile?: object[] }} alternateRootsByBreakpoint
 * @returns {{
 *   overrides: Map<string, object>,
 *   alternateOnlyByParentId: Map<string, { tablet: object[], mobile: object[] }>,
 * }}
 */
function buildResponsiveOverridesFromSiblingFrames(primaryRoots, alternateRootsByBreakpoint) {
  const overrides = new Map();
  const alternateOnlyByParentId = new Map();
  const roots = Array.isArray(primaryRoots) ? primaryRoots : [];

  for (const deskRoot of roots) {
    for (const breakpoint of ["tablet", "mobile"]) {
      const altRoots = alternateRootsByBreakpoint?.[breakpoint];
      const altRoot = pickAlternateRoot(deskRoot, altRoots);
      if (!altRoot) {
        continue;
      }
      compareMatchedChildren(deskRoot, altRoot, overrides, breakpoint, alternateOnlyByParentId, 0);
    }
  }

  return { overrides, alternateOnlyByParentId };
}

/**
 * @param {unknown[]} selection Full hydrated selection (all breakpoints).
 * @returns {{ tablet: object[], mobile: object[] }}
 */
function collectAlternateRootsByBreakpoint(selection) {
  const out = { tablet: [], mobile: [] };
  for (const node of Array.isArray(selection) ? selection : []) {
    const bp = readNodeBreakpoint(node);
    if (bp === "tablet") {
      out.tablet.push(node);
    } else if (bp === "mobile") {
      out.mobile.push(node);
    }
  }
  return out;
}

module.exports = {
  readFlexDirection,
  readItemGap,
  computeAlternateOnlyInsertAt,
  buildResponsiveOverridesFromSiblingFrames,
  collectAlternateRootsByBreakpoint,
  summarizeResponsiveOverrides,
  countAlternateOnlyNodes,
};
