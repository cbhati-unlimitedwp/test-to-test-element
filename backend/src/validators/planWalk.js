/**
 * Flatten conversion plan sections (depth-first).
 * @param {object} plan
 * @returns {Array<object>}
 */
function walkPlanSections(plan) {
  const out = [];
  function walk(list, depth) {
    if (!Array.isArray(list)) return;
    for (const section of list) {
      if (!section || typeof section !== "object") continue;
      out.push({ ...section, depth });
      walk(section.children, depth + 1);
    }
  }
  walk(plan?.sections, 0);
  return out;
}

module.exports = { walkPlanSections };
