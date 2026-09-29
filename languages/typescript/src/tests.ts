import ts from "typescript";
import { unwrap } from "./declarations.ts";
import type { LineMap } from "./lines.ts";
import { compareText, type Test, type TestKind, type Title } from "./protocol.ts";

const modifiers = new Set([
  "only",
  "skip",
  "todo",
  "fixme",
  "fails",
  "concurrent",
  "sequential",
  "serial",
  "parallel",
  "shuffle",
]);
const kindOrder: TestKind[] = ["suite", "test", "step"];

interface TestCall {
  kind: TestKind;
  template: boolean;
}

/** The names of a property-access chain, root first, or undefined for another expression. */
function chainNames(expression: ts.Expression): string[] | undefined {
  const value = unwrap(expression);
  if (ts.isIdentifier(value)) {
    return [value.text];
  }
  if (ts.isPropertyAccessExpression(value) && ts.isIdentifier(value.name)) {
    const head = chainNames(value.expression);
    return head === undefined ? undefined : [...head, value.name.text];
  }
  return undefined;
}

/**
 * Recognizes `test(…)`, `it(…)`, `describe(…)`, `test.describe(…)`, and
 * `test.step(…)` with modifiers, and `….each(table)(…)` or `….for(table)(…)`.
 */
function testCall(call: ts.CallExpression): TestCall | undefined {
  let callee: ts.Expression = unwrap(call.expression);
  let template = false;
  if (ts.isCallExpression(callee)) {
    const table = chainNames(callee.expression);
    const last = table?.at(-1);
    if (table === undefined || (last !== "each" && last !== "for")) {
      return undefined;
    }
    template = true;
    callee = (unwrap(callee.expression) as ts.PropertyAccessExpression).expression;
  }
  const names = chainNames(callee);
  if (names === undefined) {
    return undefined;
  }
  const [root, ...rest] = names;
  let kind: TestKind;
  let modifiersFrom = 0;
  if (root === "describe") {
    kind = "suite";
  } else if (root === "test" && rest[0] === "describe") {
    kind = "suite";
    modifiersFrom = 1;
  } else if (root === "test" && rest[0] === "step") {
    kind = "step";
    modifiersFrom = 1;
  } else if (root === "test" || root === "it") {
    kind = "test";
  } else {
    return undefined;
  }
  if (!rest.slice(modifiersFrom).every((name) => modifiers.has(name))) {
    return undefined;
  }
  return { kind, template };
}

/** The top-level `const` names initialized with a string, for titles given by name. */
function constantTitles(source: ts.SourceFile): Map<string, string> {
  const titles = new Map<string, string>();
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement) || (statement.declarationList.flags & ts.NodeFlags.Const) === 0) {
      continue;
    }
    for (const declaration of statement.declarationList.declarations) {
      const value = declaration.initializer === undefined ? undefined : unwrap(declaration.initializer);
      if (
        ts.isIdentifier(declaration.name) &&
        value !== undefined &&
        (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value))
      ) {
        titles.set(declaration.name.text, value.text);
      }
    }
  }
  return titles;
}

/** The exact title of a call's first argument, or null when it cannot be known. */
function titleOf(argument: ts.Expression, constants: Map<string, string>): string | null {
  const value = unwrap(argument);
  let title: string | undefined;
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
    title = value.text;
  } else if (ts.isIdentifier(value)) {
    title = constants.get(value.text);
  }
  return title === undefined || title === "" ? null : title;
}

/** The node whose lines a test call has: its statement, with a leading `await` or `void`. */
function statementOf(call: ts.CallExpression): ts.Node {
  let node: ts.Node = call;
  while (
    ts.isAwaitExpression(node.parent) ||
    ts.isVoidExpression(node.parent) ||
    ts.isParenthesizedExpression(node.parent)
  ) {
    node = node.parent;
  }
  return ts.isExpressionStatement(node.parent) ? node.parent : node;
}

/**
 * Lists the suites, tests, and steps of a test file in the protocol's order.
 *
 * @implements req.typescriptadapter.6e1ad4a19e1b
 */
export function collectTests(source: ts.SourceFile, lines: LineMap): Test[] {
  const constants = constantTitles(source);
  const found: Test[] = [];
  const visit = (node: ts.Node, path: Title[]): void => {
    let inner = path;
    if (ts.isCallExpression(node)) {
      const call = testCall(node);
      const argument = node.arguments[0];
      const titled =
        argument !== undefined && !ts.isArrowFunction(unwrap(argument)) && !ts.isFunctionExpression(unwrap(argument));
      if (call !== undefined && titled) {
        const title = titleOf(argument, constants);
        const segment: Title = title !== null && call.template ? { title, template: true } : { title };
        inner = [...path, segment];
        const statement = statementOf(node);
        found.push({
          kind: call.kind,
          titlePath: inner,
          line: lines.line(statement.getStart(source)),
          endLine: lines.line(statement.end),
        });
      }
    }
    ts.forEachChild(node, (child) => {
      visit(child, inner);
    });
  };
  visit(source, []);
  return found.sort(compareTests);
}

function compareTitles(a: Title, b: Title): number {
  if (a.title === null || b.title === null) {
    return Number(a.title !== null) - Number(b.title !== null);
  }
  return compareText(a.title, b.title) || Number(a.template === true) - Number(b.template === true);
}

function compareTitlePaths(a: Title[], b: Title[]): number {
  for (let index = 0; index < Math.min(a.length, b.length); index++) {
    const order = compareTitles(a[index] as Title, b[index] as Title);
    if (order !== 0) {
      return order;
    }
  }
  return a.length - b.length;
}

export function compareTests(a: Test, b: Test): number {
  return (
    a.line - b.line ||
    b.endLine - a.endLine ||
    kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
    compareTitlePaths(a.titlePath, b.titlePath)
  );
}
