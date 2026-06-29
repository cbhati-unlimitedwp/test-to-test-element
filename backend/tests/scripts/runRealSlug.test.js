const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const { PNG } = require("pngjs");

const backendDir = path.resolve(__dirname, "../..");
const fixturesDir = path.resolve(__dirname, "../fixtures");
const datasetDir = path.join(backendDir, "dataset", "test-run-real-slug");

function solidPngFile(filePath, w, h) {
  const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (w * y + x) << 2;
      png.data[idx] = 90;
      png.data[idx + 1] = 110;
      png.data[idx + 2] = 130;
      png.data[idx + 3] = 255;
    }
  }
  fs.writeFileSync(filePath, PNG.sync.write(png));
}

test("run-real-slug passes with full export and real-sized screenshots", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "run-real-slug-"));
  const payloadPath = path.join(tempRoot, "payload.json");
  const wpPng = path.join(tempRoot, "wp.png");
  const fixture = JSON.parse(fs.readFileSync(path.join(fixturesDir, "simple-heading-input.json"), "utf8"));

  solidPngFile(wpPng, 128, 128);
  const figmaBase64 = fs.readFileSync(wpPng).toString("base64");

  const payload = {
    ...fixture,
    exportProfile: "full",
    capabilities: ["layout-v2", "fallback-assets-v1"],
    figmaScreenshot: { format: "png", base64: figmaBase64 },
  };
  fs.writeFileSync(payloadPath, JSON.stringify(payload));

  if (fs.existsSync(datasetDir)) {
    fs.rmSync(datasetDir, { recursive: true, force: true });
  }

  try {
    execFileSync(
      process.execPath,
      [
        path.join(backendDir, "scripts/run-real-slug.cjs"),
        "--slug",
        "test-run-real-slug",
        "--payload",
        payloadPath,
        "--wp-screenshot",
        wpPng,
        "--skip-manifest",
        "--threshold",
        "0.8",
      ],
      { cwd: backendDir, stdio: "pipe" }
    );

    assert.ok(fs.existsSync(path.join(datasetDir, "acceptance-report.json")));
    assert.ok(fs.existsSync(path.join(datasetDir, "manual-review.md")));
    const qs = JSON.parse(fs.readFileSync(path.join(datasetDir, "quality-score.json"), "utf8"));
    assert.equal(qs.trustworthyVisualScore, true);
    assert.equal(qs.passedThreshold, true);
  } finally {
    if (fs.existsSync(datasetDir)) {
      fs.rmSync(datasetDir, { recursive: true, force: true });
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
