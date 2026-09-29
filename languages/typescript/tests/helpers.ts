import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after } from "node:test";
import { analyze } from "../src/analyze.ts";
import type { AnalyzedFile, FileResult } from "../src/protocol.ts";

interface Response {
  files: FileResult[];
  inputs: string[];
}

/** Analyzes files given as content, below a root that does not exist. */
export function analyzeText(files: Record<string, string>, tags = ["implements", "verifies"]): Response {
  return analyze({
    root: "/stele-languages-no-root",
    tags,
    files: Object.entries(files).map(([filePath, content]) => ({ path: filePath, content })),
  }) as Response;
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
  const root = mkdtempSync(path.join(tmpdir(), "stele-typescript-"));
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
