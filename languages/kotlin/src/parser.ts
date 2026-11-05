// The Kotlin parser: web-tree-sitter with the pinned grammar, loaded once per
// process.
import { Language, type Node, Parser, type Tree } from "web-tree-sitter";
import { grammarWasm, runtimeWasm } from "./wasm.ts";

let parser: Promise<Parser> | undefined;

async function load(): Promise<Parser> {
  await Parser.init({ wasmBinary: runtimeWasm() });
  const created = new Parser();
  created.setLanguage(await Language.load(grammarWasm()));
  return created;
}

/** Parses Kotlin source text, including annotated function types via the recorded grammar patches. */
// @implements req.kotlinfunctiontypes.bef600505467
export async function parse(text: string): Promise<Tree> {
  parser ??= load();
  const tree = (await parser).parse(text);
  if (tree === null) {
    throw new Error("the Kotlin parser returned no tree");
  }
  return tree;
}

/**
 * The first node where the file does not parse: an error node, or a token
 * the parser had to assume. The grammar assumes a zero-width automatic
 * semicolon at the end of valid one-line bodies such as
 * `object Prices { val base = 1 }`, so that one is no error.
 */
export function firstSyntaxError(root: Node): Node | undefined {
  if (!root.hasError) {
    return undefined;
  }
  const visit = (node: Node): Node | undefined => {
    if (node.isError || (node.isMissing && node.type !== "_automatic_semicolon")) {
      return node;
    }
    if (!node.hasError) {
      return undefined;
    }
    // A missing hidden token (such as _alpha_identifier after a function-type
    // arrow) is not exposed as a child by web-tree-sitter. Its empty visible
    // leaf still carries hasError, and must not silently become a valid file.
    if (node.childCount === 0 && node.startIndex === node.endIndex) {
      return node;
    }
    for (const child of node.children) {
      const found = visit(child);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };
  return visit(root);
}

/** The node's children of a type, in order. */
export function childrenOfType(node: Node, type: string): Node[] {
  return node.children.filter((child) => child.type === type);
}

/** The node's first child of a type. */
export function childOfType(node: Node, type: string): Node | undefined {
  return node.children.find((child) => child.type === type);
}
