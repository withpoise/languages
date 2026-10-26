// The parser runtime's and the grammar's WebAssembly, read from disk when the
// adapter runs from its sources. The bundle replaces this module with
// scripts/wasm-embedded.ts, which holds both, so the built file reads no
// other file.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);

export function runtimeWasm(): Uint8Array {
  return readFileSync(require.resolve("web-tree-sitter/web-tree-sitter.wasm"));
}

export function grammarWasm(): Uint8Array {
  return readFileSync(path.join(import.meta.dirname, "..", "grammar", "tree-sitter-kotlin.wasm"));
}
