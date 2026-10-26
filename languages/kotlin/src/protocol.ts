// The language-adapter protocol, version 1: the request an adapter reads and
// the response it writes. See Stele's docs/reference/language-adapters.md.

export const protocolVersion = 1;

export interface RequestFile {
  path: string;
  content?: string;
}

export interface AnalyzeRequest {
  root: string;
  tags: string[];
  files: RequestFile[];
}

export type Request = { operation: "describe" } | ({ operation: "analyze" } & AnalyzeRequest);

export type RequestErrorCode = "invalid-request" | "unsupported-version" | "unsupported-operation";

export class RequestError extends Error {
  readonly code: RequestErrorCode;

  constructor(code: RequestErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface Declaration {
  kind: DeclarationKind;
  name: string;
  exported: boolean;
  line: number;
  endLine: number;
}

export type DeclarationKind =
  | "function"
  | "method"
  | "class"
  | "interface"
  | "type"
  | "enum"
  | "variable"
  | "constant"
  | "field"
  | "property"
  | "namespace";

export interface Title {
  title: string | null;
  template?: true;
}

export type TestKind = "suite" | "test" | "step";

export interface Test {
  kind: TestKind;
  titlePath: Title[];
  line: number;
  endLine: number;
}

export type Binding = { declaration: number } | { test: number } | null;

export interface Annotation {
  tag: string;
  text: string;
  line: number;
  column: number;
  binding: Binding;
}

export type DependencyKind = "static" | "dynamic" | "type";

export interface Dependency {
  specifier: string;
  kind: DependencyKind;
  line: number;
  resolved: string | null;
}

export type FileErrorCode = "syntax" | "unreadable" | "unsupported";

export interface AnalyzedFile {
  path: string;
  language: string;
  role: "code" | "test";
  declarations: Declaration[];
  tests: Test[];
  annotations: Annotation[];
  dependencies: Dependency[];
}

export interface FailedFile {
  path: string;
  error: { code: FileErrorCode; message: string; line?: number };
}

export type FileResult = AnalyzedFile | FailedFile;

const operations = ["describe", "analyze"];
const tagPattern = /^[a-z][a-z-]*$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A clean path relative to the root, with "/" separators. */
export function isCleanPath(path: string): boolean {
  if (path === "" || path.startsWith("/") || path.includes("\\") || path.endsWith("/")) {
    return false;
  }
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

function invalid(message: string): RequestError {
  return new RequestError("invalid-request", message);
}

function checkFields(object: Record<string, unknown>, allowed: string[]): void {
  for (const key of Object.keys(object).sort()) {
    if (!allowed.includes(key)) {
      throw invalid(`${key}: is not a field of the protocol`);
    }
  }
}

/**
 * Reads a request strictly. The version is checked before anything else,
 * since another version's request may have other fields, and an unknown
 * operation may too.
 *
 * @implements req.kotlinadapter.ab78968758a0 Read requests strictly
 */
export function parseRequest(input: string): Request {
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch (error) {
    throw invalid(`not JSON: ${(error as Error).message}`);
  }
  if (!isObject(value)) {
    throw invalid("request: must be an object");
  }
  const version = value["protocolVersion"];
  if (!Number.isInteger(version)) {
    throw invalid("protocolVersion: must be an integer");
  }
  if (version !== protocolVersion) {
    throw new RequestError("unsupported-version", `protocol version ${String(version)} is not supported`);
  }
  const operation = value["operation"];
  if (typeof operation !== "string") {
    throw invalid("operation: must be a string");
  }
  if (!operations.includes(operation)) {
    throw new RequestError("unsupported-operation", `operation "${operation}" is not supported`);
  }
  if (operation === "describe") {
    checkFields(value, ["protocolVersion", "operation"]);
    return { operation: "describe" };
  }
  checkFields(value, ["protocolVersion", "operation", "root", "tags", "files"]);
  return { operation: "analyze", ...parseAnalyze(value) };
}

function parseAnalyze(value: Record<string, unknown>): AnalyzeRequest {
  const { root, tags, files } = value;
  if (typeof root !== "string" || !root.startsWith("/")) {
    throw invalid("root: must be an absolute path");
  }
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === "string" && tagPattern.test(tag))) {
    throw invalid("tags: must be an array of lowercase tags");
  }
  const tagList = tags as string[];
  if (tagList.some((tag, index) => index > 0 && (tagList[index - 1] ?? "") >= tag)) {
    throw invalid("tags: must be sorted and unique");
  }
  if (!Array.isArray(files) || files.length === 0) {
    throw invalid("files: must list at least one file");
  }
  const seen = new Set<string>();
  const parsed = files.map((file: unknown, index): RequestFile => {
    if (!isObject(file)) {
      throw invalid(`files[${String(index)}]: must be an object`);
    }
    checkFields(file, ["path", "content"]);
    const { path, content } = file;
    if (typeof path !== "string" || !isCleanPath(path)) {
      throw invalid(`files[${String(index)}].path: must be a clean relative path`);
    }
    if (seen.has(path)) {
      throw invalid(`files[${String(index)}].path: "${path}" is listed twice`);
    }
    seen.add(path);
    if (content === undefined) {
      return { path };
    }
    if (typeof content !== "string") {
      throw invalid(`files[${String(index)}].content: must be a string`);
    }
    return { path, content };
  });
  return { root, tags: tagList, files: parsed };
}

/** Compares strings by their UTF-16 code units, like the protocol's byte order for the paths Stele uses. */
export function compareText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}
