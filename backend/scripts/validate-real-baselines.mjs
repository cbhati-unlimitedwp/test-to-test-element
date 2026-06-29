#!/usr/bin/env node
/**
 * Phase 0: validate real Figma baseline captures under baselines/captured/real/
 * Usage: node scripts/validate-real-baselines.mjs
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const realDir = path.resolve(__dirname, "../../baselines/captured/real");

function listPairs(dir) {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const files = fs.readdirSync(dir).filter((n) => n.endsWith("-payload.json"));
  return files.map((payloadName) => {
    const slug = payloadName.replace(/-payload\.json$/i, "");
    return {
      slug,
      payload: path.join(dir, payloadName),
      response: path.join(dir, `${slug}-elementor-response.json`),
    };
  });
}

function main() {
  const pairs = listPairs(realDir);
  if (pairs.length === 0) {
    console.log("No real baselines in baselines/captured/real/ yet.");
    console.log("Add <slug>-payload.json and <slug>-elementor-response.json per docs/BASELINE_CAPTURE.md");
    process.exit(0);
  }

  let ok = true;
  for (const { slug, payload, response } of pairs) {
    if (!fs.existsSync(response)) {
      console.error(`Missing response for ${slug}: ${response}`);
      ok = false;
      continue;
    }
    try {
      const p = JSON.parse(fs.readFileSync(payload, "utf8"));
      const r = JSON.parse(fs.readFileSync(response, "utf8"));
      if (!Array.isArray(p.selection) || p.selection.length === 0) {
        throw new Error("payload.selection empty");
      }
      const doc = r.elementorDocument || r.document;
      if (!doc?.content?.length) {
        throw new Error("response missing elementorDocument.content");
      }
      console.log(`OK ${slug}`);
    } catch (err) {
      console.error(`FAIL ${slug}: ${err.message}`);
      ok = false;
    }
  }
  process.exit(ok ? 0 : 1);
}

main();
