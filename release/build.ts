// Builds the release assets: every adapter core embeds, described by itself,
// in one reproducible stele-languages-<version>.tgz with its manifest, and,
// on macOS, the Swift adapter in its own stele-language-swift-<version>.tgz,
// each with a .sha256 file beside it.
//
//   node release/build.ts --out <directory> [--revision <commit>]
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gitEnvironment } from "../conformance/pin.ts";
import { type ArchiveFile, writeArchive } from "./archive.ts";
import { goPlatforms, hostGoPlatform } from "./asset.ts";
import {
  type AdapterFile,
  type BundledAdapter,
  buildManifest,
  type Manifest,
  type ManifestPackage,
  manifestText,
  parseDescribe,
  type Runtime,
  sha256,
} from "./manifest.ts";

const root = path.resolve(import.meta.dirname, "..");

export interface Asset {
  asset: string;
  checksum: string;
  manifest: Manifest;
}

/** The main asset, which core pins and embeds, and the Swift adapter's own. */
export interface Release extends Asset {
  swift: Asset | undefined;
}

function run(program: string, args: string[], options: SpawnSyncOptions = {}): Buffer {
  const result = spawnSync(program, args, { cwd: root, stdio: ["pipe", "pipe", "inherit"], ...options });
  if (result.error !== undefined) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`release: ${program} ${args.join(" ")} exited with code ${String(result.status)}`);
  }
  return result.stdout as Buffer;
}

function describe(command: string[], label: string) {
  const [program = "", ...args] = command;
  const output = run(program, args, { input: '{"protocolVersion":1,"operation":"describe"}' });
  return parseDescribe(output.toString("utf8"), label);
}

interface BuiltAdapter {
  files: AdapterFile[];
  runtime?: Runtime;
  /** How to start the adapter on this host, to ask it to describe itself. */
  command: string[];
}

function buildTypeScript(directory: string): BuiltAdapter {
  // Into the scratch directory, so a concurrent test of the package never
  // reads a bundle this build is writing.
  const bundle = path.join(directory, "stele-language-typescript.cjs");
  run("node", [path.join("languages", "typescript", "scripts", "build.mts"), "--out", bundle], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  const { engines } = JSON.parse(readFileSync(path.join(root, "languages", "typescript", "package.json"), "utf8")) as {
    engines?: Runtime;
  };
  if (engines?.node === undefined) {
    throw new Error("release: languages/typescript/package.json names no Node engine");
  }
  return {
    files: [
      { path: "typescript/stele-language-typescript.cjs", content: readFileSync(bundle), platform: "any", executable: true },
      {
        path: "typescript/stele-language-typescript.cjs.LEGAL.txt",
        content: readFileSync(`${bundle}.LEGAL.txt`),
        platform: "any",
        executable: false,
      },
    ],
    runtime: { node: engines.node },
    command: ["node", bundle],
  };
}

function buildGo(directory: string): BuiltAdapter {
  const files: AdapterFile[] = [];
  for (const [os, arch] of goPlatforms) {
    const name = `stele-language-go-${os}-${arch}`;
    const output = path.join(directory, name);
    run("go", ["build", "-trimpath", "-buildvcs=false", "-ldflags=-s -w -buildid=", "-o", output, "./cmd/stele-language-go"], {
      cwd: path.join(root, "languages", "go"),
      env: {
        ...process.env,
        CGO_ENABLED: "0",
        GOOS: os,
        GOARCH: arch,
        GOAMD64: "v1",
        GOARM64: "v8.0",
        GOFLAGS: "",
        GOTOOLCHAIN: "local",
      },
    });
    files.push({ path: `go/${name}`, content: readFileSync(output), platform: `${os}-${arch}`, executable: true });
  }
  // The executables link Go's standard library, whose license asks binary
  // distributions to reproduce its notice. Not every Go installation ships
  // the file, so the release keeps its own copy.
  files.push({
    path: "go/LICENSE.golang",
    content: readFileSync(path.join(root, "release", "notices", "LICENSE.golang")),
    platform: "any",
    executable: false,
  });
  return { files, command: [path.join(directory, `stele-language-go-${hostGoPlatform()}`)] };
}

/** The macOS platforms the Swift adapter is built for, with their target triples. */
export const swiftPlatforms = [
  ["darwin-amd64", "x86_64-apple-macosx13.0"],
  ["darwin-arm64", "arm64-apple-macosx13.0"],
] as const;

function buildSwift(directory: string): BuiltAdapter {
  const files: AdapterFile[] = [];
  for (const [platform, triple] of swiftPlatforms) {
    const output = path.join(directory, `stele-language-swift-${platform}`);
    run("node", [path.join("languages", "swift", "scripts", "build.mts"), "--triple", triple, "--out", output], {
      stdio: ["ignore", "ignore", "inherit"],
    });
    files.push({ path: `swift/stele-language-swift-${platform}`, content: readFileSync(output), platform, executable: true });
  }
  // The executables link SwiftSyntax statically; its Apache license asks
  // binary distributions to include it.
  files.push({
    path: "swift/LICENSE.swift-syntax",
    content: readFileSync(path.join(root, "release", "notices", "LICENSE.swift-syntax")),
    platform: "any",
    executable: false,
  });
  return { files, command: [path.join(directory, `stele-language-swift-${hostGoPlatform()}`)] };
}

/**
 * The stele-spec version stele-artifact.json pins, whose conformance cases
 * the release runs over the asset.
 */
function conformedTo(): string {
  const pin = JSON.parse(readFileSync(path.join(root, "stele-artifact.json"), "utf8")) as { version?: unknown };
  if (typeof pin.version !== "string") {
    throw new Error("release: stele-artifact.json names no version");
  }
  return pin.version;
}

function bundle(built: BuiltAdapter): BundledAdapter {
  const { files, runtime, command } = built;
  return { describe: describe(command, command.join(" ")), ...(runtime === undefined ? {} : { runtime }), files };
}

/** Writes one asset and its checksum file from a manifest and its adapters. */
function writeAsset(out: string, name: string, manifest: Manifest, adapters: BundledAdapter[]): Asset {
  const members: ArchiveFile[] = [
    { name: "package/LICENSE", content: readFileSync(path.join(root, "LICENSE")), executable: false },
    { name: "package/manifest.json", content: Buffer.from(manifestText(manifest)), executable: false },
    ...adapters.flatMap((adapter) =>
      adapter.files.map((file) => ({ name: `package/${file.path}`, content: file.content, executable: file.executable })),
    ),
  ];
  const archive = writeArchive(members);
  mkdirSync(out, { recursive: true });
  const asset = path.join(out, name);
  const checksum = `${asset}.sha256`;
  writeFileSync(asset, archive);
  writeFileSync(checksum, `${sha256(archive)}  ${name}\n`);
  return { asset, checksum, manifest };
}

/**
 * Builds the release assets into a directory and returns their paths and
 * manifests: the main asset, and the Swift adapter's own asset when `swift`
 * is true, which needs a macOS host with Swift 6.
 *
 * @implements req.releaseartifacts.b422e7af9d5f Build one asset and its checksum
 * @implements req.releaseartifacts.24d0e4baaa42 Take every adapter's identity from its describe answer
 * @implements req.swiftadapter.cd9297c64dd7 Build the Swift adapter's own asset beside the main one
 */
export function buildRelease(out: string, revision?: string, swift = process.platform === "darwin"): Release {
  const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version: string };
  const buildRevision = revision ?? run("git", ["rev-parse", "HEAD"], { env: gitEnvironment(process.env) }).toString("utf8").trim();
  const scratch = mkdtempSync(path.join(tmpdir(), "stele-languages-release-"));
  const manifest = (adapters: BundledAdapter[], packageName: ManifestPackage) =>
    buildManifest(version, buildRevision, conformedTo(), adapters, packageName);
  try {
    const adapters = [buildGo(scratch), buildTypeScript(scratch)].map(bundle);
    const main = writeAsset(out, `stele-languages-${version}.tgz`, manifest(adapters, "@stele/languages"), adapters);
    let swiftAsset: Asset | undefined;
    if (swift) {
      const swiftAdapters = [bundle(buildSwift(scratch))];
      swiftAsset = writeAsset(
        out,
        `stele-language-swift-${version}.tgz`,
        manifest(swiftAdapters, "@stele/language-swift"),
        swiftAdapters,
      );
    }
    return { ...main, swift: swiftAsset };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === import.meta.filename) {
  const option = (name: string): string | undefined => {
    const index = process.argv.indexOf(name);
    return index === -1 ? undefined : process.argv[index + 1];
  };
  const out = option("--out");
  if (out === undefined) {
    console.error("release: name the output directory with --out");
    process.exit(2);
  }
  const release = buildRelease(path.resolve(out), option("--revision"));
  console.log(release.asset);
  console.log(release.checksum);
  if (release.swift === undefined) {
    console.error("release: the Swift adapter is built only on macOS; this build has no Swift asset");
  } else {
    console.log(release.swift.asset);
    console.log(release.swift.checksum);
  }
}
