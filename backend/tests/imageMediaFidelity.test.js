const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mapFigmaImageScaleModeToObjectFit,
  mapFigmaImageScaleModeToBackgroundSize,
  readImageScaleModeFromResolvedNode,
} = require("../src/utils/imageMediaFidelity");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

test("mapFigmaImageScaleModeToObjectFit maps FIT to contain", () => {
  assert.equal(mapFigmaImageScaleModeToObjectFit("FIT"), "contain");
  assert.equal(mapFigmaImageScaleModeToObjectFit("FILL"), "cover");
  assert.equal(mapFigmaImageScaleModeToObjectFit("CROP"), "cover");
});

test("mapFigmaImageScaleModeToBackgroundSize maps FIT to contain", () => {
  assert.equal(mapFigmaImageScaleModeToBackgroundSize("FIT"), "contain");
  assert.equal(mapFigmaImageScaleModeToBackgroundSize("FILL"), "cover");
});

test("readImageScaleModeFromResolvedNode prefers node.image.scaleMode", () => {
  assert.equal(
    readImageScaleModeFromResolvedNode({
      image: { scaleMode: "FIT" },
      raw: { paint: { fills: [{ type: "IMAGE", visible: true, scaleMode: "FILL" }] } },
    }),
    "FIT",
  );
});

test("readImageScaleModeFromResolvedNode falls back to raw paint fills", () => {
  assert.equal(
    readImageScaleModeFromResolvedNode({
      raw: { paint: { fills: [{ type: "IMAGE", visible: true, scaleMode: "FIT" }] } },
    }),
    "FIT",
  );
});

test("image widget object_fit and alt from payload", () => {
  const payload = {
    exportedAt: "2026-05-11T00:00:00.000Z",
    selection: [
      {
        id: "sec-img",
        name: "Section",
        type: "section",
        role: "section",
        layout: "vertical",
        bounds: { x: 0, y: 0, width: 600, height: 400 },
        styles: { width: 600, height: 400 },
        semantic: { role: "section", confidence: 0.9, inferredFrom: ["fixture"] },
        children: [
          {
            id: "img-1",
            name: "Hero photo",
            type: "image",
            role: "image",
            layout: "none",
            bounds: { x: 0, y: 0, width: 400, height: 300 },
            styles: { width: 400, height: 300 },
            image: {
              format: "png",
              base64: "iVBORw0KGgo=",
              scaleMode: "FIT",
              alt: "Hero photo",
            },
            semantic: {
              role: "image",
              confidence: 0.9,
              isBackgroundImage: false,
              isDecorative: false,
              hasImageFill: false,
              inferredFrom: ["fixture"],
            },
            children: [],
          },
        ],
      },
    ],
  };

  const result = convertSelectionToElementor(payload);
  const imageWidget = result.elementorDocument.content[0].elements.find((element) => element.widgetType === "image");
  assert.ok(imageWidget);
  assert.equal(imageWidget.settings.object_fit, "contain");
  assert.equal(imageWidget.settings.image.alt, "Hero photo");
  assert.equal(imageWidget.settings.max_width.unit, "px");
  assert.equal(imageWidget.settings.max_width.size, 400);
});
