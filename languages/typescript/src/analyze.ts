import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { bindingLine, codeLines, collectComments, findAnnotations } from "./comments.ts";
import { collectDeclarations } from "./declarations.ts";
import { collectDependencies, Resolver } from "./dependencies.ts";
import { LineMap } from "./lines.ts";
import { type AnalyzeRequest, type Annotation, compareText, type FileResult, protocolVersion } from "./protocol.ts";
import { collectTests } from "./tests.ts";

export const adapter = { name: "stele-typescript", version: "0.1.0" };

/** The languages this adapter describes, each with its script kind by extension. */
export const languages: { id: string; extensions: Record<string, ts.ScriptKind> }[] = [
  { id: "javascript", extensions: { ".cjs": ts.ScriptKind.JS, ".js": ts.ScriptKind.JS, ".jsx": ts.ScriptKind.JSX, ".mjs": ts.ScriptKind.JS } },
  { id: "typescript", extensions: { ".cts": ts.ScriptKind.TS, ".mts": ts.ScriptKind.TS, ".ts": ts.ScriptKind.TS, ".tsx": ts.ScriptKind.TSX } },
];

export function describe(): object {
  return {
    protocolVersion,
    adapter,
    protocolVersions: [protocolVersion],
    languages: languages.map((language) => ({ id: language.id, extensions: Object.keys(language.extensions).sort(compareText) })),
  };
}

/** @implements req.typescriptadapter.e20869538084 Map extensions to languages */
function languageOf(file: string): { id: string; kind: ts.ScriptKind } | undefined {
  const extension = path.posix.extname(file).toLowerCase();
  for (const language of languages) {
    const kind = language.extensions[extension];
    if (kind !== undefined) {
      return { id: language.id, kind };
    }
  }
  return undefined;
}

/**
 * A test file by the TypeScript and JavaScript convention: its name contains
 * `.test.` or `.spec.`.
 *
 * @implements req.typescriptadapter.e20869538084 Classify files by name
 */
export function isTestFile(file: string): boolean {
  const name = path.posix.basename(file);
  return name.includes(".test.") || name.includes(".spec.");
}

interface ParseDiagnostics {
  parseDiagnostics?: readonly ts.DiagnosticWithLocation[];
}

/**
 * Analyzes one file, or reports why it cannot be analyzed.
 *
 * @implements req.typescriptadapter.f5f52063323f Report syntax errors per file
 * @implements req.typescriptadapter.6b12db504071 Bind annotations by the protocol's rule
 */
function analyzeFile(request: AnalyzeRequest, file: AnalyzeRequest["files"][number], resolver: Resolver): FileResult {
  const language = languageOf(file.path);
  if (language === undefined) {
    const extension = path.posix.extname(file.path) || "(none)";
    return { path: file.path, error: { code: "unsupported", message: `the extension ${extension} belongs to no language of the adapter` } };
  }
  let text = file.content;
  if (text === undefined) {
    try {
      text = readFileSync(path.join(request.root, ...file.path.split("/")), "utf8");
    } catch (error) {
      return { path: file.path, error: { code: "unreadable", message: (error as Error).message } };
    }
  }
  const source = ts.createSourceFile(file.path, text, ts.ScriptTarget.Latest, true, language.kind);
  const lines = new LineMap(text);
  const diagnostic = (source as unknown as ParseDiagnostics).parseDiagnostics?.[0];
  if (diagnostic !== undefined) {
    return {
      path: file.path,
      error: {
        code: "syntax",
        message: ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
        line: lines.line(diagnostic.start),
      },
    };
  }
  const role = isTestFile(file.path) ? "test" : "code";
  const declarations = collectDeclarations(source, lines);
  const tests = role === "test" ? collectTests(source, lines) : [];
  const comments = collectComments(source);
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
    dependencies: collectDependencies(source, lines, file.path, resolver),
  };
}

/** Analyzes the files of a request; the response lists them by path whatever the request's order. */
export function analyze(request: AnalyzeRequest): object {
  const resolver = new Resolver(request.root);
  const files = [...request.files].sort((a, b) => compareText(a.path, b.path));
  const results = files.map((file) => analyzeFile(request, file, resolver));
  const requested = new Set(request.files.map((file) => file.path));
  const inputs = [...resolver.inputs].filter((input) => !requested.has(input)).sort(compareText);
  return { protocolVersion, adapter, files: results, inputs };
}
