import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Node } from "web-tree-sitter";
import { unquote } from "./declarations.ts";
import type { LineMap } from "./lines.ts";
import { childOfType, childrenOfType } from "./parser.ts";
import { compareText, type Dependency, isCleanPath } from "./protocol.ts";

/**
 * Whether a source-set folder holds tests: `test` and `androidTest`, their
 * variants such as `testDebug` and `androidTestDebug`, and every set ending
 * in `Test`, such as Kotlin Multiplatform's `commonTest`; never
 * `testFixtures`, which holds helpers.
 */
export function isTestSourceSet(name: string): boolean {
  if (name === "testFixtures") {
    return false;
  }
  return (
    name === "test" ||
    name === "androidTest" ||
    /^(?:test|androidTest)[A-Z]/u.test(name) ||
    (name.length > "Test".length && name.endsWith("Test"))
  );
}

/** The module folder and source set of a file below `<module>/src/<set>/`, if any. */
export function sourceSetOf(file: string): { module: string; set: string } | undefined {
  const segments = file.split("/");
  for (let index = 0; index + 2 < segments.length; index++) {
    if (segments[index] === "src") {
      return { module: segments.slice(0, index).join("/") || ".", set: segments[index + 1] ?? "" };
    }
  }
  return undefined;
}

/** A repository path joined from parts, with "." for the root. */
function join(...parts: string[]): string {
  const joined = path.posix.normalize(parts.filter((part) => part !== "." && part !== "").join("/"));
  return joined === "" || joined === "." ? "." : joined;
}

function parentOf(folder: string): string | undefined {
  if (folder === ".") {
    return undefined;
  }
  const parent = path.posix.dirname(folder);
  return parent === "" ? "." : parent;
}

/**
 * The project folders a Gradle settings file includes: every string literal
 * in an `include` call, such as `":core:data"` for `core/data`. The file is
 * read as text and never run.
 */
export function includedProjects(text: string): string[] {
  const projects: string[] = [];
  for (const match of text.matchAll(/\binclude\b[ \t]*(\()?/gu)) {
    const start = (match.index ?? 0) + match[0].length;
    const end = match[1] === undefined ? text.indexOf("\n", start) : text.indexOf(")", start);
    const argumentsText = text.slice(start, end === -1 ? text.length : end);
    for (const literal of argumentsText.matchAll(/"([^"\\$]*)"|'([^'\\]*)'/gu)) {
      const project = (literal[1] ?? literal[2] ?? "").replace(/^:/u, "").replaceAll(":", "/");
      if (project !== "" && isCleanPath(project)) {
        projects.push(project);
      }
    }
  }
  return projects;
}

const settingsNames = ["settings.gradle.kts", "settings.gradle"];
const sourceExtensions = [".kt", ".kts", ".java"];

/**
 * Resolves Kotlin imports to package folders in Gradle source roots, caching
 * what it reads and lists for one request. Only the settings files it reads
 * are inputs; folders it lists are probed, not read.
 */
export class Resolver {
  readonly root: string;
  readonly inputs = new Set<string>();
  private readonly builds = new Map<string, { folder: string; modules: string[] } | undefined>();
  private readonly listings = new Map<string, { folders: string[]; hasSource: boolean }>();

  constructor(root: string) {
    this.root = root;
  }

  private absolute(folder: string): string {
    return folder === "." ? this.root : path.join(this.root, ...folder.split("/"));
  }

  private listing(folder: string): { folders: string[]; hasSource: boolean } {
    let listed = this.listings.get(folder);
    if (listed === undefined) {
      listed = { folders: [], hasSource: false };
      try {
        for (const entry of readdirSync(this.absolute(folder), { withFileTypes: true })) {
          if (entry.isDirectory()) {
            listed.folders.push(entry.name);
          } else if (sourceExtensions.some((extension) => entry.name.endsWith(extension))) {
            listed.hasSource = true;
          }
        }
      } catch {
        // A folder that does not exist holds nothing.
      }
      listed.folders.sort(compareText);
      this.listings.set(folder, listed);
    }
    return listed;
  }

  /** The nearest build from a folder up to the root: its folder and its modules. */
  private build(folder: string): { folder: string; modules: string[] } | undefined {
    if (this.builds.has(folder)) {
      return this.builds.get(folder);
    }
    let build: { folder: string; modules: string[] } | undefined;
    for (const name of settingsNames) {
      const settings = join(folder, name);
      const file = this.absolute(settings);
      if (existsSync(file) && statSync(file).isFile()) {
        this.inputs.add(settings);
        const projects = includedProjects(readFileSync(file, "utf8")).map((project) => join(folder, project));
        build = { folder, modules: [...new Set([folder, ...projects])].sort(compareText) };
        break;
      }
    }
    if (build === undefined) {
      const parent = parentOf(folder);
      build = parent === undefined ? undefined : this.build(parent);
    }
    this.builds.set(folder, build);
    return build;
  }

  /** A module's source roots: `src/<set>/kotlin` and `src/<set>/java`, `main` first, then by name. */
  sourceRoots(module: string): string[] {
    const sets = this.listing(join(module, "src")).folders;
    const ordered = [...sets.filter((set) => set === "main"), ...sets.filter((set) => set !== "main")];
    return ordered.flatMap((set) =>
      ["kotlin", "java"].filter((language) => this.listing(join(module, "src", set)).folders.includes(language)).map(
        (language) => join(module, "src", set, language),
      ),
    );
  }

  /** Whether a folder directly holds a Kotlin or Java source file. */
  holdsSource(folder: string): boolean {
    return this.listing(folder).hasSource;
  }

  /**
   * The source roots an import of a file searches: its own module's first,
   * then every other module of its build in byte order of their folders.
   */
  private searchRoots(file: string): string[] {
    const own = sourceSetOf(file)?.module;
    const build = this.build(parentOf(file) ?? ".");
    const modules = build === undefined ? (own === undefined ? [] : [own]) : build.modules;
    const ordered = own !== undefined && modules.includes(own) ? [own, ...modules.filter((module) => module !== own)] : modules;
    return ordered.flatMap((module) => this.sourceRoots(module));
  }

  /**
   * Resolves an import to the folder of the longest candidate package any
   * source root holds: a prefix of the name followed by its last segment,
   * `*`, or a segment that starts with an uppercase letter.
   *
   * @implements req.kotlinadapter.1e3fbd01df95 Resolve imports to package folders in source roots
   */
  resolveImport(file: string, specifier: string): string | null {
    const segments = specifier.split(".").map(unquote);
    const roots = this.searchRoots(file);
    for (let length = segments.length - 1; length >= 1; length--) {
      const next = segments[length] ?? "";
      if (length !== segments.length - 1 && next !== "*" && !/^\p{Lu}/u.test(next)) {
        continue;
      }
      const packageFolder = segments.slice(0, length).join("/");
      if (!isCleanPath(packageFolder)) {
        continue;
      }
      for (const root of roots) {
        const folder = join(root, packageFolder);
        if (this.holdsSource(folder)) {
          return folder;
        }
      }
    }
    return null;
  }

  /**
   * The folder of a test file's package in the code its source set tests:
   * `<x>Main` for a set named `<x>Test`, then `main`.
   *
   * @implements req.kotlinadapter.1e3fbd01df95 Resolve a test's package to the code it tests
   */
  resolveTestedPackage(file: string, packageName: string): string | null {
    const sourceSet = sourceSetOf(file);
    if (sourceSet === undefined || !isTestSourceSet(sourceSet.set)) {
      return null;
    }
    const { module, set } = sourceSet;
    const codeSets = set.endsWith("Test") && set !== "Test" ? [`${set.slice(0, -"Test".length)}Main`, "main"] : ["main"];
    const packageFolder = packageName.split(".").map(unquote).join("/");
    if (!isCleanPath(packageFolder)) {
      return null;
    }
    for (const codeSet of [...new Set(codeSets)]) {
      for (const language of ["kotlin", "java"]) {
        const folder = join(module, "src", codeSet, language, packageFolder);
        if (this.holdsSource(folder)) {
          return folder;
        }
      }
    }
    return null;
  }
}

/** The text of a node without whitespace, such as `com.coloc.shop.*`. */
function compact(text: string): string {
  return text.replace(/\s+/gu, "");
}

/**
 * Reports a file's imports, without their aliases, and the package header of
 * a test file when the code it tests holds the same package.
 */
export function collectDependencies(root: Node, lines: LineMap, file: string, resolver: Resolver): Dependency[] {
  const dependencies: Dependency[] = [];
  const header = childOfType(root, "package_header");
  const packageIdentifier = header === undefined ? undefined : childOfType(header, "identifier");
  if (packageIdentifier !== undefined) {
    const specifier = compact(packageIdentifier.text);
    const resolved = resolver.resolveTestedPackage(file, specifier);
    if (resolved !== null) {
      dependencies.push({ specifier, kind: "static", line: lines.line(packageIdentifier.startIndex), resolved });
    }
  }
  for (const list of childrenOfType(root, "import_list")) {
    for (const importHeader of childrenOfType(list, "import_header")) {
      const identifier = childOfType(importHeader, "identifier");
      if (identifier === undefined) {
        continue;
      }
      const wildcard = childOfType(importHeader, "wildcard_import");
      const end = wildcard === undefined ? identifier.endIndex : wildcard.endIndex;
      const specifier = compact(lines.text.slice(identifier.startIndex, end));
      dependencies.push({
        specifier,
        kind: "static",
        line: lines.line(identifier.startIndex),
        resolved: resolver.resolveImport(file, specifier),
      });
    }
  }
  return dependencies.sort((a, b) => a.line - b.line || compareText(a.specifier, b.specifier) || compareText(a.kind, b.kind));
}
