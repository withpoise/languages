import type { Node } from "web-tree-sitter";
import type { LineMap } from "./lines.ts";

export interface CommentRange {
  pos: number;
  end: number;
  multiLine: boolean;
}

/**
 * Finds every comment of a parsed file: the grammar's line and block comment
 * nodes, including KDoc and nested block comments. String literals, raw
 * strings, and templates are nodes of their own, so text inside them is
 * never a comment.
 *
 * @implements req.kotlinadapter.f915575b032b Comments come from the parser, never from text
 */
export function collectComments(root: Node): CommentRange[] {
  const found: CommentRange[] = [];
  const visit = (node: Node): void => {
    if (node.type === "line_comment" || node.type === "multiline_comment") {
      found.push({ pos: node.startIndex, end: node.endIndex, multiLine: node.type === "multiline_comment" });
      return;
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(root);
  return found.sort((a, b) => a.pos - b.pos);
}

/**
 * Marks the lines that hold code: a line whose non-whitespace content is only
 * comments holds none. Index 0 is unused.
 */
export function codeLines(lines: LineMap, comments: CommentRange[]): boolean[] {
  // Blank every comment character except line breaks, by UTF-16 offset.
  const blanked = lines.text.split("");
  for (const comment of comments) {
    for (let offset = comment.pos; offset < comment.end; offset++) {
      if (blanked[offset] !== "\n") {
        blanked[offset] = " ";
      }
    }
  }
  const code = blanked.join("").split("\n");
  return [false, ...code.map((line) => line.trim() !== "")];
}

/**
 * The line an annotation binds from: the first line after it that holds code,
 * skipping comment-only lines and at most six blank lines; 0 when there is
 * none.
 */
export function bindingLine(lines: LineMap, hasCode: boolean[], annotationLine: number): number {
  let blank = 0;
  for (let line = annotationLine + 1; line <= lines.count; line++) {
    if (lines.lineText(line).trim() === "") {
      blank++;
      if (blank > 6) {
        return 0;
      }
      continue;
    }
    if (hasCode[line] === true) {
      return line;
    }
  }
  return 0;
}

export interface FoundAnnotation {
  tag: string;
  text: string;
  offset: number;
}

const markerWhitespace = new Set([" ", "\t"]);

/**
 * Finds the requested annotations of one comment: `@` and a tag followed by
 * spaces or tabs and a character that is not whitespace. Each text ends at
 * the end of its line, the next annotation, or the comment's closing
 * delimiter.
 */
export function findAnnotations(text: string, comment: CommentRange, tags: string[]): FoundAnnotation[] {
  const start = comment.pos + 2;
  const end = comment.multiLine ? comment.end - 2 : comment.end;
  const markers: { at: number; textStart: number; tag: string }[] = [];
  for (let at = text.indexOf("@", start); at !== -1 && at < end; at = text.indexOf("@", at + 1)) {
    for (const tag of tags) {
      if (!text.startsWith(tag, at + 1) || at + 1 + tag.length > end) {
        continue;
      }
      let textStart = at + 1 + tag.length;
      while (textStart < end && markerWhitespace.has(text[textStart] ?? "")) {
        textStart++;
      }
      const next = text[textStart] ?? "";
      if (textStart === at + 1 + tag.length || textStart >= end || next.trim() === "") {
        continue;
      }
      markers.push({ at, textStart, tag });
    }
  }
  return markers.map((marker, index) => {
    let stop = end;
    const newline = text.indexOf("\n", marker.textStart);
    if (newline !== -1 && newline < stop) {
      stop = newline;
    }
    const following = markers[index + 1];
    if (following !== undefined && following.at < stop) {
      stop = following.at;
    }
    return { tag: marker.tag, text: text.slice(marker.textStart, stop).trimEnd(), offset: marker.at };
  });
}
