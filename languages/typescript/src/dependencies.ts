import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { LineMap } from "./lines.ts";
import { compareText, type Dependency, type DependencyKind } from "./protocol.ts";

const sourceExtensions = [".ts", ".tsx", ".d.ts", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const javaScriptSources: Record<string, string[]> = {
  ".js": [".ts", ".tsx"],
  ".jsx": [".tsx"],
  ".mjs": [".mts"],
  ".cjs": [".cts"],
};

interface Specifier {
  text: string;
  kind: DependencyKind;
  node: ts.Node;
}

function literalText(node: ts.Node | undefined): string | undefined {
  return node !== undefined && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    ? node.text
    : undefined;
}

/** Finds the literal module specifiers of a file. */
function findSpecifiers(source: ts.SourceFile): Specifier[] {
  const found: Specifier[] = [];
  const add = (node: ts.Node | undefined, kind: DependencyKind): void => {
    const text = literalText(node);
    if (node !== undefined && text !== undefined && text !== "") {
      found.push({ text, kind, node });
    }
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      add(node.moduleSpecifier, node.importClause?.isTypeOnly === true ? "type" : "static");
    } else if (ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier, node.isTypeOnly ? "type" : "static");
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(node.moduleReference.expression, node.isTypeOnly ? "type" : "static");
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        add(node.arguments[0], "dynamic");
      } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
        add(node.arguments[0], "static");
      }
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node.argument.literal, "type");
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function isRelative(specifier: string): boolean {
  return specifier === "." || specifier === ".." || specifier.startsWith("./") || specifier.startsWith("../");
}

/**
 * Resolves specifiers inside one project root, reading its configuration
 * files at most once and remembering which it read.
 */
export class Resolver {
  readonly root: string;
  readonly inputs = new Set<string>();
  private readonly cache = new Map<string, unknown>();

  constructor(root: string) {
    this.root = root;
  }

  private absolute(relative: string): string {
    return path.join(this.root, ...relative.split("/"));
  }

  private isFile(relative: string): boolean {
    try {
      return statSync(this.absolute(relative)).isFile();
    } catch {
      return false;
    }
  }

  private isDirectory(relative: string): boolean {
    try {
      return statSync(this.absolute(relative)).isDirectory();
    } catch {
      return false;
    }
  }

  /** Reads a JSON configuration file, which may have comments, and records it as an input. */
  private readConfig(relative: string): Record<string, unknown> | undefined {
    if (this.cache.has(relative)) {
      return this.cache.get(relative) as Record<string, unknown> | undefined;
    }
    let value: Record<string, unknown> | undefined;
    if (this.isFile(relative)) {
      this.inputs.add(relative);
      const parsed = ts.parseConfigFileTextToJson(relative, readFileSync(this.absolute(relative), "utf8"));
      if (typeof parsed.config === "object" && parsed.config !== null) {
        value = parsed.config as Record<string, unknown>;
      }
    }
    this.cache.set(relative, value);
    return value;
  }

  /** A repository path joined and normalized, or undefined when it leaves the root. */
  private join(base: string, ...parts: string[]): string | undefined {
    const joined = path.posix.normalize(path.posix.join(base, ...parts));
    if (joined === ".." || joined.startsWith("../") || path.posix.isAbsolute(joined)) {
      return undefined;
    }
    return joined === "." ? "." : joined.replace(/\/$/, "");
  }

  /** Resolves a path as a relative specifier would: the file, its source, an extension, or an index. */
  resolvePath(target: string | undefined): string | undefined {
    if (target === undefined) {
      return undefined;
    }
    if (target !== "." && this.isFile(target)) {
      return target;
    }
    const extension = path.posix.extname(target);
    for (const replacement of javaScriptSources[extension] ?? []) {
      const candidate = target.slice(0, -extension.length) + replacement;
      if (this.isFile(candidate)) {
        return candidate;
      }
    }
    for (const suffix of sourceExtensions) {
      if (target !== "." && this.isFile(target + suffix)) {
        return target + suffix;
      }
    }
    if (this.isDirectory(target)) {
      for (const suffix of sourceExtensions) {
        const candidate = target === "." ? `index${suffix}` : `${target}/index${suffix}`;
        if (this.isFile(candidate)) {
          return candidate;
        }
      }
    }
    return undefined;
  }

  /** The nearest tsconfig.json from a directory up to the root. */
  private nearestConfig(directory: string): string | undefined {
    for (let current = directory; ; current = path.posix.dirname(current)) {
      const candidate = current === "." ? "tsconfig.json" : `${current}/tsconfig.json`;
      if (this.isFile(candidate)) {
        return candidate;
      }
      if (current === ".") {
        return undefined;
      }
    }
  }

  /** The workspace packages the root package.json names, by name. */
  private workspacePackages(): Map<string, string> {
    const cached = this.cache.get("\0workspaces");
    if (cached instanceof Map) {
      return cached as Map<string, string>;
    }
    const packages = new Map<string, string>();
    const manifest = this.readConfig("package.json");
    const declared = manifest?.["workspaces"];
    const patterns: unknown = Array.isArray(declared)
      ? declared
      : typeof declared === "object" && declared !== null
        ? (declared as Record<string, unknown>)["packages"]
        : undefined;
    if (Array.isArray(patterns)) {
      const directories = patterns
        .filter((pattern): pattern is string => typeof pattern === "string")
        .flatMap((pattern) => this.expand(pattern.replace(/^\.\//, "").replace(/\/$/, "")))
        .sort(compareText);
      for (const directory of directories) {
        const name = this.readConfig(`${directory}/package.json`)?.["name"];
        if (typeof name === "string" && !packages.has(name)) {
          packages.set(name, directory);
        }
      }
    }
    this.cache.set("\0workspaces", packages);
    return packages;
  }

  /** The directories a workspace pattern of `*` segments names. */
  private expand(pattern: string): string[] {
    let current = ["."];
    for (const segment of pattern.split("/")) {
      const next: string[] = [];
      for (const directory of current) {
        if (segment !== "*") {
          const candidate = directory === "." ? segment : `${directory}/${segment}`;
          if (this.isDirectory(candidate)) {
            next.push(candidate);
          }
          continue;
        }
        let entries: string[] = [];
        try {
          entries = readdirSync(this.absolute(directory), { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name);
        } catch {
          entries = [];
        }
        for (const entry of entries.sort(compareText)) {
          next.push(directory === "." ? entry : `${directory}/${entry}`);
        }
      }
      current = next;
    }
    return current.filter((directory) => directory !== ".");
  }

  /** Reads the configuration a file's non-relative specifiers depend on, so it is an input. */
  loadConfiguration(directory: string): void {
    const config = this.nearestConfig(directory);
    if (config !== undefined) {
      this.readConfig(config);
    }
    this.workspacePackages();
  }

  /** Resolves a specifier of a file in a directory, or returns null. */
  resolve(directory: string, specifier: string): string | null {
    if (isRelative(specifier)) {
      return this.resolvePath(this.join(directory, specifier)) ?? null;
    }
    if (specifier.startsWith("/")) {
      return null;
    }
    return this.resolveConfigured(directory, specifier) ?? this.resolveWorkspace(specifier) ?? null;
  }

  private resolveConfigured(directory: string, specifier: string): string | undefined {
    const configPath = this.nearestConfig(directory);
    if (configPath === undefined) {
      return undefined;
    }
    const options = this.readConfig(configPath)?.["compilerOptions"];
    if (typeof options !== "object" || options === null) {
      return undefined;
    }
    const { baseUrl, paths } = options as Record<string, unknown>;
    const configDirectory = path.posix.dirname(configPath);
    const base = typeof baseUrl === "string" ? this.join(configDirectory, baseUrl) : configDirectory;
    if (base === undefined) {
      return undefined;
    }
    if (typeof paths === "object" && paths !== null) {
      const resolved = this.resolvePaths(base, paths as Record<string, unknown>, specifier);
      if (resolved !== undefined) {
        return resolved;
      }
    }
    return typeof baseUrl === "string" ? this.resolvePath(this.join(base, specifier)) : undefined;
  }

  /** Tries the `paths` pattern with the longest prefix before its `*` that matches. */
  private resolvePaths(base: string, paths: Record<string, unknown>, specifier: string): string | undefined {
    let best: { prefix: string; suffix: string; targets: unknown } | undefined;
    for (const [pattern, targets] of Object.entries(paths)) {
      const star = pattern.indexOf("*");
      const prefix = star === -1 ? pattern : pattern.slice(0, star);
      const suffix = star === -1 ? "" : pattern.slice(star + 1);
      const matches =
        star === -1
          ? specifier === pattern
          : specifier.length >= prefix.length + suffix.length &&
            specifier.startsWith(prefix) &&
            specifier.endsWith(suffix);
      if (matches && (best === undefined || prefix.length > best.prefix.length)) {
        best = { prefix, suffix, targets };
      }
    }
    if (best === undefined || !Array.isArray(best.targets)) {
      return undefined;
    }
    const captured = specifier.slice(best.prefix.length, specifier.length - best.suffix.length);
    for (const target of best.targets) {
      if (typeof target !== "string") {
        continue;
      }
      const resolved = this.resolvePath(this.join(base, target.replace("*", captured)));
      if (resolved !== undefined) {
        return resolved;
      }
    }
    return undefined;
  }

  private resolveWorkspace(specifier: string): string | undefined {
    for (const [name, directory] of this.workspacePackages()) {
      if (specifier === name) {
        return directory;
      }
      if (specifier.startsWith(`${name}/`)) {
        return this.resolvePath(this.join(directory, specifier.slice(name.length + 1))) ?? directory;
      }
    }
    return undefined;
  }
}

/**
 * Lists the dependencies of a file in the protocol's order.
 *
 * @implements req.typescriptadapter.da39e70e0018
 */
export function collectDependencies(
  source: ts.SourceFile,
  lines: LineMap,
  filePath: string,
  resolver: Resolver,
): Dependency[] {
  const directory = path.posix.dirname(filePath);
  const specifiers = findSpecifiers(source);
  if (specifiers.some((specifier) => !isRelative(specifier.text))) {
    resolver.loadConfiguration(directory);
  }
  return specifiers
    .map((specifier) => ({
      specifier: specifier.text,
      kind: specifier.kind,
      line: lines.line(specifier.node.getStart(source)),
      resolved: resolver.resolve(directory, specifier.text),
    }))
    .sort(
      (a, b) => a.line - b.line || compareText(a.specifier, b.specifier) || compareText(a.kind, b.kind),
    );
}
