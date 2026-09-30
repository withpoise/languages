// Bundles the adapter and its pinned TypeScript parser into one file, so it
// runs anywhere Node 24 runs, and can be embedded into Stele releases.
//
//   node scripts/build.mts [--out <file>]   default: dist/stele-language-typescript.cjs
import { build } from "esbuild";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const outIndex = process.argv.indexOf("--out");
const outfile = outIndex === -1 ? path.join(root, "dist", "stele-language-typescript.cjs") : path.resolve(process.argv[outIndex + 1] ?? "");
await build({
  entryPoints: [path.join(root, "src", "main.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  banner: { js: "#!/usr/bin/env node" },
  legalComments: "external",
  minify: true,
  logLevel: "warning",
});
