// The bundle's replacement for src/wasm.ts: esbuild's binary loader embeds
// both WebAssembly files in the bundle.
import runtime from "web-tree-sitter/web-tree-sitter.wasm";
import grammar from "../grammar/tree-sitter-kotlin.wasm";

export function runtimeWasm(): Uint8Array {
  return runtime;
}

export function grammarWasm(): Uint8Array {
  return grammar;
}
