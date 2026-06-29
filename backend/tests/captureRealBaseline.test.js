const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const backendDir = path.resolve(__dirname, "..");
const fixturesDir = path.resolve(__dirname, "fixtures");
const realDir = path.resolve(__dirname, "../../baselines/captured/real");

test("capture-real-baseline script writes pair from fixture payload", () => {
  const slug = "test-capture-smoke";
  const payloadPath = path.join(fixturesDir, "simple-heading-input.json");
  const payloadOut = path.join(realDir, `${slug}-payload.json`);
  const responseOut = path.join(realDir, `${slug}-elementor-response.json`);

  try {
    execFileSync(
      process.execPath,
      [
        path.join(backendDir, "scripts/capture-real-baseline.cjs"),
        "--slug",
        slug,
        "--payload",
        payloadPath,
        "--skip-manifest",
      ],
      { cwd: backendDir, stdio: "pipe" },
    );
    assert.ok(fs.existsSync(payloadOut));
    assert.ok(fs.existsSync(responseOut));
    const response = JSON.parse(fs.readFileSync(responseOut, "utf8"));
    assert.ok(response.elementorDocument?.content?.length > 0);
  } finally {
    for (const file of [payloadOut, responseOut]) {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    }
  }
});
