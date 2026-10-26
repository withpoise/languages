// Bundles the adapter, the pinned parser runtime, and the pinned grammar into
// one file, so it runs anywhere Node 24 runs and reads no other file.
//
//   node scripts/build.mts [--out <file>]   default: dist/stele-language-kotlin.cjs
import { build, type Plugin } from "esbuild";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
const outIndex = process.argv.indexOf("--out");
const outfile = outIndex === -1 ? path.join(root, "dist", "stele-language-kotlin.cjs") : path.resolve(process.argv[outIndex + 1] ?? "");

// The bundle embeds both WebAssembly files instead of reading them, and uses
// the parser runtime's CommonJS build, which needs no import.meta.
const embed: Plugin = {
  name: "embed-wasm",
  setup(builder) {
    builder.onResolve({ filter: /^\.\/wasm\.ts$/ }, () => ({ path: path.join(root, "scripts", "wasm-embedded.ts") }));
    builder.onResolve({ filter: /^web-tree-sitter$/ }, () => ({ path: require.resolve("web-tree-sitter") }));
    builder.onResolve({ filter: /^web-tree-sitter\/web-tree-sitter\.wasm$/ }, () => ({
      path: require.resolve("web-tree-sitter/web-tree-sitter.wasm"),
    }));
  },
};

await build({
  entryPoints: [path.join(root, "src", "main.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  banner: { js: "#!/usr/bin/env node" },
  loader: { ".wasm": "binary" },
  plugins: [embed],
  legalComments: "external",
  minify: true,
  logLevel: "warning",
});
