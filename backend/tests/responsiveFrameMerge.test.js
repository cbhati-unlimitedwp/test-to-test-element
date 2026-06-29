const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildResponsiveOverridesFromSiblingFrames,
  summarizeResponsiveOverrides,
} = require("../src/utils/responsiveFrameMerge");
const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("row on desktop + column on mobile by layer name → flex_direction_mobile", () => {
  const desktop = {
    id: "desk-root",
    name: "Desktop",
    layout: "vertical",
    children: [
      {
        id: "cards-row",
        name: "Cards",
        layout: "horizontal",
        bounds: { width: 1000, height: 200 },
        styles: { width: 1000, itemSpacing: 16 },
        children: [
          { id: "c1", name: "Card A", layout: "none", bounds: { width: 300 }, children: [] },
          { id: "c2", name: "Card B", layout: "none", bounds: { width: 300 }, children: [] },
        ],
      },
    ],
  };
  const mobile = {
    id: "mob-root",
    name: "Mobile",
    layout: "vertical",
    children: [
      {
        id: "cards-col",
        name: "Cards",
        layout: "vertical",
        bounds: { width: 375, height: 400 },
        styles: { width: 375, itemSpacing: 12 },
        children: [
          { id: "m1", name: "Card A", layout: "none", bounds: { width: 320 }, children: [] },
          { id: "m2", name: "Card B", layout: "none", bounds: { width: 320 }, children: [] },
        ],
      },
    ],
  };

  const { overrides } = buildResponsiveOverridesFromSiblingFrames([desktop], { mobile: [mobile] });
  assert.equal(overrides.get("cards-row")?.flex_direction_mobile, "column");
});

test("desktop row child width ratios differ on mobile → width_mobile on matched children", () => {
  const desktop = {
    id: "d",
    name: "Desktop",
    layout: "vertical",
    children: [
      {
        id: "row",
        name: "Cards",
        layout: "horizontal",
        children: [
          { id: "c1", name: "Card A", layout: "none", bounds: { width: 720 }, children: [] },
          { id: "c2", name: "Card B", layout: "none", bounds: { width: 360 }, children: [] },
        ],
      },
    ],
  };
  const mobile = {
    id: "m",
    name: "Mobile",
    layout: "vertical",
    children: [
      {
        id: "col",
        name: "Cards",
        layout: "vertical",
        children: [
          { id: "m1", name: "Card A", layout: "none", bounds: { width: 343 }, children: [] },
          { id: "m2", name: "Card B", layout: "none", bounds: { width: 343 }, children: [] },
        ],
      },
    ],
  };
  const { overrides } = buildResponsiveOverridesFromSiblingFrames([desktop], { mobile: [mobile] });
  assert.equal(overrides.get("c1")?.width_mobile?.size, 50);
  assert.equal(overrides.get("c2")?.width_mobile?.size, 50);
  const summary = summarizeResponsiveOverrides(overrides);
  assert.equal(summary.width, 2);
});

test("sibling mobile itemSpacing applies gap_mobile override", () => {
  const desktop = {
    id: "d",
    name: "Desktop",
    layout: "vertical",
    children: [
      {
        id: "row",
        name: "Cards",
        layout: "horizontal",
        styles: { itemSpacing: 32 },
        children: [],
      },
    ],
  };
  const mobile = {
    id: "m",
    name: "Mobile",
    layout: "vertical",
    children: [
      {
        id: "col",
        name: "Cards",
        layout: "vertical",
        styles: { itemSpacing: 12 },
        children: [],
      },
    ],
  };
  const { overrides } = buildResponsiveOverridesFromSiblingFrames([desktop], { mobile: [mobile] });
  assert.equal(overrides.get("row")?.gap_mobile, "12");
  const summary = summarizeResponsiveOverrides(overrides);
  assert.equal(summary.gap, 1);
});

test("depth-0 one desktop child + one tablet child with different names pair as same column (no root alternate-only)", () => {
  const desktop = {
    id: "desk-root",
    name: "Services - Desktop",
    layout: "horizontal",
    children: [
      {
        id: "desk-main",
        name: "Column Desktop",
        layout: "vertical",
        styles: { itemSpacing: 20 },
        children: [{ id: "h1", name: "Heading", type: "heading", layout: "none", children: [] }],
      },
    ],
  };
  const tablet = {
    id: "tab-root",
    name: "Services - Tablet",
    layout: "horizontal",
    children: [
      {
        id: "tab-main",
        name: "Column Tablet",
        layout: "vertical",
        styles: { itemSpacing: 28 },
        children: [{ id: "h2", name: "Heading", type: "heading", layout: "none", children: [] }],
      },
    ],
  };
  const { overrides, alternateOnlyByParentId } = buildResponsiveOverridesFromSiblingFrames([desktop], {
    tablet: [tablet],
  });
  const tabletBucket = alternateOnlyByParentId.get("desk-root")?.tablet;
  assert.ok(!tabletBucket || tabletBucket.length === 0, "root should not register alternate-only tablet child");
  assert.equal(overrides.get("desk-main")?.gap_tablet, "28");
});

test("desktop-only layer by name → hide_mobile on desktop child id", () => {
  const desktop = {
    id: "d",
    name: "Desktop",
    layout: "vertical",
    children: [
      {
        id: "row",
        name: "Content",
        layout: "vertical",
        children: [
          { id: "hero", name: "Hero", layout: "none", bounds: { width: 1200 }, children: [] },
          { id: "promo", name: "Desktop Promo", layout: "none", bounds: { width: 1200 }, children: [] },
        ],
      },
    ],
  };
  const mobile = {
    id: "m",
    name: "Mobile",
    layout: "vertical",
    children: [
      {
        id: "col",
        name: "Content",
        layout: "vertical",
        children: [{ id: "m-hero", name: "Hero", layout: "none", bounds: { width: 375 }, children: [] }],
      },
    ],
  };
  const { overrides } = buildResponsiveOverridesFromSiblingFrames([desktop], { mobile: [mobile] });
  assert.equal(overrides.get("promo")?.hide_mobile, "hidden");
});

test("mobile-only layer by name → alternateOnly under desktop parent", () => {
  const desktop = {
    id: "d",
    name: "Desktop",
    layout: "vertical",
    children: [
      {
        id: "content",
        name: "Content",
        layout: "vertical",
        children: [{ id: "hero", name: "Hero", layout: "none", children: [] }],
      },
    ],
  };
  const mobile = {
    id: "m",
    name: "Mobile",
    layout: "vertical",
    children: [
      {
        id: "m-content",
        name: "Content",
        layout: "vertical",
        children: [
          { id: "m-hero", name: "Hero", layout: "none", children: [] },
          {
            id: "m-cta",
            name: "Mobile CTA",
            type: "heading",
            role: "heading",
            text: "Get the app",
            layout: "none",
            bounds: { width: 300, height: 40 },
            styles: { fontSize: 18 },
            children: [],
          },
        ],
      },
    ],
  };
  const { alternateOnlyByParentId } = buildResponsiveOverridesFromSiblingFrames([desktop], { mobile: [mobile] });
  const bucket = alternateOnlyByParentId.get("content");
  assert.ok(bucket);
  assert.equal(bucket.mobile.length, 1);
  assert.equal(bucket.mobile[0].name, "Mobile CTA");
  assert.equal(bucket.mobile[0].insertAt, 1, "Mobile CTA follows Hero in sibling frame order");
});

test("computeAlternateOnlyInsertAt places mobile-only layer after matched Hero", () => {
  const { computeAlternateOnlyInsertAt } = require("../src/utils/responsiveFrameMerge");
  const parentA = {
    children: [
      { name: "Hero" },
      { name: "Desktop Promo" },
    ],
  };
  const parentB = {
    children: [
      { name: "Hero" },
      { name: "Mobile CTA" },
    ],
  };
  const insertAt = computeAlternateOnlyInsertAt(parentA, parentB, { name: "Mobile CTA" });
  assert.equal(insertAt, 1);
});

test("multi-breakpoint gap fixture sets gap_mobile on Cards row", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/multi-breakpoint-gap-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  assert.ok(Number(result.diagnostics.responsive.mergedGapOverrideCount || 0) >= 1);

  function findGapMobile(elements) {
    if (!Array.isArray(elements)) {
      return null;
    }
    for (const el of elements) {
      if (el?.elType === "container" && el.settings?.gap_mobile === "12") {
        return el;
      }
      const nested = findGapMobile(el?.elements);
      if (nested) {
        return nested;
      }
    }
    return null;
  }

  const cards = findGapMobile(result.elementorDocument.content);
  assert.ok(cards, "expected Cards container with gap_mobile 12");
  assert.equal(cards.settings.gap, "32");

  function findElementWithWidthMobile(elements, nameHint, expectedPct) {
    if (!Array.isArray(elements)) {
      return null;
    }
    for (const el of elements) {
      const w = el?.settings?.width_mobile;
      if (w && Number(w.size) === expectedPct) {
        return el;
      }
      const nested = findElementWithWidthMobile(el?.elements, nameHint, expectedPct);
      if (nested) {
        return nested;
      }
    }
    return null;
  }

  const cardBMobileWidth = findElementWithWidthMobile(result.elementorDocument.content, "Card B", 50);
  assert.ok(cardBMobileWidth, "Card B should get width_mobile 50% from sibling frame ratios");
});

test("three-frame desktop+tablet+mobile applies flex_direction_mobile and tablet overrides", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/multi-breakpoint-three-frame-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  assert.equal(result.diagnostics.responsive.mode, "multi_frame_v1");
  assert.equal(result.diagnostics.responsive.primaryBreakpoint, "desktop");
  assert.ok(result.diagnostics.responsive.omittedBreakpoints?.includes("tablet"));
  assert.ok(result.diagnostics.responsive.omittedBreakpoints?.includes("mobile"));
  assert.ok(Number(result.diagnostics.responsive.mergedFlexDirectionOverrideCount || 0) >= 1);

  function findSplitRow(elements) {
    if (!Array.isArray(elements)) {
      return null;
    }
    for (const el of elements) {
      if (
        el?.elType === "container" &&
        el.settings?.flex_direction === "row" &&
        el.settings?.flex_direction_mobile === "column"
      ) {
        return el;
      }
      const nested = findSplitRow(el?.elements);
      if (nested) {
        return nested;
      }
    }
    return null;
  }

  const split = findSplitRow(result.elementorDocument.content);
  assert.ok(split, "Split row should stack on mobile from tablet/mobile siblings");
  assert.equal(split.settings.flex_direction_tablet, "column");
});

test("nested mobile-only frame injects subtree with hide_desktop before desktop sibling", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/nested-mobile-only-frame-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  assert.ok(Number(result.diagnostics.responsive.alternateOnlyInjectedCount || 0) >= 1);

  function findMobileOnlyBlock(elements) {
    if (!Array.isArray(elements)) {
      return null;
    }
    for (let i = 0; i < elements.length; i += 1) {
      const el = elements[i];
      const hasShopNow =
        el?.widgetType === "heading" && el.settings?.title === "Shop now"
          ? true
          : Array.isArray(el?.elements) &&
            el.elements.some((c) => c?.widgetType === "heading" && c.settings?.title === "Shop now");
      if (hasShopNow && el.settings?.hide_desktop === "hidden") {
        return { index: i, siblings: elements };
      }
      const nested = findMobileOnlyBlock(el?.elements);
      if (nested) {
        return nested;
      }
    }
    return null;
  }

  const hit = findMobileOnlyBlock(result.elementorDocument.content);
  assert.ok(hit, "expected mobile-only block container with hide_desktop and Shop now");

  const promoIndex = hit.siblings.findIndex((el) => {
    if (el?.widgetType === "heading" && el.settings?.title === "Desktop offer") {
      return true;
    }
    return Array.isArray(el?.elements) &&
      el.elements.some((c) => c?.widgetType === "heading" && c.settings?.title === "Desktop offer");
  });
  assert.ok(promoIndex >= 0, "desktop promo present in same parent");
  assert.ok(hit.index < promoIndex, "nested mobile block should inject before desktop promo");
});

test("multi-breakpoint visibility fixture hides desktop-only and injects mobile-only", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "fixtures/multi-breakpoint-visibility-input.json"), "utf8"),
  );
  const result = convertSelectionToElementor(payload);
  assert.ok(Number(result.diagnostics.responsive.mergedHideOverrideCount || 0) >= 1);
  assert.ok(Number(result.diagnostics.responsive.alternateOnlyInjectedCount || 0) >= 1);

  function collectSettings(elements, acc = []) {
    if (!Array.isArray(elements)) {
      return acc;
    }
    for (const el of elements) {
      if (el?.settings) {
        acc.push(el.settings);
      }
      collectSettings(el.elements, acc);
    }
    return acc;
  }

  const allSettings = collectSettings(result.elementorDocument.content);
  assert.ok(
    allSettings.some((s) => s.hide_mobile === "hidden"),
    "expected hide_mobile on desktop-only layer",
  );
  assert.ok(
    allSettings.some((s) => s.hide_desktop === "hidden" && s.hide_tablet === "hidden"),
    "expected mobile-only injected layer hidden on desktop/tablet",
  );

  function headingTitlesInContentColumn(elements) {
    if (!Array.isArray(elements)) {
      return [];
    }
    for (const el of elements) {
      if (el?.elType === "container" && Array.isArray(el.elements)) {
        const nested = headingTitlesInContentColumn(el.elements);
        if (nested.length >= 2) {
          return nested;
        }
        const headings = el.elements
          .filter((child) => child?.widgetType === "heading")
          .map((child) => child.settings?.title);
        if (headings.length >= 2) {
          return headings;
        }
      }
      const nested = headingTitlesInContentColumn(el?.elements);
      if (nested.length >= 2) {
        return nested;
      }
    }
    return [];
  }

  const titles = headingTitlesInContentColumn(result.elementorDocument.content);
  const ctaIndex = titles.indexOf("Get the app");
  const promoIndex = titles.indexOf("Desktop only offer");
  assert.ok(ctaIndex >= 0 && promoIndex >= 0, "expected mobile CTA and desktop promo headings");
  assert.ok(ctaIndex < promoIndex, "mobile CTA should inject before desktop-only promo (sibling order)");
});

test("convertSelectionToElementor applies sibling mobile flex on desktop row container", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    contractVersion: "2.0",
    capabilities: ["responsive-frames-v1"],
    selection: [
      {
        id: "desktop-root",
        name: "Desktop",
        type: "frame",
        role: "section",
        layout: "vertical",
        breakpoint: "desktop",
        bounds: { x: 0, y: 0, width: 1200, height: 500 },
        styles: { width: 1200, height: 500 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "split-row",
            name: "Split",
            type: "frame",
            role: "section",
            layout: "horizontal",
            bounds: { x: 0, y: 0, width: 1200, height: 400 },
            styles: { width: 1200, height: 400, itemSpacing: 24 },
            semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [
              {
                id: "left",
                name: "Media",
                type: "frame",
                role: "image",
                layout: "none",
                bounds: { x: 0, y: 0, width: 520, height: 400 },
                styles: { width: 520, height: 400 },
                semantic: { role: "image", confidence: 0.9, inferredFrom: ["fixture"] },
                children: [],
              },
              {
                id: "right",
                name: "Copy",
                type: "frame",
                role: "section",
                layout: "vertical",
                bounds: { x: 540, y: 0, width: 640, height: 400 },
                styles: { width: 640, height: 400 },
                semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
                children: [
                  {
                    id: "h1",
                    name: "Title",
                    type: "heading",
                    role: "heading",
                    text: "Desktop title",
                    layout: "none",
                    bounds: { x: 0, y: 0, width: 400, height: 40 },
                    styles: {},
                    semantic: { role: "heading", confidence: 0.9, inferredFrom: ["fixture"] },
                    children: [],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "mobile-root",
        name: "Mobile",
        type: "frame",
        role: "section",
        layout: "vertical",
        breakpoint: "mobile",
        bounds: { x: 0, y: 0, width: 375, height: 800 },
        styles: { width: 375, height: 800 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "split-col",
            name: "Split",
            type: "frame",
            role: "section",
            layout: "vertical",
            bounds: { x: 0, y: 0, width: 375, height: 800 },
            styles: { width: 375, height: 800, itemSpacing: 16 },
            semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
            children: [
              {
                id: "m-left",
                name: "Media",
                type: "frame",
                role: "image",
                layout: "none",
                bounds: { x: 0, y: 0, width: 375, height: 200 },
                styles: { width: 375, height: 200 },
                semantic: { role: "image", confidence: 0.9, inferredFrom: ["fixture"] },
                children: [],
              },
              {
                id: "m-right",
                name: "Copy",
                type: "frame",
                role: "section",
                layout: "vertical",
                bounds: { x: 0, y: 220, width: 375, height: 300 },
                styles: { width: 375, height: 300 },
                semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
                children: [
                  {
                    id: "m-h1",
                    name: "Title",
                    type: "heading",
                    role: "heading",
                    text: "Mobile title",
                    layout: "none",
                    bounds: { x: 0, y: 0, width: 300, height: 40 },
                    styles: {},
                    semantic: { role: "heading", confidence: 0.9, inferredFrom: ["fixture"] },
                    children: [],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  assert.ok(Number(result.diagnostics.responsive.mergedResponsiveContainerCount || 0) >= 1);

  function findRowWithMobileStack(elements) {
    if (!Array.isArray(elements)) {
      return null;
    }
    for (const el of elements) {
      if (
        el?.elType === "container" &&
        el.settings?.flex_direction === "row" &&
        el.settings?.flex_direction_mobile === "column"
      ) {
        return el;
      }
      const nested = findRowWithMobileStack(el?.elements);
      if (nested) {
        return nested;
      }
    }
    return null;
  }

  const splitContainer = findRowWithMobileStack(result.elementorDocument.content);
  assert.ok(splitContainer, "expected a row container with flex_direction_mobile column from sibling frame");
});
