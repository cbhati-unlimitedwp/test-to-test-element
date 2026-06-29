/** Phase 7: stable breakpoint ids aligned with backend `responsiveFrames.js`. */
export type ResponsiveBreakpointId = "desktop" | "tablet" | "mobile";

/**
 * Infers breakpoint from a top-level frame name (case-insensitive).
 * Convention: see docs/RESPONSIVE_EXPORT.md
 */
export function inferBreakpointFromFrameName(name: string): ResponsiveBreakpointId | null {
  const normalized = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");

  if (!normalized) {
    return null;
  }

  if (/\bdesktop\b/.test(normalized) || normalized === "dt" || normalized === "web" || normalized === "lg") {
    return "desktop";
  }
  if (/\btablet\b/.test(normalized) || normalized === "tab" || normalized === "ipad" || normalized === "md") {
    return "tablet";
  }
  if (/\bmobile\b/.test(normalized) || /\bphone\b/.test(normalized) || normalized === "mobi" || normalized === "sm") {
    return "mobile";
  }

  return null;
}
