import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after } from "node:test";
import { analyze } from "../src/analyze.ts";
import type { AnalyzedFile, FileResult } from "../src/protocol.ts";

export interface Response {
  files: FileResult[];
  inputs: string[];
}

/** Analyzes files given as content, below a root that does not exist. */
export async function analyzeText(files: Record<string, string>, tags = ["implements", "verifies"]): Promise<Response> {
  return (await analyze({
    root: "/stele-languages-no-root",
    tags,
    files: Object.entries(files).map(([filePath, content]) => ({ path: filePath, content })),
  })) as Response;
}

/** The analysis of a file that must have been analyzed. */
export function analyzed(file: FileResult | undefined): AnalyzedFile {
  if (file === undefined || "error" in file) {
    throw new Error(`the file was not analyzed: ${JSON.stringify(file)}`);
  }
  return file;
}

/** The analysis of one file given as content. */
export async function analyzeOne(filePath: string, content: string, tags?: string[]): Promise<AnalyzedFile> {
  return analyzed((await analyzeText({ [filePath]: content }, tags)).files[0]);
}

/** Analyzes files of a project on disk, by path. */
export async function analyzeProject(root: string, files: string[]): Promise<Response> {
  return (await analyze({ root, tags: ["implements"], files: files.map((file) => ({ path: file })) })) as Response;
}

/** Writes a project to a temporary directory, removed after the tests. */
export function writeProject(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "stele-kotlin-"));
  after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  for (const [filePath, content] of Object.entries(files)) {
    const absolute = path.join(root, ...filePath.split("/"));
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

/** One declaration per line, as "kind name exported". */
export function declarationList(file: AnalyzedFile): string[] {
  return file.declarations.map((declaration) => `${declaration.kind} ${declaration.name} ${String(declaration.exported)}`);
}

/** One test per line, as "kind title|title". */
export function testList(file: AnalyzedFile): string[] {
  return file.tests.map((test) => `${test.kind} ${test.titlePath.map((title) => title.title).join("|")}`);
}
