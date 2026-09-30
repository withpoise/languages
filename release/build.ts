// Builds the release asset: every first-party adapter, described by itself,
// in one reproducible stele-languages-<version>.tgz with its manifest, and a
// .sha256 file beside it.
//
//   node release/build.ts --out <directory> [--revision <commit>]
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gitEnvironment } from "../conformance/pin.ts";
import { type ArchiveFile, writeArchive } from "./archive.ts";
import { goPlatforms, hostGoPlatform } from "./asset.ts";
import { type AdapterFile, buildManifest, type Manifest, manifestText, parseDescribe, sha256 } from "./manifest.ts";

const root = path.resolve(import.meta.dirname, "..");

export interface Release {
  asset: string;
  checksum: string;
  manifest: Manifest;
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

function buildTypeScript(directory: string): { files: AdapterFile[]; command: string[] } {
  // Into the scratch directory, so a concurrent test of the package never
  // reads a bundle this build is writing.
  const bundle = path.join(directory, "stele-language-typescript.cjs");
  run("node", [path.join("languages", "typescript", "scripts", "build.mts"), "--out", bundle], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  return {
    files: [
      { path: "typescript/stele-language-typescript.cjs", content: readFileSync(bundle), executable: true },
      { path: "typescript/stele-language-typescript.cjs.LEGAL.txt", content: readFileSync(`${bundle}.LEGAL.txt`), executable: false },
    ],
    command: ["node", bundle],
  };
}

function buildGo(directory: string): { files: AdapterFile[]; command: string[] } {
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
    files.push({ path: `go/${name}`, content: readFileSync(output), executable: true });
  }
  // The executables link Go's standard library, whose license asks binary
  // distributions to reproduce its notice. Not every Go installation ships
  // the file, so the release keeps its own copy.
  files.push({
    path: "go/LICENSE.golang",
    content: readFileSync(path.join(root, "release", "notices", "LICENSE.golang")),
    executable: false,
  });
  return { files, command: [path.join(directory, `stele-language-go-${hostGoPlatform()}`)] };
}

/**
 * Builds the release asset into a directory and returns its paths and
 * manifest.
 *
 * @implements req.releaseartifacts.b422e7af9d5f Build one asset and its checksum
 * @implements req.releaseartifacts.24d0e4baaa42 Take every adapter's identity from its describe answer
 */
export function buildRelease(out: string, revision?: string): Release {
  const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version: string };
  const buildRevision = revision ?? run("git", ["rev-parse", "HEAD"], { env: gitEnvironment(process.env) }).toString("utf8").trim();
  const scratch = mkdtempSync(path.join(tmpdir(), "stele-languages-release-"));
  try {
    const adapters = [buildGo(scratch), buildTypeScript(scratch)].map(({ files, command }) => ({
      describe: describe(command, command.join(" ")),
      files,
    }));
    const manifest = buildManifest(version, buildRevision, adapters);
    const members: ArchiveFile[] = [
      { name: "package/LICENSE", content: readFileSync(path.join(root, "LICENSE")), executable: false },
      { name: "package/manifest.json", content: Buffer.from(manifestText(manifest)), executable: false },
      ...adapters.flatMap((adapter) =>
        adapter.files.map((file) => ({ name: `package/${file.path}`, content: file.content, executable: file.executable })),
      ),
    ];
    const archive = writeArchive(members);
    mkdirSync(out, { recursive: true });
    const name = `stele-languages-${version}.tgz`;
    const asset = path.join(out, name);
    const checksum = `${asset}.sha256`;
    writeFileSync(asset, archive);
    writeFileSync(checksum, `${sha256(archive)}  ${name}\n`);
    return { asset, checksum, manifest };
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
}
