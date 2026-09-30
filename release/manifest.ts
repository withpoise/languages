// The manifest of a release asset, assembled from each adapter's own
// describe answer and the digests of its files.
import { createHash } from "node:crypto";
import { isVersion } from "./tag.ts";

export interface DescribeAnswer {
  adapter: { name: string; version: string };
  protocolVersions: number[];
  languages: { id: string; extensions: string[] }[];
}

export interface AdapterFile {
  /** The file's path below package/. */
  path: string;
  content: Buffer;
  executable: boolean;
}

export interface BundledAdapter {
  describe: DescribeAnswer;
  files: AdapterFile[];
}

export interface FileDigest {
  path: string;
  sha256: string;
}

export interface ManifestAdapter {
  name: string;
  version: string;
  languages: string[];
  extensions: string[];
  files: FileDigest[];
}

export interface Manifest {
  schemaVersion: 1;
  package: "@stele/languages";
  version: string;
  buildRevision: string;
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
 * Assembles the manifest: the adapters sorted by name, each named, versioned,
 * and with its languages and extensions from its describe answer, and its
 * files with their SHA-256; the protocol versions every adapter supports.
 *
 * @implements req.releaseartifacts.24d0e4baaa42 Describe every bundled adapter from its own answers
 */
export function buildManifest(version: string, buildRevision: string, adapters: BundledAdapter[]): Manifest {
  if (!isVersion(version)) {
    throw new Error(`release: the version ${version} is not a semantic version`);
  }
  if (!/^[0-9a-f]{40}$/u.test(buildRevision)) {
    throw new Error(`release: the build revision ${buildRevision} is not a full commit hash`);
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
  return {
    schemaVersion: 1,
    package: "@stele/languages",
    version,
    buildRevision,
    protocolVersions: [...shared].sort((a, b) => a - b),
    adapters: adapters
      .map((adapter) => ({
        name: adapter.describe.adapter.name,
        version: adapter.describe.adapter.version,
        languages: adapter.describe.languages.map((language) => language.id).sort(byteOrder),
        extensions: [...new Set(adapter.describe.languages.flatMap((language) => language.extensions))].sort(byteOrder),
        files: adapter.files
          .map((file) => ({ path: file.path, sha256: sha256(file.content) }))
          .sort((a, b) => byteOrder(a.path, b.path)),
      }))
      .sort((a, b) => byteOrder(a.name, b.name)),
  };
}

export function manifestText(manifest: Manifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
