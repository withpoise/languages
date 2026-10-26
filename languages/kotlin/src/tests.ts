import type { Node } from "web-tree-sitter";
import { bodyOf, hasToken, span, typeName, unquote } from "./declarations.ts";
import type { LineMap } from "./lines.ts";
import { childOfType, childrenOfType } from "./parser.ts";
import { compareText, type Test } from "./protocol.ts";

/** The annotations that make a method a test, by their last name segment. */
const testAnnotations = new Set(["Test", "ParameterizedTest", "RepeatedTest"]);

/** The package a file declares, as dotted text, or "" without one. */
export function packageName(root: Node): string {
  const header = childOfType(root, "package_header");
  const identifier = header === undefined ? undefined : childOfType(header, "identifier");
  return identifier === undefined ? "" : childrenOfType(identifier, "simple_identifier").map((part) => unquote(part.text)).join(".");
}

/** The last name segment of every annotation of a declaration, such as "Test" for `@org.junit.Test`. */
function annotationNames(node: Node): string[] {
  const modifiers = childOfType(node, "modifiers");
  const names: string[] = [];
  for (const annotation of modifiers === undefined ? [] : childrenOfType(modifiers, "annotation")) {
    const types = [
      ...childrenOfType(annotation, "user_type"),
      ...childrenOfType(annotation, "constructor_invocation").flatMap((call) => childrenOfType(call, "user_type")),
    ];
    for (const type of types) {
      const last = childrenOfType(type, "type_identifier").at(-1);
      if (last !== undefined) {
        names.push(last.text);
      }
    }
  }
  return names;
}

function isPrivate(node: Node): boolean {
  const modifiers = childOfType(node, "modifiers");
  return modifiers !== undefined && childrenOfType(modifiers, "visibility_modifier").some((modifier) => modifier.text === "private");
}

/**
 * Reports the JUnit tests of a test file: every class that declares a
 * non-private method annotated `@Test`, `@ParameterizedTest`, or
 * `@RepeatedTest` is a suite titled by its binary name, the package and the
 * class joined with `.` and enclosing classes joined with `$`, and each such
 * method is a test titled by its name, the `[class, method]` shape a Gradle
 * filter selects by. Objects, companion objects, and interfaces hold no
 * tests, but a class nested in an object is still found.
 *
 * @implements req.kotlinadapter.9c66baece2ae Report JUnit tests with their class and method
 */
export function collectTests(root: Node, lines: LineMap): Test[] {
  const found: Test[] = [];
  const visit = (node: Node, binaryName: string | undefined): void => {
    if (node.type !== "class_declaration" && node.type !== "object_declaration" && node.type !== "companion_object") {
      return;
    }
    const name = typeName(node);
    if (name === undefined) {
      return;
    }
    const prefix = packageName(root);
    const own = binaryName !== undefined ? `${binaryName}$${name}` : prefix === "" ? name : `${prefix}.${name}`;
    const body = bodyOf(node);
    const members = body?.children ?? [];
    const isClass = node.type === "class_declaration" && !hasToken(node, "interface");
    if (isClass) {
      const methods = members.filter(
        (member) =>
          member.type === "function_declaration" &&
          !isPrivate(member) &&
          annotationNames(member).some((annotation) => testAnnotations.has(annotation)),
      );
      if (methods.length > 0) {
        found.push({ kind: "suite", titlePath: [{ title: own }], ...span(node, lines) });
      }
      for (const method of methods) {
        const methodName = childOfType(method, "simple_identifier");
        if (methodName !== undefined) {
          found.push({ kind: "test", titlePath: [{ title: own }, { title: unquote(methodName.text) }], ...span(method, lines) });
        }
      }
    }
    for (const member of members) {
      visit(member, own);
    }
  };
  for (const node of root.children) {
    visit(node, undefined);
  }
  return found.sort(compareTests);
}

const kindOrder = ["suite", "test", "step"];

/** Compares exact titles by byte order, a shorter path first; every title here is exact. */
function compareTitlePaths(a: Test["titlePath"], b: Test["titlePath"]): number {
  for (let index = 0; index < Math.min(a.length, b.length); index++) {
    const order = compareText(a[index]?.title ?? "", b[index]?.title ?? "");
    if (order !== 0) {
      return order;
    }
  }
  return a.length - b.length;
}

function compareTests(a: Test, b: Test): number {
  return (
    a.line - b.line ||
    b.endLine - a.endLine ||
    kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
    compareTitlePaths(a.titlePath, b.titlePath)
  );
}
