import type { Node } from "web-tree-sitter";
import type { LineMap } from "./lines.ts";
import { childOfType, childrenOfType } from "./parser.ts";
import { compareText, type Declaration, type DeclarationKind } from "./protocol.ts";

/** A name as Kotlin reads it, without the backticks of a quoted name. */
export function unquote(name: string): string {
  return name.length > 1 && name.startsWith("`") && name.endsWith("`") ? name.slice(1, -1) : name;
}

/** The text of a keyword token among the node's direct children, such as "interface". */
export function hasToken(node: Node, token: string): boolean {
  return node.children.some((child) => !child.isNamed && child.type === token);
}

function modifierTokens(node: Node, type: string): string[] {
  const modifiers = childOfType(node, "modifiers");
  return modifiers === undefined ? [] : childrenOfType(modifiers, type).map((modifier) => modifier.text);
}

/** Whether a declaration's own visibility is public or protected; no modifier is public. */
export function isVisible(node: Node): boolean {
  return !modifierTokens(node, "visibility_modifier").some((visibility) => visibility === "private" || visibility === "internal");
}

/** The declared name of a class, object, companion object, or type alias. */
export function typeName(node: Node): string | undefined {
  const name = childOfType(node, "type_identifier");
  if (name !== undefined) {
    return unquote(name.text);
  }
  return node.type === "companion_object" ? "Companion" : undefined;
}

/** The body that holds a class's, object's, or interface's members. */
export function bodyOf(node: Node): Node | undefined {
  return childOfType(node, "class_body") ?? childOfType(node, "enum_class_body");
}

function classKind(node: Node): DeclarationKind {
  if (hasToken(node, "interface")) {
    return "interface";
  }
  // The grammar reads "enum" before "class" as a keyword, not a modifier.
  return hasToken(node, "enum") || childOfType(node, "enum_class_body") !== undefined ? "enum" : "class";
}

/** The line of a node's first token, and of its last. */
export function span(node: Node, lines: LineMap): { line: number; endLine: number } {
  return { line: lines.line(node.startIndex), endLine: lines.line(Math.max(node.startIndex, node.endIndex - 1)) };
}

/**
 * The last node of a property: the grammar parses a getter or setter on its
 * own line as the property's next sibling.
 */
function lastAccessor(property: Node): Node {
  let last = property;
  for (let next = property.nextSibling; next !== null; next = next.nextSibling) {
    if (next.type === "getter" || next.type === "setter") {
      last = next;
    } else if (next.type !== "line_comment" && next.type !== "multiline_comment" && next.isNamed) {
      break;
    }
  }
  return last;
}

interface Container {
  name: string;
  exported: boolean;
}

/**
 * Reports the declarations of a Kotlin file: classes, interfaces, objects,
 * enums, type aliases, functions, and properties at top level (also the top
 * level of a script), and the members of every class, object, companion
 * object, interface, and enum class, named after their containers. A
 * declaration starts at its first annotation or modifier, which the node
 * includes, and never at the comments before it.
 *
 * @implements req.kotlinadapter.fe201ccbd0eb Report Kotlin declarations
 */
export function collectDeclarations(root: Node, lines: LineMap): Declaration[] {
  const found: Declaration[] = [];
  const add = (node: Node, kind: DeclarationKind, name: string, exported: boolean, last: Node = node): void => {
    found.push({ kind, name, exported, line: span(node, lines).line, endLine: span(last, lines).endLine });
  };
  const visit = (node: Node, container: Container | undefined): void => {
    const qualify = (name: string): string => (container === undefined ? name : `${container.name}.${name}`);
    const exported = (container?.exported ?? true) && isVisible(node);
    switch (node.type) {
      case "class_declaration":
      case "object_declaration":
      case "companion_object": {
        const name = typeName(node);
        if (name === undefined) {
          return;
        }
        const own: Container = { name: qualify(name), exported };
        add(node, node.type === "class_declaration" ? classKind(node) : "class", own.name, exported);
        const constructor = childOfType(node, "primary_constructor");
        for (const parameter of constructor === undefined ? [] : childrenOfType(constructor, "class_parameter")) {
          const parameterName = childOfType(parameter, "simple_identifier");
          if (childOfType(parameter, "binding_pattern_kind") !== undefined && parameterName !== undefined) {
            add(parameter, "property", `${own.name}.${unquote(parameterName.text)}`, exported && isVisible(parameter));
          }
        }
        const body = bodyOf(node);
        for (const member of body?.children ?? []) {
          visit(member, own);
        }
        return;
      }
      case "function_declaration": {
        const name = childOfType(node, "simple_identifier");
        if (name !== undefined) {
          add(node, container === undefined ? "function" : "method", qualify(unquote(name.text)), exported);
        }
        return;
      }
      case "property_declaration": {
        // A destructuring declaration has a multi_variable_declaration instead.
        const variable = childOfType(node, "variable_declaration");
        const name = variable === undefined ? undefined : childOfType(variable, "simple_identifier");
        if (name === undefined) {
          return;
        }
        const binding = childOfType(node, "binding_pattern_kind")?.text;
        const kind = container !== undefined ? "property" : binding === "var" ? "variable" : "constant";
        add(node, kind, qualify(unquote(name.text)), exported, lastAccessor(node));
        return;
      }
      case "type_alias": {
        const name = typeName(node);
        if (name !== undefined) {
          add(node, "type", qualify(name), exported);
        }
        return;
      }
      default:
        return;
    }
  };
  for (const node of root.children) {
    visit(node, undefined);
  }
  return found.sort(
    (a, b) => a.line - b.line || b.endLine - a.endLine || compareText(a.name, b.name) || compareText(a.kind, b.kind),
  );
}
