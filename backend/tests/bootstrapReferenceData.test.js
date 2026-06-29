const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const realDir = path.resolve(__dirname, "../../baselines/captured/real");
const manifestPath = path.join(realDir, "acceptance-manifest.json");
const datasetRoot = path.resolve(__dirname, "../dataset");

test("reference real baselines exist after bootstrap", () => {
  const required = [
    "reference-simple-heading",
    "reference-hero-split",
    "reference-messy-absolute",
  ];
  for (const slug of required) {
    assert.ok(
      fs.existsSync(path.join(realDir, `${slug}-payload.json`)),
      `missing ${slug}-payload.json — run npm run bootstrap-reference-data`,
    );
    assert.ok(fs.existsSync(path.join(realDir, `${slug}-elementor-response.json`)));
  }
});

test("acceptance manifest lists reference slugs", () => {
  assert.ok(fs.existsSync(manifestPath), "run npm run bootstrap-reference-data");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.ok(Array.isArray(manifest.entries) && manifest.entries.length >= 3);
  const slugs = new Set(manifest.entries.map((e) => e.slug));
  assert.ok(slugs.has("reference-simple-heading"));
});

test("reference dataset folders contain conversion artifacts", () => {
  const slug = "reference-simple-heading";
  const dir = path.join(datasetRoot, slug);
  assert.ok(fs.existsSync(path.join(dir, "figma-payload.json")));
  assert.ok(fs.existsSync(path.join(dir, "conversion-plan.json")));
  assert.ok(fs.existsSync(path.join(dir, "elementor-output.json")));
});

test("reference dataset may include figma screenshot after prepare-reference-qa", () => {
  const slug = "reference-hero-split";
  const figmaPng = path.join(datasetRoot, slug, "figma-screenshot.png");
  if (!fs.existsSync(figmaPng)) {
    return;
  }
  assert.ok(fs.statSync(figmaPng).size > 50);
});
