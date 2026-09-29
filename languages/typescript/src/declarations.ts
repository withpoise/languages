import ts from "typescript";
import type { LineMap } from "./lines.ts";
import { compareText, type Declaration, type DeclarationKind } from "./protocol.ts";

interface Context {
  source: ts.SourceFile;
  lines: LineMap;
  exportedNames: Set<string>;
  found: Declaration[];
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind);
}

function isExported(node: ts.Node): boolean {
  return hasModifier(node, ts.SyntaxKind.ExportKeyword);
}

function isDefault(node: ts.Node): boolean {
  return hasModifier(node, ts.SyntaxKind.DefaultKeyword);
}

/** Removes parentheses, `as`, `satisfies`, non-null assertions, and type assertions. */
export function unwrap(expression: ts.Expression): ts.Expression {
  let current = expression;
  for (;;) {
    if (
      ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression(current)
    ) {
      current = current.expression;
      continue;
    }
    return current;
  }
}

function isFunctionValue(expression: ts.Expression | undefined): boolean {
  if (expression === undefined) {
    return false;
  }
  const value = unwrap(expression);
  return ts.isArrowFunction(value) || ts.isFunctionExpression(value);
}

/** The static name of a member or property, or undefined for a computed one. */
function memberName(name: ts.PropertyName | undefined): string | undefined {
  if (name === undefined) {
    return undefined;
  }
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) || ts.isPrivateIdentifier(name)) {
    return name.text;
  }
  return undefined;
}

function add(context: Context, kind: DeclarationKind, name: string, exported: boolean, start: number, end: number) {
  context.found.push({
    kind,
    name,
    exported,
    line: context.lines.line(start),
    endLine: context.lines.line(end),
  });
}

/** The names a file exports through `export { … }` lists and `export default name`. */
function exportedNames(source: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const statement of source.statements) {
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier === undefined &&
      statement.exportClause !== undefined &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        names.add((element.propertyName ?? element.name).text);
      }
    }
    if (ts.isExportAssignment(statement)) {
      const value = unwrap(statement.expression);
      if (ts.isIdentifier(value)) {
        names.add(value.text);
      }
    }
  }
  return names;
}

/**
 * Lists the declarations of a file as the protocol's TypeScript notes define
 * them, in the protocol's order.
 *
 * @implements req.typescriptadapter.b0c333909baa
 */
export function collectDeclarations(source: ts.SourceFile, lines: LineMap): Declaration[] {
  const context: Context = { source, lines, exportedNames: exportedNames(source), found: [] };
  const statements = source.statements;
  for (let index = 0; index < statements.length; index++) {
    const statement = statements[index];
    if (statement === undefined) {
      continue;
    }
    if (ts.isFunctionDeclaration(statement)) {
      index = addFunction(context, statements, index);
    } else if (ts.isClassDeclaration(statement)) {
      addClass(context, statement);
    } else if (ts.isInterfaceDeclaration(statement)) {
      addNamed(context, statement, "interface", statement.name.text);
    } else if (ts.isTypeAliasDeclaration(statement)) {
      addNamed(context, statement, "type", statement.name.text);
    } else if (ts.isEnumDeclaration(statement)) {
      addNamed(context, statement, "enum", statement.name.text);
    } else if (ts.isModuleDeclaration(statement) && ts.isIdentifier(statement.name)) {
      addNamed(context, statement, "namespace", statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      addVariables(context, statement);
    } else if (ts.isExportAssignment(statement)) {
      addDefaultExpression(context, statement);
    }
  }
  return context.found.sort(compareDeclarations);
}

export function compareDeclarations(a: Declaration, b: Declaration): number {
  return a.line - b.line || b.endLine - a.endLine || compareText(a.name, b.name) || compareText(a.kind, b.kind);
}

function addNamed(context: Context, node: ts.Node, kind: DeclarationKind, name: string): void {
  const exported = isExported(node) || context.exportedNames.has(name);
  add(context, kind, name, exported, node.getStart(context.source), node.end);
}

/**
 * Adds a function and its overload signatures as one declaration, from the
 * first signature to the implementation, and returns the index of its last
 * statement.
 */
function addFunction(context: Context, statements: ts.NodeArray<ts.Statement>, index: number): number {
  const first = statements[index] as ts.FunctionDeclaration;
  const name = first.name?.text ?? "default";
  let last = index;
  while (first.name !== undefined) {
    const current = statements[last] as ts.FunctionDeclaration;
    const next = statements[last + 1];
    if (current.body !== undefined || next === undefined || !ts.isFunctionDeclaration(next) || next.name?.text !== name) {
      break;
    }
    last++;
  }
  const end = (statements[last] as ts.FunctionDeclaration).end;
  const exported = isExported(first) || context.exportedNames.has(name);
  add(context, "function", name, exported, first.getStart(context.source), end);
  addNested(context, name, statements[last] as ts.FunctionDeclaration);
  return last;
}

function addClass(context: Context, node: ts.ClassDeclaration): void {
  const name = node.name?.text ?? "default";
  const exported = isExported(node) || isDefault(node) || context.exportedNames.has(name);
  add(context, "class", name, exported, node.getStart(context.source), node.end);
  const members = node.members;
  for (let index = 0; index < members.length; index++) {
    const member = members[index];
    if (member === undefined) {
      continue;
    }
    const own = memberName(member.name);
    if (own === undefined) {
      continue;
    }
    let kind: DeclarationKind;
    let last = index;
    if (ts.isMethodDeclaration(member)) {
      kind = "method";
      // Overload signatures and the implementation are one declaration.
      while (
        (members[last] as ts.MethodDeclaration).body === undefined &&
        members[last + 1] !== undefined &&
        ts.isMethodDeclaration(members[last + 1] as ts.ClassElement) &&
        memberName(members[last + 1]?.name) === own
      ) {
        last++;
      }
    } else if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
      kind = "method";
    } else if (ts.isPropertyDeclaration(member)) {
      kind = isFunctionValue(member.initializer) ? "method" : "field";
    } else {
      continue;
    }
    const isPrivate = hasModifier(member, ts.SyntaxKind.PrivateKeyword) || ts.isPrivateIdentifier(member.name);
    const end = (members[last] as ts.ClassElement).end;
    add(context, kind, `${name}.${own}`, exported && !isPrivate, member.getStart(context.source), end);
    const body = ts.isPropertyDeclaration(member) ? functionValue(member.initializer) : (members[last] as ts.MethodDeclaration);
    addNested(context, `${name}.${own}`, body);
    index = last;
  }
}

function addVariables(context: Context, statement: ts.VariableStatement): void {
  const declarations = statement.declarationList.declarations;
  const constant = (statement.declarationList.flags & ts.NodeFlags.Const) !== 0;
  for (const declaration of declarations) {
    if (!ts.isIdentifier(declaration.name)) {
      continue;
    }
    const name = declaration.name.text;
    const exported = isExported(statement) || context.exportedNames.has(name);
    const kind: DeclarationKind = isFunctionValue(declaration.initializer)
      ? "function"
      : constant
        ? "constant"
        : "variable";
    const single = declarations.length === 1;
    const start = single ? statement.getStart(context.source) : declaration.getStart(context.source);
    add(context, kind, name, exported, start, single ? statement.end : declaration.end);
    addNested(context, name, functionValue(declaration.initializer));
    addProperties(context, name, exported, declaration.initializer);
  }
}

/**
 * Adds the entries of the object literal that initializes a variable,
 * directly or as the first argument of a call.
 */
function addProperties(context: Context, container: string, exported: boolean, initializer?: ts.Expression): void {
  if (initializer === undefined) {
    return;
  }
  let value = unwrap(initializer);
  if (ts.isCallExpression(value) && value.arguments[0] !== undefined) {
    value = unwrap(value.arguments[0]);
  }
  if (!ts.isObjectLiteralExpression(value)) {
    return;
  }
  for (const property of value.properties) {
    const own = memberName(property.name);
    if (own === undefined) {
      continue;
    }
    let kind: DeclarationKind;
    if (ts.isMethodDeclaration(property) || ts.isGetAccessorDeclaration(property) || ts.isSetAccessorDeclaration(property)) {
      kind = "method";
    } else if (ts.isPropertyAssignment(property)) {
      kind = isFunctionValue(property.initializer) ? "method" : "property";
    } else if (ts.isShorthandPropertyAssignment(property)) {
      kind = "property";
    } else {
      continue;
    }
    add(context, kind, `${container}.${own}`, exported, property.getStart(context.source), property.end);
    const fn = ts.isPropertyAssignment(property)
      ? functionValue(property.initializer)
      : ts.isShorthandPropertyAssignment(property)
        ? undefined
        : property;
    addNested(context, `${container}.${own}`, fn);
  }
}

/** The function a declaration's value is, when it is one. */
function functionValue(expression: ts.Expression | undefined): ts.FunctionLikeDeclaration | undefined {
  if (expression === undefined) {
    return undefined;
  }
  const value = unwrap(expression);
  return ts.isArrowFunction(value) || ts.isFunctionExpression(value) ? value : undefined;
}

/**
 * Adds the functions declared inside a function's body, at any depth, as
 * `container.name`: function declarations and variables initialized with a
 * function. None is exported. Classes inside a body are not entered.
 */
function addNested(context: Context, container: string, fn: ts.FunctionLikeDeclaration | undefined): void {
  const body = fn?.body;
  if (body === undefined) {
    return;
  }
  const visit = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      return;
    }
    if (ts.isFunctionDeclaration(node) && node.name !== undefined && node.body !== undefined) {
      const name = `${container}.${node.name.text}`;
      add(context, "function", name, false, node.getStart(context.source), node.end);
      addNested(context, name, node);
      return;
    }
    if (ts.isVariableStatement(node)) {
      const declarations = node.declarationList.declarations;
      for (const declaration of declarations) {
        const value = functionValue(declaration.initializer);
        if (value === undefined || !ts.isIdentifier(declaration.name)) {
          if (declaration.initializer !== undefined) {
            visit(declaration.initializer);
          }
          continue;
        }
        const name = `${container}.${declaration.name.text}`;
        const single = declarations.length === 1;
        const start = single ? node.getStart(context.source) : declaration.getStart(context.source);
        add(context, "function", name, false, start, single ? node.end : declaration.end);
        addNested(context, name, value);
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
}

/** `export default` of an expression: a function, a class, or another value that is not a name. */
function addDefaultExpression(context: Context, statement: ts.ExportAssignment): void {
  const value = unwrap(statement.expression);
  if (ts.isIdentifier(value)) {
    return;
  }
  const kind: DeclarationKind = isFunctionValue(value) ? "function" : ts.isClassExpression(value) ? "class" : "constant";
  add(context, kind, "default", true, statement.getStart(context.source), statement.end);
  addNested(context, "default", functionValue(value));
}
