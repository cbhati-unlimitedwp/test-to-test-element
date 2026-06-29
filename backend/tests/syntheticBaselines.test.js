const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { convertSelectionToElementor } = require("../src/services/figmaTransformService");
const { buildSyntheticBaselineFingerprint } = require("../src/utils/baselineFingerprint");

const fixturesDir = path.resolve(__dirname, "fixtures");
const baselineDir = path.resolve(__dirname, "../../baselines/captured/synthetic");

function listFixtureInputs() {
  return fs
    .readdirSync(fixturesDir)
    .filter((name) => name.endsWith("-input.json"))
    .sort();
}

function slugFromFixture(name) {
  return name.replace(/-input\.json$/i, "");
}

test("synthetic baseline index exists", () => {
  const indexPath = path.join(baselineDir, "index.json");
  assert.ok(fs.existsSync(indexPath), `Run: cd backend && node scripts/snapshot-fixtures.mjs — missing ${indexPath}`);
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  assert.ok(Array.isArray(index.entries) && index.entries.length > 0);
  assert.equal(index.entries.length, listFixtureInputs().length);
});

for (const fixtureFile of listFixtureInputs()) {
  const slug = slugFromFixture(fixtureFile);
  test(`synthetic baseline fingerprint: ${slug}`, () => {
    const fingerprintPath = path.join(baselineDir, `${slug}-fingerprint.json`);
    assert.ok(
      fs.existsSync(fingerprintPath),
      `Missing ${fingerprintPath}. Regenerate: node scripts/snapshot-fixtures.mjs`,
    );
    const expected = JSON.parse(fs.readFileSync(fingerprintPath, "utf8"));
    const payload = JSON.parse(fs.readFileSync(path.join(fixturesDir, fixtureFile), "utf8"));
    const result = convertSelectionToElementor(payload);
    const actual = buildSyntheticBaselineFingerprint(result);
    assert.deepEqual(actual, expected);
  });
}
