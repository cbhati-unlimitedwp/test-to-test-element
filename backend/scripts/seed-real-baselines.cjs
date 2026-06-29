/**
 * Seeds baselines/captured/real/ with three fixture-derived pairs for validate-real-baselines.
 * Run: node backend/scripts/seed-real-baselines.cjs
 */

const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");

const fixturesDir = path.resolve(__dirname, "../tests/fixtures");
const realDir = path.resolve(__dirname, "../../baselines/captured/real");

const SAMPLES = [
  { slug: "fixture-simple-heading", file: "simple-heading-input.json" },
  { slug: "fixture-hero-media-text-split", file: "hero-media-text-split-input.json" },
  { slug: "fixture-card-grid-row", file: "card-grid-row-input.json" },
];

function main() {
  fs.mkdirSync(realDir, { recursive: true });

  for (const { slug, file } of SAMPLES) {
    const payloadPath = path.join(fixturesDir, file);
    const payload = JSON.parse(fs.readFileSync(payloadPath, "utf8"));
    const result = convertSelectionToElementor(payload);

    const payloadOut = path.join(realDir, `${slug}-payload.json`);
    const responseOut = path.join(realDir, `${slug}-elementor-response.json`);

    fs.writeFileSync(payloadOut, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    fs.writeFileSync(
      responseOut,
      `${JSON.stringify(
        {
          success: true,
          elementorDocument: result.elementorDocument,
          diagnostics: result.diagnostics,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    console.log(`Wrote ${slug}`);
  }

  console.log("Done. Run: cd backend && npm run validate-real-baselines");
}

main();
