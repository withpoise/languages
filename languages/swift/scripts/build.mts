// Builds the stele-swift adapter with SwiftPM into one executable.
//
//   node scripts/build.mts [--triple <triple>] [--out <file>]
//
// The scratch path is below dist/, which Stele never scans, so SwiftSyntax's
// checked-out sources never reach this repository's own verification. Host
// paths are mapped to "." and symbols stripped, so the same commit and
// toolchain build the same bytes.
import { spawnSync } from "node:child_process";
import { copyFileSync, chmodSync, mkdirSync } from "node:fs";
import path from "node:path";

const packageDirectory = path.resolve(import.meta.dirname, "..");

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function run(program: string, args: string[]): string {
  const result = spawnSync(program, args, {
    cwd: packageDirectory,
    env: { ...process.env, ZERO_AR_DATE: "1" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (result.error !== undefined) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`build: ${program} ${args.join(" ")} exited with code ${String(result.status)}`);
  }
  return result.stdout;
}

/** Builds the adapter for a triple, or the host, and copies it to `out`. */
export function buildSwiftAdapter(out: string, triple?: string): void {
  // SwiftPM can reuse out/Products/Release across architectures. Keep a
  // separate output per target so a concurrent build cannot replace the
  // binary between compilation, --show-bin-path and the copy below.
  const buildDir = triple === undefined ? "build" : `build-${encodeURIComponent(triple)}`;
  const scratch = path.join(packageDirectory, "dist", buildDir);
  const args = [
    "build",
    "--configuration",
    "release",
    "--product",
    "stele-language-swift",
    "--scratch-path",
    scratch,
    // Prebuilt swift-syntax libraries serve only macros, which the adapter
    // has none of. Without them SwiftPM never writes its shared prebuilt
    // cache, where two builds at once on one machine collide.
    "--disable-experimental-prebuilts",
    "-Xswiftc",
    "-file-prefix-map",
    "-Xswiftc",
    `${packageDirectory}=.`,
    // The linker hashes the output into its UUID; without debug notes, which
    // name object files and their modification times, the hash depends on
    // the code alone.
    "-Xlinker",
    "-S",
    ...(triple === undefined ? [] : ["--triple", triple]),
  ];
  process.stderr.write(run("swift", args));
  const binary = path.join(run("swift", [...args, "--show-bin-path"]).trim(), "stele-language-swift");
  mkdirSync(path.dirname(out), { recursive: true });
  copyFileSync(binary, out);
  chmodSync(out, 0o755);
  if (process.platform === "darwin") {
    run("strip", ["-x", out]);
    // An ad-hoc signature names its file; a fixed identifier keeps the bytes
    // independent of the output's name.
    run("codesign", ["--force", "--sign", "-", "--identifier", "stele-language-swift", out]);
  } else {
    run("strip", ["--strip-unneeded", out]);
  }
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === import.meta.filename) {
  buildSwiftAdapter(path.resolve(option("--out") ?? path.join(packageDirectory, "dist", "stele-language-swift")), option("--triple"));
}
