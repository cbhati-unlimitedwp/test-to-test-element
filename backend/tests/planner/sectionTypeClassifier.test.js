const test = require("node:test");
const assert = require("node:assert/strict");
const { classifySection } = require("../../src/planner/sectionTypeClassifier");
const { SECTION_TYPES } = require("../../src/planner/sectionTypeTaxonomy");

/**
 * Fixture helpers. Every helper produces a node shape compatible with what
 * `reconstructSelection` / `figmaPayloadToIr` consume — bounds, layout,
 * children, role/type, optional name/text.
 */

function section({ id, name, x = 0, y = 0, w = 1200, h = 400, layout = "vertical", children = [], raw = {} }) {
  return {
    id,
    name,
    type: "section",
    role: "section",
    layout,
    bounds: { x, y, width: w, height: h },
    styles: { width: w, height: h },
    raw: { layout: { visible: true }, ...raw },
    semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
    children,
  };
}

function heading({ id = `h-${Math.random()}`, text, w = 600, h = 36, fontSize = 32 }) {
  return {
    id,
    name: "Heading",
    type: "text",
    role: "heading",
    text,
    layout: "none",
    bounds: { x: 0, y: 0, width: w, height: h },
    styles: { fontSize, textAlign: "LEFT" },
    raw: { layout: { layoutPositioning: "AUTO" } },
    semantic: { role: "heading", confidence: 0.95, inferredFrom: ["fixture"] },
    children: [],
  };
}

function text({ id = `t-${Math.random()}`, text: txt, w = 600, h = 24, fontSize = 16 }) {
  return {
    id,
    name: "Text",
    type: "text",
    role: "text",
    text: txt,
    layout: "none",
    bounds: { x: 0, y: 0, width: w, height: h },
    styles: { fontSize, textAlign: "LEFT" },
    raw: { layout: { layoutPositioning: "AUTO" } },
    semantic: { role: "text", confidence: 0.95, inferredFrom: ["fixture"] },
    children: [],
  };
}

function button({ id = `b-${Math.random()}`, text: label, w = 160, h = 48 }) {
  return {
    id,
    name: "Button",
    type: "button",
    role: "button",
    text: label,
    layout: "none",
    bounds: { x: 0, y: 0, width: w, height: h },
    styles: { width: w, height: h },
    raw: { layout: { layoutPositioning: "AUTO" } },
    semantic: { role: "button", confidence: 0.95, inferredFrom: ["fixture"] },
    children: [],
  };
}

function img({ id = `i-${Math.random()}`, w = 400, h = 300, name = "Image" }) {
  return {
    id,
    name,
    type: "image",
    role: "image",
    layout: "none",
    bounds: { x: 0, y: 0, width: w, height: h },
    styles: { width: w, height: h },
    image: { format: "png", base64: "AAA", alt: "" },
    raw: { layout: { layoutPositioning: "AUTO" } },
    semantic: { role: "image", confidence: 0.95, inferredFrom: ["fixture"] },
    children: [],
  };
}

function icon({ id = `ic-${Math.random()}`, w = 32, h = 32, name = "Icon" }) {
  return {
    id,
    name,
    type: "icon",
    role: "icon",
    figmaType: "VECTOR",
    layout: "none",
    bounds: { x: 0, y: 0, width: w, height: h },
    styles: { width: w, height: h },
    raw: { layout: { layoutPositioning: "AUTO" } },
    semantic: { role: "icon", confidence: 0.9, inferredFrom: ["fixture"] },
    children: [],
  };
}

function ctxAt(index, total) {
  return { sectionIndex: index, totalSections: total };
}

test("classifies a wide-short top section with nav keywords as header", () => {
  const node = section({
    id: "hdr",
    name: "Header",
    w: 1440,
    h: 80,
    layout: "horizontal",
    children: [
      img({ name: "Logo", w: 120, h: 40 }),
      text({ text: "Home" }),
      text({ text: "Services" }),
      text({ text: "Pricing" }),
      button({ text: "Contact" }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(0, 12));
  assert.equal(result.sectionType, SECTION_TYPES.HEADER);
  assert.ok(result.confidence >= 0.6, `expected confidence >= 0.6 got ${result.confidence}`);
});

test("classifies a hero-split row near top as hero_split (not generic)", () => {
  const node = section({
    id: "hero",
    name: "Hero",
    w: 1440,
    h: 700,
    layout: "horizontal",
    children: [
      section({
        id: "hero-text",
        name: "Hero Text",
        w: 600,
        h: 700,
        layout: "vertical",
        children: [
          heading({ text: "AI Vision Solutions Built for the Real World", fontSize: 48 }),
          text({ text: "We deliver deployable, high-impact AI solutions that improve security and operations." }),
          button({ text: "See Our Solutions" }),
        ],
      }),
      img({ name: "Hero Image", w: 720, h: 700 }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(1, 12));
  assert.equal(result.sectionType, SECTION_TYPES.HERO_SPLIT);
});

test("classifies a row of 5 logos as logo_strip", () => {
  const node = section({
    id: "logos",
    name: "Logo Strip",
    w: 1200,
    h: 80,
    layout: "horizontal",
    children: [
      img({ name: "logo a", w: 150, h: 60 }),
      img({ name: "logo b", w: 150, h: 60 }),
      img({ name: "logo c", w: 150, h: 60 }),
      img({ name: "logo d", w: 150, h: 60 }),
      img({ name: "logo e", w: 150, h: 60 }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(2, 12));
  assert.equal(result.sectionType, SECTION_TYPES.LOGO_STRIP);
});

test("classifies repeated icon+heading cards as icon_cards or feature_grid", () => {
  function card(i) {
    return section({
      id: `card-${i}`,
      name: `Feature ${i}`,
      w: 280,
      h: 200,
      layout: "vertical",
      children: [icon({}), heading({ text: `Feature ${i}` }), text({ text: "Short description." })],
    });
  }
  const node = section({
    id: "features",
    name: "Features",
    w: 1200,
    h: 240,
    layout: "horizontal",
    children: [card(1), card(2), card(3), card(4)],
  });
  const result = classifySection(node, {}, ctxAt(3, 12));
  assert.ok(
    result.sectionType === SECTION_TYPES.ICON_CARDS || result.sectionType === SECTION_TYPES.FEATURE_GRID,
    `expected icon_cards or feature_grid, got ${result.sectionType}`,
  );
});

test("classifies pricing cards with $/mo as pricing", () => {
  function plan(label, price) {
    return section({
      id: `plan-${label}`,
      name: `${label} Plan`,
      w: 320,
      h: 480,
      layout: "vertical",
      children: [
        heading({ text: label }),
        text({ text: `${price}/mo` }),
        text({ text: "Everything you need to start." }),
        button({ text: "Choose plan" }),
      ],
    });
  }
  const node = section({
    id: "pricing",
    name: "Pricing",
    w: 1200,
    h: 520,
    layout: "horizontal",
    children: [plan("Starter", "$9"), plan("Pro", "$29"), plan("Enterprise", "$99")],
  });
  const result = classifySection(node, {}, ctxAt(5, 12));
  assert.equal(result.sectionType, SECTION_TYPES.PRICING);
});

test("classifies FAQ-keyword section with question rows as faq", () => {
  function q(question) {
    return section({
      id: `q-${question.length}`,
      name: "Question Row",
      w: 1200,
      h: 60,
      layout: "horizontal",
      children: [heading({ text: question, fontSize: 22 }), icon({ name: "chevron" })],
    });
  }
  const node = section({
    id: "faq",
    name: "FAQ",
    w: 1200,
    h: 400,
    layout: "vertical",
    children: [
      heading({ text: "Frequently Asked Questions" }),
      q("How do I get started?"),
      q("What does it cost?"),
      q("Can I cancel anytime?"),
    ],
  });
  const result = classifySection(node, {}, ctxAt(6, 12));
  assert.equal(result.sectionType, SECTION_TYPES.FAQ);
});

test("classifies a form with multiple input rows and a submit button as form", () => {
  function field(label) {
    return section({
      id: `field-${label}`,
      name: `Input ${label}`,
      w: 480,
      h: 48,
      layout: "horizontal",
      children: [text({ text: label, fontSize: 14 })],
    });
  }
  const node = section({
    id: "contact",
    name: "Contact Us",
    w: 600,
    h: 480,
    layout: "vertical",
    children: [
      heading({ text: "Get in touch" }),
      field("Name"),
      field("Email"),
      field("Message"),
      button({ text: "Send Message" }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(8, 12));
  assert.equal(result.sectionType, SECTION_TYPES.FORM);
});

test("classifies stats row with %, K+ figures as stats", () => {
  const node = section({
    id: "stats",
    name: "Stats",
    w: 1200,
    h: 140,
    layout: "horizontal",
    children: [
      section({ id: "s1", w: 240, h: 120, children: [heading({ text: "99%" }), text({ text: "Uptime" })] }),
      section({ id: "s2", w: 240, h: 120, children: [heading({ text: "10K+" }), text({ text: "Customers" })] }),
      section({ id: "s3", w: 240, h: 120, children: [heading({ text: "50" }), text({ text: "Countries" })] }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(4, 12));
  assert.equal(result.sectionType, SECTION_TYPES.STATS);
});

test("classifies a small heading+CTA section near bottom as cta", () => {
  const node = section({
    id: "cta",
    name: "Get Started",
    w: 1200,
    h: 240,
    layout: "vertical",
    children: [
      heading({ text: "Ready to start?" }),
      button({ text: "Get Started" }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(10, 12));
  assert.equal(result.sectionType, SECTION_TYPES.CTA);
});

test("classifies a bottom multi-column section with copyright as footer", () => {
  const node = section({
    id: "footer",
    name: "Footer",
    w: 1440,
    h: 320,
    layout: "vertical",
    children: [
      section({
        id: "footer-cols",
        w: 1200,
        h: 240,
        layout: "horizontal",
        children: [
          section({
            id: "fcol-1",
            w: 280,
            h: 240,
            children: [heading({ text: "Company" }), text({ text: "About" }), text({ text: "Careers" })],
          }),
          section({
            id: "fcol-2",
            w: 280,
            h: 240,
            children: [heading({ text: "Product" }), text({ text: "Features" }), text({ text: "Pricing" })],
          }),
          section({
            id: "fcol-3",
            w: 280,
            h: 240,
            children: [heading({ text: "Resources" }), text({ text: "Docs" }), text({ text: "Blog" })],
          }),
          section({
            id: "fcol-4",
            w: 280,
            h: 240,
            children: [heading({ text: "Legal" }), text({ text: "Privacy Policy" }), text({ text: "Terms" })],
          }),
        ],
      }),
      text({ text: "© 2026 Acme Inc. All rights reserved." }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(11, 12));
  assert.equal(result.sectionType, SECTION_TYPES.FOOTER);
});

test("classifies blog cards with image+heading+excerpt+date as blog_cards", () => {
  function postCard(i) {
    return section({
      id: `post-${i}`,
      name: `Post ${i}`,
      w: 360,
      h: 480,
      layout: "vertical",
      children: [
        img({ name: "post image", w: 360, h: 200 }),
        heading({ text: `Article ${i}` }),
        text({ text: "A short excerpt about this article that wraps to multiple lines." }),
        text({ text: "Jan 12 2026" }),
        button({ text: "Read more" }),
      ],
    });
  }
  const node = section({
    id: "blog",
    name: "Latest from the blog",
    w: 1200,
    h: 520,
    layout: "horizontal",
    children: [postCard(1), postCard(2), postCard(3)],
  });
  const result = classifySection(node, {}, ctxAt(7, 12));
  assert.equal(result.sectionType, SECTION_TYPES.BLOG_CARDS);
});

test("classifies a text-only middle section as text_section", () => {
  const node = section({
    id: "about",
    name: "About",
    w: 800,
    h: 320,
    layout: "vertical",
    children: [
      heading({ text: "About us" }),
      text({ text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit." }),
      text({ text: "Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua." }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(4, 12));
  assert.equal(result.sectionType, SECTION_TYPES.TEXT_SECTION);
});

test("falls back to generic when no rule matches with sufficient confidence", () => {
  const node = section({ id: "weird", name: "Weird", w: 100, h: 100, children: [] });
  const result = classifySection(node, {}, ctxAt(2, 5));
  assert.equal(result.sectionType, SECTION_TYPES.GENERIC);
});

test("never crashes on an empty / null node", () => {
  assert.equal(classifySection(null, null, null).sectionType, SECTION_TYPES.GENERIC);
  assert.equal(classifySection(undefined, undefined, undefined).sectionType, SECTION_TYPES.GENERIC);
});

test("returns alternates for ambiguous sections (decision audit trail)", () => {
  const node = section({
    id: "ambig",
    name: "Ambiguous",
    w: 1200,
    h: 240,
    layout: "vertical",
    children: [heading({ text: "Section heading" }), button({ text: "Click me" })],
  });
  const result = classifySection(node, {}, ctxAt(5, 12));
  assert.ok(Array.isArray(result.alternates));
});

/* -------------------------------------------------------------------- */
/*  Gap A — name-based signals must be WEAK evidence (May 2026)         */
/* -------------------------------------------------------------------- */

test("Gap A: FAQ does NOT win on layer-name hints alone (no question shapes)", () => {
  // A section that has 4 layers literally named "Chevron" / "Accordion" but
  // none of the rows are question-shaped (no "?", no small-square toggle in
  // geometry). The old behaviour gave +0.35..0.55 from glyphRows >= 2 alone
  // and FAQ would win. Gap A: nameGlyphHits is now capped at 0.12 and
  // cannot push past MIN_CONFIDENCE (0.45) without corroborating geometry.
  const node = section({
    id: "not-faq",
    name: "Some Section",
    w: 1200,
    h: 400,
    layout: "vertical",
    children: [
      section({
        id: "row-1",
        w: 1200,
        h: 60,
        layout: "horizontal",
        children: [text({ text: "Step one explanation here." }), icon({ name: "chevron-right", w: 80, h: 80 })],
      }),
      section({
        id: "row-2",
        w: 1200,
        h: 60,
        layout: "horizontal",
        children: [text({ text: "Step two explanation here." }), icon({ name: "accordion-toggle", w: 80, h: 80 })],
      }),
      section({
        id: "row-3",
        w: 1200,
        h: 60,
        layout: "horizontal",
        children: [text({ text: "Step three explanation here." }), icon({ name: "plus-icon", w: 80, h: 80 })],
      }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(5, 12));
  assert.notEqual(
    result.sectionType,
    SECTION_TYPES.FAQ,
    `expected NOT faq (name-only hints should be weak), got ${result.sectionType} @ ${result.confidence}`,
  );
});

test("Gap A: FAQ still wins on real geometry even when names are generic", () => {
  // Same section structure, but rows now end in "?" and the toggle is a
  // proper small-square vector. No "chevron" / "accordion" names — the
  // geometric signal alone must be enough.
  function questionRow(q, id) {
    return section({
      id,
      name: "Row",
      w: 1200,
      h: 60,
      layout: "horizontal",
      children: [
        heading({ text: q, fontSize: 22 }),
        // Small square vector (24x24) — canonical accordion toggle geometry.
        {
          id: `${id}-toggle`,
          name: "vector",
          type: "icon",
          role: "icon",
          figmaType: "VECTOR",
          layout: "none",
          bounds: { x: 0, y: 0, width: 24, height: 24 },
          styles: { width: 24, height: 24 },
          raw: { layout: { layoutPositioning: "AUTO" } },
          semantic: { role: "icon", confidence: 0.9, inferredFrom: ["fixture"] },
          children: [],
        },
      ],
    });
  }
  const node = section({
    id: "faq-geo",
    name: "Untitled",
    w: 1200,
    h: 400,
    layout: "vertical",
    children: [
      questionRow("Do you offer a free trial?", "q1"),
      questionRow("Can I cancel anytime?", "q2"),
      questionRow("What payment methods do you accept?", "q3"),
    ],
  });
  const result = classifySection(node, {}, ctxAt(7, 12));
  assert.equal(result.sectionType, SECTION_TYPES.FAQ);
});

test("Gap A: video_section does NOT win on name-only 'play' hint", () => {
  // A normal hero-ish section with an icon named "play-button" but no
  // thumbnail-sized image. Old behaviour: name + 1 image -> 0.55 confidence
  // and video_section won. New: name hint is capped at 0.15 alone.
  const node = section({
    id: "not-video",
    name: "Hero",
    w: 1200,
    h: 320,
    layout: "vertical",
    children: [
      heading({ text: "Why we built this" }),
      text({ text: "Short paragraph about the product." }),
      // Tiny play icon (16x16) — NOT a thumbnail.
      icon({ name: "play-button", w: 16, h: 16 }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(4, 12));
  assert.notEqual(
    result.sectionType,
    SECTION_TYPES.VIDEO_SECTION,
    `expected NOT video_section, got ${result.sectionType} @ ${result.confidence}`,
  );
});

test("Gap A: video_section wins on a large thumbnail + play overlay", () => {
  // The genuine video-section pattern is a 16:9 thumbnail with a small
  // square play overlay *inside* it. Wrap them in a thumbnail-shaped
  // container so the geometric heuristic can resolve the overlay child.
  const thumbnail = section({
    id: "thumb",
    name: "Video Thumb",
    w: 960,
    h: 540,
    layout: "vertical",
    children: [
      img({ name: "video-thumb", w: 960, h: 540 }),
      icon({ name: "play", w: 80, h: 80 }),
    ],
  });
  const node = section({
    id: "video",
    name: "Video block",
    w: 1200,
    h: 720,
    layout: "vertical",
    children: [heading({ text: "Watch how it works" }), thumbnail],
  });
  const result = classifySection(node, {}, ctxAt(3, 12));
  assert.equal(result.sectionType, SECTION_TYPES.VIDEO_SECTION);
});

/* -------------------------------------------------------------------- */
/*  Gap B — hidden / locked / opacity:0 layers excluded (May 2026)      */
/* -------------------------------------------------------------------- */

test("Gap B: hidden image inside a section does NOT bump image_text_split", () => {
  // Geometry IS a 2-column row, but the "image" column's only image is
  // marked invisible. Without Gap B, this would still classify as
  // image_text_split because we counted the hidden image as a role.
  const hiddenImage = (() => {
    const i = img({ name: "Hidden Hero", w: 600, h: 400 });
    i.visible = false;
    return i;
  })();

  const node = section({
    id: "two-col",
    name: "Two Columns",
    w: 1200,
    h: 400,
    layout: "horizontal",
    children: [
      section({
        id: "col-left",
        w: 600,
        h: 400,
        layout: "vertical",
        children: [
          heading({ text: "About our product" }),
          text({ text: "Lorem ipsum dolor sit amet." }),
          text({ text: "Sed do eiusmod tempor incididunt." }),
        ],
      }),
      section({
        id: "col-right",
        w: 600,
        h: 400,
        layout: "vertical",
        children: [hiddenImage],
      }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(4, 12));
  assert.notEqual(
    result.sectionType,
    SECTION_TYPES.IMAGE_TEXT_SPLIT,
    `expected NOT image_text_split (image is hidden), got ${result.sectionType} @ ${result.confidence}`,
  );
});

test("Gap B: locked layers are ignored just like hidden ones", () => {
  const lockedImage = (() => {
    const i = img({ name: "Locked Image", w: 600, h: 400 });
    i.locked = true;
    return i;
  })();

  const node = section({
    id: "two-col-locked",
    name: "Two Columns",
    w: 1200,
    h: 400,
    layout: "horizontal",
    children: [
      section({
        id: "col-left",
        w: 600,
        h: 400,
        layout: "vertical",
        children: [heading({ text: "Heading" }), text({ text: "Body copy here." }), text({ text: "More body." })],
      }),
      section({ id: "col-right", w: 600, h: 400, layout: "vertical", children: [lockedImage] }),
    ],
  });
  const result = classifySection(node, {}, ctxAt(4, 12));
  assert.notEqual(result.sectionType, SECTION_TYPES.IMAGE_TEXT_SPLIT);
});

test("Gap B: a fully-hidden top-level section is routed to generic", () => {
  const node = section({
    id: "hidden-section",
    name: "Hidden",
    w: 1200,
    h: 400,
    layout: "vertical",
    children: [heading({ text: "Should be ignored" }), button({ text: "Hidden CTA" })],
  });
  node.visible = false;
  const result = classifySection(node, {}, ctxAt(0, 12));
  assert.equal(result.sectionType, SECTION_TYPES.GENERIC);
  assert.equal(result.signals.hidden, true);
});

test("Gap B: opacity:0 section is treated as not renderable", () => {
  const node = section({
    id: "transparent",
    name: "Transparent",
    w: 1200,
    h: 400,
    layout: "vertical",
    children: [heading({ text: "Invisible heading" })],
  });
  node.raw = { ...node.raw, appearance: { opacity: 0 } };
  const result = classifySection(node, {}, ctxAt(0, 12));
  assert.equal(result.sectionType, SECTION_TYPES.GENERIC);
});
