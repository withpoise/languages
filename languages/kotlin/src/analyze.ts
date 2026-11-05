import { readFileSync } from "node:fs";
import path from "node:path";
import { bindingLine, codeLines, collectComments, findAnnotations } from "./comments.ts";
import { collectDeclarations } from "./declarations.ts";
import { collectDependencies, isTestSourceSet, Resolver } from "./dependencies.ts";
import { LineMap } from "./lines.ts";
import { firstSyntaxError, parse } from "./parser.ts";
import { type AnalyzeRequest, type Annotation, compareText, type FileResult, protocolVersion } from "./protocol.ts";
import { collectTests } from "./tests.ts";

export const adapter = { name: "stele-kotlin", version: "0.1.0" };

export const language = { id: "kotlin", extensions: [".kt", ".kts"] };

/** @implements req.kotlinadapter.12bf19d2554f Describe the Kotlin language */
export function describe(): object {
  return { protocolVersion, adapter, protocolVersions: [protocolVersion], languages: [language] };
}

/**
 * A test file by Gradle's convention: a folder named `src` followed by the
 * folder of a test source set, such as `src/test/` or `src/androidTest/`.
 *
 * @implements req.kotlinadapter.12bf19d2554f Classify files by their source sets
 */
export function isTestFile(file: string): boolean {
  const segments = file.split("/");
  return segments.some((segment, index) => segment === "src" && index + 2 < segments.length && isTestSourceSet(segments[index + 1] ?? ""));
}

/**
 * Analyzes one file, or reports why it cannot be analyzed.
 *
 * @implements req.kotlinadapter.5bb7e1e3527a Analyze unsaved content and report file errors
 * @implements req.kotlinadapter.f915575b032b Bind annotations by the protocol's rule
 */
async function analyzeFile(request: AnalyzeRequest, file: AnalyzeRequest["files"][number], resolver: Resolver): Promise<FileResult> {
  const extension = path.posix.extname(file.path).toLowerCase();
  if (!language.extensions.includes(extension)) {
    return {
      path: file.path,
      error: { code: "unsupported", message: `the extension ${extension || "(none)"} belongs to no language of the adapter` },
    };
  }
  let text = file.content;
  if (text === undefined) {
    try {
      text = readFileSync(path.join(request.root, ...file.path.split("/")), "utf8");
    } catch (error) {
      // The message never names the host path of the root.
      const code = (error as NodeJS.ErrnoException).code;
      const message = code === "ENOENT" ? "the file does not exist" : `the file cannot be read (${code ?? "unknown error"})`;
      return { path: file.path, error: { code: "unreadable", message } };
    }
  }
  const tree = await parse(text);
  try {
    const lines = new LineMap(text);
    const error = firstSyntaxError(tree.rootNode);
    if (error !== undefined) {
      const message = error.isMissing || error.text.length === 0 ? `expected ${error.type}` : `unexpected ${JSON.stringify(error.text.slice(0, 40))}`;
      return { path: file.path, error: { code: "syntax", message, line: lines.line(error.startIndex) } };
    }
    const role = isTestFile(file.path) ? "test" : "code";
    const declarations = collectDeclarations(tree.rootNode, lines);
    const tests = role === "test" ? collectTests(tree.rootNode, lines) : [];
    const comments = collectComments(tree.rootNode);
    const hasCode = codeLines(lines, comments);
    const annotations: Annotation[] = [];
    for (const comment of comments) {
      for (const found of findAnnotations(text, comment, request.tags)) {
        const line = lines.line(found.offset);
        const target = bindingLine(lines, hasCode, line);
        const inventory: { line: number }[] = role === "test" ? tests : declarations;
        const index = target === 0 ? -1 : inventory.findIndex((entry) => entry.line === target);
        annotations.push({
          tag: found.tag,
          text: found.text,
          line,
          column: lines.column(found.offset),
          binding: index === -1 ? null : role === "test" ? { test: index } : { declaration: index },
        });
      }
    }
    annotations.sort((a, b) => a.line - b.line || a.column - b.column);
    return {
      path: file.path,
      language: language.id,
      role,
      declarations,
      tests,
      annotations,
      dependencies: collectDependencies(tree.rootNode, lines, file.path, resolver),
    };
  } finally {
    tree.delete();
  }
}

/** Analyzes the files of a request; the response lists them by path whatever the request's order. */
export async function analyze(request: AnalyzeRequest): Promise<object> {
  const resolver = new Resolver(request.root);
  const files = [...request.files].sort((a, b) => compareText(a.path, b.path));
  const results: FileResult[] = [];
  for (const file of files) {
    results.push(await analyzeFile(request, file, resolver));
  }
  const requested = new Set(request.files.map((file) => file.path));
  const inputs = [...resolver.inputs].filter((input) => !requested.has(input)).sort(compareText);
  return { protocolVersion, adapter, files: results, inputs };
}
