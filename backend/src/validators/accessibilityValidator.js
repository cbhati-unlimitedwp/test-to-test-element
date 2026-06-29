/**
 * Phase 4.5 — Accessibility validator.
 *
 * Walks the generated Elementor document and the source IR / conversion plan
 * to surface common accessibility issues *before* the page lands in WordPress:
 *
 *   - image / video widgets without an `alt` attribute
 *   - heading levels jumping more than one step (h1 → h3, etc.)
 *   - multiple h1 widgets on a single page
 *   - links / buttons that contain no accessible text (visual icon-only)
 *   - form / nav containers without an `aria-label` or visible heading sibling
 *   - contrast hints based on raw Figma paint pairs (best-effort, IR-driven)
 *
 * The validator is intentionally read-only: it only produces a report. The
 * acceptance report consumes the result for client-facing readiness checks.
 */

const SEVERITY = Object.freeze({
  ERROR: "error",
  WARNING: "warning",
  INFO: "info",
});

const HEADING_LEVELS = ["h1", "h2", "h3", "h4", "h5", "h6"];

/**
 * @param {object} element
 * @returns {boolean}
 */
function isImageWidget(element) {
  return element?.elType === "widget" && (element.widgetType === "image" || element.widgetType === "video");
}

/**
 * @param {object} element
 * @returns {boolean}
 */
function isHeadingWidget(element) {
  return element?.elType === "widget" && element.widgetType === "heading";
}

/**
 * Extract the heading level from settings.header_size (defaults to h2).
 * @param {object} element
 * @returns {string}
 */
function headingLevel(element) {
  const level = String(element?.settings?.header_size || "h2").toLowerCase();
  return HEADING_LEVELS.includes(level) ? level : "h2";
}

/**
 * @param {object} element
 * @returns {boolean}
 */
function isButtonWidget(element) {
  return element?.elType === "widget" && element.widgetType === "button";
}

/**
 * @param {object} element
 * @returns {boolean}
 */
function isFormOrNav(element) {
  if (element?.elType !== "widget") return false;
  return ["form", "nav-menu", "mega-menu"].includes(String(element.widgetType));
}

/**
 * @param {object} element
 * @param {(el: object, depth: number) => void} visit
 * @param {number} [depth]
 */
function walk(element, visit, depth = 0) {
  if (!element || typeof element !== "object") return;
  visit(element, depth);
  for (const child of element.elements || []) {
    walk(child, visit, depth + 1);
  }
}

/**
 * @param {string} severity
 * @param {string} ruleId
 * @param {string} message
 * @param {object} [meta]
 */
function issue(severity, ruleId, message, meta = {}) {
  return { severity, ruleId, message, ...meta };
}

/**
 * @param {object} elementorDocument
 * @returns {object[]}
 */
function checkImagesHaveAlt(elementorDocument) {
  const issues = [];
  walk({ elements: elementorDocument?.content || [] }, (element) => {
    if (!isImageWidget(element)) return;
    const alt =
      element.settings?.image?.alt ||
      element.settings?.poster?.alt ||
      element.settings?.alt ||
      element.settings?._title;
    if (!alt || !String(alt).trim()) {
      issues.push(
        issue(SEVERITY.ERROR, "image-missing-alt", `Image widget "${element.id}" has no alt text.`, {
          elementId: element.id,
          widgetType: element.widgetType,
        }),
      );
    }
  });
  return issues;
}

/**
 * @param {object} elementorDocument
 * @returns {object[]}
 */
function checkHeadingOrder(elementorDocument) {
  const issues = [];
  const seenLevels = [];
  let h1Count = 0;

  walk({ elements: elementorDocument?.content || [] }, (element) => {
    if (!isHeadingWidget(element)) return;
    const level = headingLevel(element);
    if (level === "h1") {
      h1Count += 1;
    }
    seenLevels.push({ level, id: element.id });
  });

  if (h1Count === 0) {
    issues.push(
      issue(SEVERITY.WARNING, "missing-h1", "Page has no h1 heading; add a primary heading for screen-reader landmarks."),
    );
  } else if (h1Count > 1) {
    issues.push(
      issue(SEVERITY.WARNING, "multiple-h1", `Page has ${h1Count} h1 headings; use only one h1 per page.`, { h1Count }),
    );
  }

  for (let i = 1; i < seenLevels.length; i += 1) {
    const prev = HEADING_LEVELS.indexOf(seenLevels[i - 1].level);
    const cur = HEADING_LEVELS.indexOf(seenLevels[i].level);
    if (cur > prev + 1) {
      issues.push(
        issue(
          SEVERITY.WARNING,
          "heading-level-jump",
          `Heading level jumps from ${seenLevels[i - 1].level} to ${seenLevels[i].level}.`,
          { fromId: seenLevels[i - 1].id, toId: seenLevels[i].id },
        ),
      );
    }
  }

  return issues;
}

/**
 * @param {object} elementorDocument
 * @returns {object[]}
 */
function checkButtonsHaveText(elementorDocument) {
  const issues = [];
  walk({ elements: elementorDocument?.content || [] }, (element) => {
    if (!isButtonWidget(element)) return;
    const text = String(element.settings?.text || "").trim();
    const ariaLabel = String(element.settings?.button_aria_label || "").trim();
    if (!text && !ariaLabel) {
      issues.push(
        issue(SEVERITY.ERROR, "button-missing-text", `Button "${element.id}" has no visible text or aria-label.`, {
          elementId: element.id,
        }),
      );
    }
  });
  return issues;
}

/**
 * @param {object} elementorDocument
 * @returns {object[]}
 */
function checkFormsAndNavLandmarks(elementorDocument) {
  const issues = [];
  walk({ elements: elementorDocument?.content || [] }, (element) => {
    if (!isFormOrNav(element)) return;
    const hasFormName = element.settings?.form_name;
    const cssClasses = String(element.settings?.css_classes || "");
    const hasLandmark =
      hasFormName || cssClasses.includes("fe-widget-form") || cssClasses.includes("fe-widget-nav-menu");
    if (!hasLandmark) {
      issues.push(
        issue(
          SEVERITY.INFO,
          "landmark-missing-label",
          `${element.widgetType} "${element.id}" has no form_name / aria-label; consider naming it for screen readers.`,
          { elementId: element.id, widgetType: element.widgetType },
        ),
      );
    }
  });
  return issues;
}

/**
 * Best-effort contrast hint: collect background+foreground pairs from the IR
 * tree when both are available, and flag *very low* contrast (< 3:1).
 *
 * We avoid full WCAG math here; we use a simple luminance approximation.
 *
 * @param {object[]} selection
 * @returns {object[]}
 */
function checkColorContrast(selection) {
  const issues = [];
  if (!Array.isArray(selection)) return issues;

  function luminance(hex) {
    const h = String(hex || "").replace(/^#/, "");
    if (h.length < 6) return null;
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function ratio(l1, l2) {
    const a = Math.max(l1, l2);
    const b = Math.min(l1, l2);
    return (a + 0.05) / (b + 0.05);
  }

  function walkSelection(node, ancestorBg) {
    if (!node || typeof node !== "object") return;
    const bg = node?.appearance?.backgroundColor || node?.appearance?.fillColor || ancestorBg;
    const fg = node?.appearance?.textColor || node?.appearance?.color;
    if (fg && bg && (node.role === "heading" || node.role === "text" || node.role === "button")) {
      const lFg = luminance(fg);
      const lBg = luminance(bg);
      if (lFg !== null && lBg !== null) {
        const r = ratio(lFg, lBg);
        if (r < 3) {
          issues.push(
            issue(
              SEVERITY.WARNING,
              "low-color-contrast",
              `Low color contrast (${r.toFixed(2)}:1) for ${node.role} "${node.name}" (${node.id}).`,
              { nodeId: node.id, role: node.role, ratio: Math.round(r * 100) / 100, fg, bg },
            ),
          );
        }
      }
    }
    for (const child of node.children || []) {
      walkSelection(child, bg);
    }
  }

  for (const root of selection) {
    walkSelection(root, null);
  }
  return issues;
}

/**
 * @param {{ elementorDocument?: object, selection?: object[] }} input
 * @returns {{ ok: boolean, issues: object[], summary: object }}
 */
function validateAccessibility(input) {
  const elementorDocument = input?.elementorDocument || {};
  const selection = Array.isArray(input?.selection) ? input.selection : [];

  const issues = [
    ...checkImagesHaveAlt(elementorDocument),
    ...checkHeadingOrder(elementorDocument),
    ...checkButtonsHaveText(elementorDocument),
    ...checkFormsAndNavLandmarks(elementorDocument),
    ...checkColorContrast(selection),
  ];

  const summary = {
    total: issues.length,
    errors: issues.filter((item) => item.severity === SEVERITY.ERROR).length,
    warnings: issues.filter((item) => item.severity === SEVERITY.WARNING).length,
    info: issues.filter((item) => item.severity === SEVERITY.INFO).length,
  };

  return {
    ok: summary.errors === 0,
    issues,
    summary,
    version: "1.0",
  };
}

module.exports = {
  SEVERITY,
  validateAccessibility,
  checkImagesHaveAlt,
  checkHeadingOrder,
  checkButtonsHaveText,
  checkColorContrast,
};
