// Unpacks a release asset, checks every file against its manifest, and says
// how to start each adapter on this host.
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readArchive } from "./archive.ts";
import { type Manifest, type ManifestAdapter, sha256 } from "./manifest.ts";

/** The platforms the Go adapter is built for, as GOOS and GOARCH. */
export const goPlatforms = [
  ["darwin", "amd64"],
  ["darwin", "arm64"],
  ["linux", "amd64"],
  ["linux", "arm64"],
] as const;

/** This host as GOOS-GOARCH, when the Go adapter is built for it. */
export function hostGoPlatform(): string {
  const arch = ({ arm64: "arm64", x64: "amd64" } as Record<string, string>)[process.arch] ?? process.arch;
  const platform = `${process.platform}-${arch}`;
  if (!goPlatforms.some(([os, cpu]) => `${os}-${cpu}` === platform)) {
    throw new Error(`release: the Go adapter is not built for this host, ${platform}`);
  }
  return platform;
}

export interface UnpackedAsset {
  directory: string;
  manifest: Manifest;
}

/**
 * Unpacks an asset into a directory after checking that its members are
 * regular files below package/, that they are exactly the manifest, the
 * license, and the manifest's files, and that every file has its digest.
 */
export function unpackAsset(archive: Buffer, directory: string): UnpackedAsset {
  const members = readArchive(archive);
  const byName = new Map(members.map((member) => [member.name, member]));
  if (byName.size !== members.length || members.some((member) => member.type !== "0" || !member.name.startsWith("package/"))) {
    throw new Error("release: the asset holds a duplicate member, or one that is not a regular file below package/");
  }
  const manifestMember = byName.get("package/manifest.json");
  if (manifestMember === undefined) {
    throw new Error("release: the asset has no package/manifest.json");
  }
  const manifest = JSON.parse(manifestMember.content.toString("utf8")) as Manifest;
  const expected = ["package/LICENSE", "package/manifest.json"];
  for (const adapter of manifest.adapters) {
    for (const file of adapter.files) {
      const member = byName.get(`package/${file.path}`);
      if (member === undefined || sha256(member.content) !== file.sha256) {
        throw new Error(`release: ${file.path} is missing from the asset or differs from its digest`);
      }
      expected.push(`package/${file.path}`);
    }
  }
  if (JSON.stringify([...byName.keys()].sort()) !== JSON.stringify(expected.sort())) {
    throw new Error("release: the asset holds files its manifest does not list");
  }
  for (const member of members) {
    const target = path.join(directory, ...member.name.split("/"));
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, member.content);
    chmodSync(target, member.mode);
  }
  return { directory: path.join(directory, "package"), manifest };
}

/**
 * The command that starts an unpacked adapter on this host, chosen by the
 * manifest's fields, never by file names: the executable for this host's
 * platform, or a platform-independent executable run by the adapter's Node
 * runtime.
 */
export function adapterCommand(unpacked: UnpackedAsset, adapter: ManifestAdapter): string[] {
  const host = hostGoPlatform();
  const entry = (platform: string) => adapter.files.find((file) => file.executable && file.platform === platform);
  const native = entry(host);
  if (native !== undefined) {
    return [path.join(unpacked.directory, ...native.path.split("/"))];
  }
  const portable = entry("any");
  if (portable !== undefined && adapter.runtime?.node !== undefined) {
    return ["node", path.join(unpacked.directory, ...portable.path.split("/"))];
  }
  throw new Error(`release: ${adapter.name} has no executable for ${host}`);
}
