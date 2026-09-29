// Bundles the adapter and its pinned TypeScript parser into one file, so it
// runs anywhere Node 24 runs, and can be embedded into Stele releases.
import { build } from "esbuild";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
await build({
  entryPoints: [path.join(root, "src", "main.ts")],
  outfile: path.join(root, "dist", "stele-language-typescript.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  banner: { js: "#!/usr/bin/env node" },
  legalComments: "external",
  minify: true,
  logLevel: "warning",
});
