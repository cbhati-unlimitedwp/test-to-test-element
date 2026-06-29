import { build } from "esbuild";

await build({
  entryPoints: ["code.ts"],
  bundle: true,
  format: "cjs",
  platform: "browser",
  // Figma's plugin JS engine does not reliably parse some ES2018+ syntax (e.g. object spread in bundles).
  // ES2015 output is verbose but maximizes runtime compatibility.
  target: ["es2015"],
  outfile: "code.js",
});
