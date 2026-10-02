// Runs the built stele-swift executable the way Stele does: one request on
// standard input, one response on standard output.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after } from "node:test";

export const adapter = path.resolve(import.meta.dirname, "..", "dist", "stele-language-swift");

export interface Declaration {
  kind: string;
  name: string;
  exported: boolean;
  line: number;
  endLine: number;
}

export interface Test {
  kind: string;
  titlePath: { title: string | null; template?: boolean }[];
  line: number;
  endLine: number;
}

export interface Annotation {
  tag: string;
  text: string;
  line: number;
  column: number;
  binding: { declaration: number } | { test: number } | null;
}

export interface Dependency {
  specifier: string;
  kind: string;
  line: number;
  resolved: string | null;
}

export interface AnalyzedFile {
  path: string;
  language: string;
  role: string;
  declarations: Declaration[];
  tests: Test[];
  annotations: Annotation[];
  dependencies: Dependency[];
}

export interface FailedFile {
  path: string;
  error: { code: string; message: string; line?: number };
}

export interface Response {
  protocolVersion: number;
  files: (AnalyzedFile | FailedFile)[];
  inputs: string[];
}

export interface Exchange {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** Sends one request's bytes to the built adapter. */
export function exchange(input: string): Exchange {
  if (!existsSync(adapter)) {
    throw new Error(`${adapter} is not built; run pnpm --filter @stele/language-swift build`);
  }
  const result = spawnSync(adapter, [], { input, encoding: "utf8" });
  if (result.error !== undefined) {
    throw result.error;
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Analyzes files, given as content unless `null`, below a root. */
export function analyzeFiles(
  root: string,
  files: Record<string, string | null>,
  tags = ["implements", "verifies"],
): { response: Response; stdout: string } {
  const request = {
    protocolVersion: 1,
    operation: "analyze",
    root,
    tags,
    files: Object.entries(files).map(([filePath, content]) => (content === null ? { path: filePath } : { path: filePath, content })),
  };
  const result = exchange(JSON.stringify(request));
  if (result.status !== 0) {
    throw new Error(`the adapter exited with ${String(result.status)}: ${result.stdout}${result.stderr}`);
  }
  return { response: JSON.parse(result.stdout) as Response, stdout: result.stdout };
}

/** Analyzes files given as content, below a root that does not exist. */
export function analyzeText(files: Record<string, string>, tags?: string[]): Response {
  return analyzeFiles("/stele-languages-no-root", files, tags).response;
}

/** The analysis of one file given as content. */
export function analyzeOne(filePath: string, content: string, tags?: string[]): AnalyzedFile {
  const file = analyzeText({ [filePath]: content }, tags).files[0];
  if (file === undefined || "error" in file) {
    throw new Error(`${filePath} was not analyzed: ${JSON.stringify(file)}`);
  }
  return file;
}

/** Writes a project to a temporary directory, removed after the tests. */
export function writeProject(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "stele-swift-"));
  after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  for (const [filePath, content] of Object.entries(files)) {
    const absolute = path.join(root, ...filePath.split("/"));
    if (filePath.endsWith("/")) {
      mkdirSync(absolute, { recursive: true });
      continue;
    }
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

/** Each declaration as `kind name exported line`. */
export function declarationLines(file: AnalyzedFile): string[] {
  return file.declarations.map((declaration) => `${declaration.kind} ${declaration.name} ${String(declaration.exported)} ${String(declaration.line)}`);
}

/** Each test as `kind title/path`. */
export function testLines(file: AnalyzedFile): string[] {
  return file.tests.map((entry) => `${entry.kind} ${entry.titlePath.map((title) => title.title).join(" / ")}`);
}
