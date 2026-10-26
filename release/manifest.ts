// The manifest of a release asset, assembled from each adapter's own
// describe answer and the digests of its files.
import { createHash } from "node:crypto";
import { isVersion } from "./tag.ts";

export interface DescribeAnswer {
  adapter: { name: string; version: string };
  protocolVersions: number[];
  languages: { id: string; extensions: string[] }[];
}

/** The platforms of platform-specific files, as GOOS-GOARCH, and "any". */
export const platforms = ["darwin-amd64", "darwin-arm64", "linux-amd64", "linux-arm64", "any"] as const;
export type Platform = (typeof platforms)[number];

export interface AdapterFile {
  /** The file's path below package/. */
  path: string;
  content: Buffer;
  /** The platform an executable is built for, or "any" for a platform-independent file. */
  platform: Platform;
  /** Whether the file is an entry point that starts the adapter. */
  executable: boolean;
}

/** What an adapter needs to run besides its files, such as { node: ">=24.0.0" }. */
export type Runtime = Record<string, string>;

export interface BundledAdapter {
  describe: DescribeAnswer;
  runtime?: Runtime;
  files: AdapterFile[];
}

export interface ManifestFile {
  path: string;
  platform: Platform;
  executable: boolean;
  sha256: string;
}

export interface ManifestAdapter {
  name: string;
  version: string;
  runtime?: Runtime;
  languages: { id: string; extensions: string[] }[];
  files: ManifestFile[];
}

/**
 * The package an asset holds: every adapter core embeds, or the Swift or
 * Kotlin adapter, which projects name in their configuration instead.
 */
export const manifestPackages = ["@stele/languages", "@stele/language-kotlin", "@stele/language-swift"] as const;
export type ManifestPackage = (typeof manifestPackages)[number];

export interface Manifest {
  schemaVersion: 1;
  package: ManifestPackage;
  version: string;
  buildRevision: string;
  /** The stele-spec version whose conformance cases the release ran. */
  conformedTo: string;
  protocolVersions: number[];
  adapters: ManifestAdapter[];
}

export function sha256(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function byteOrder(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}

/** Reads a describe answer strictly enough to name an adapter by it. */
export function parseDescribe(output: string, label: string): DescribeAnswer {
  const value = JSON.parse(output) as Partial<DescribeAnswer>;
  const { adapter, protocolVersions, languages } = value;
  if (
    typeof adapter?.name !== "string" || typeof adapter.version !== "string" || !Array.isArray(protocolVersions) ||
    !protocolVersions.every((version) => Number.isInteger(version)) || !Array.isArray(languages) || languages.length === 0 ||
    !languages.every((language) => typeof language.id === "string" && Array.isArray(language.extensions) &&
      language.extensions.every((extension) => typeof extension === "string"))
  ) {
    throw new Error(`release: ${label} answered describe with ${output.trim()}`);
  }
  return { adapter: { name: adapter.name, version: adapter.version }, protocolVersions, languages };
}

/**
 * Assembles the manifest: the Stele version the release conformed to, the
 * protocol versions every adapter supports, and the adapters sorted by name,
 * each named, versioned, and with its languages exactly as its describe
 * answer reports them, its runtime, and its files with their platform,
 * whether they start the adapter, and their SHA-256.
 *
 * @implements req.releaseartifacts.24d0e4baaa42 Describe every bundled adapter from its own answers
 */
export function buildManifest(
  version: string,
  buildRevision: string,
  conformedTo: string,
  adapters: BundledAdapter[],
  packageName: ManifestPackage = "@stele/languages",
): Manifest {
  if (!isVersion(version)) {
    throw new Error(`release: the version ${version} is not a semantic version`);
  }
  if (!/^[0-9a-f]{40}$/u.test(buildRevision)) {
    throw new Error(`release: the build revision ${buildRevision} is not a full commit hash`);
  }
  if (!isVersion(conformedTo)) {
    throw new Error(`release: the conformed Stele version ${conformedTo} is not a semantic version`);
  }
  const names = adapters.map((adapter) => adapter.describe.adapter.name);
  if (new Set(names).size !== names.length || names.length === 0) {
    throw new Error(`release: the adapters must have distinct names, not ${names.join(", ")}`);
  }
  const shared = adapters
    .map((adapter) => adapter.describe.protocolVersions)
    .reduce((common, versions) => common.filter((version) => versions.includes(version)));
  if (shared.length === 0) {
    const described = adapters.map((adapter) => `${adapter.describe.adapter.name} ${JSON.stringify(adapter.describe.protocolVersions)}`);
    throw new Error(`release: the adapters share no protocol version: ${described.join(", ")}`);
  }
  const paths = adapters.flatMap((adapter) => adapter.files.map((file) => file.path));
  if (new Set(paths).size !== paths.length) {
    throw new Error("release: two adapters list the same file");
  }
  for (const adapter of adapters) {
    const entries = adapter.files.filter((file) => file.executable);
    if (adapter.files.some((file) => !platforms.includes(file.platform)) || entries.length === 0) {
      throw new Error(`release: ${adapter.describe.adapter.name} needs an executable and known platforms for its files`);
    }
  }
  return {
    schemaVersion: 1,
    package: packageName,
    version,
    buildRevision,
    conformedTo,
    protocolVersions: [...shared].sort((a, b) => a - b),
    adapters: adapters
      .map((adapter): ManifestAdapter => ({
        name: adapter.describe.adapter.name,
        version: adapter.describe.adapter.version,
        ...(adapter.runtime === undefined ? {} : { runtime: adapter.runtime }),
        languages: adapter.describe.languages.map((language) => ({ id: language.id, extensions: [...language.extensions] })),
        files: adapter.files
          .map((file) => ({ path: file.path, platform: file.platform, executable: file.executable, sha256: sha256(file.content) }))
          .sort((a, b) => byteOrder(a.path, b.path)),
      }))
      .sort((a, b) => byteOrder(a.name, b.name)),
  };
}

export function manifestText(manifest: Manifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
