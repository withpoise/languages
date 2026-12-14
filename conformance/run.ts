// Runs every adapter that conformance/adapters.json lists against the
// canonical cases of the pinned Stele, and its own cases under
// cases/<language>/.
//
//   node conformance/run.ts                    every adapter
//   node conformance/run.ts --language go      one adapter
//   node conformance/run.ts --self-test        the protocol-only adapter, to check the harness
//   node conformance/run.ts --asset <tgz>...   every adapter of the release assets, from their unpacked files
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { adapterCommand, unpackAsset } from "../release/asset.ts";
import { type AdapterEntry, parseAdapters } from "./adapters.ts";

const root = path.resolve(import.meta.dirname, "..");
const stele = path.join(root, ".stele", "node_modules", ".bin", "stele");

function run(command: string[], label: string): number {
  const [program = "", ...args] = command;
  const result = spawnSync(program, args, { cwd: root, stdio: "inherit" });
  if (result.error !== undefined) {
    console.error(`stele-languages: ${label}: ${result.error.message}`);
    return 2;
  }
  return result.status ?? 2;
}

/**
 * The pinned Stele's conformance command for an adapter, with its own cases
 * when it has them.
 *
 * @implements req.conformanceharness.bb2433b10ded Run each adapter with the pinned Stele
 */
function conformance(command: string[], cases: string | undefined): string[] {
  const extra = cases !== undefined && existsSync(path.join(root, cases)) ? ["--cases", cases] : [];
  return [stele, "language", "conformance", ...extra, "--", ...command];
}

if (!existsSync(stele)) {
  console.error("stele-languages: the pinned Stele is not installed; run pnpm stele:install first");
  process.exit(2);
}
/**
 * The command of each listed adapter from unpacked release assets: the
 * manifest adapter, in any of the assets, whose languages include the
 * entry's language.
 *
 * @implements req.releaseartifacts.42205354a05f Run every adapter of a release asset
 * @implements req.swiftadapter.cd9297c64dd7 Prove the Swift asset with the main asset
 * @implements req.kotlinadapter.4aace69cf11c Prove the Kotlin asset with the main asset
 */
function assetAdapters(assets: string[], directory: string, adapters: AdapterEntry[]): AdapterEntry[] {
  const installed = (
    JSON.parse(readFileSync(path.join(root, ".stele", "node_modules", "stele-spec", "package.json"), "utf8")) as { version: string }
  ).version;
  const unpacked = assets.map((asset, index) => {
    const result = unpackAsset(readFileSync(asset), path.join(directory, String(index)));
    if (result.manifest.conformedTo !== installed) {
      throw new Error(
        `stele-languages: ${path.basename(asset)} says it conformed to stele-spec ${result.manifest.conformedTo}, but ${installed} is installed`,
      );
    }
    console.log(
      `stele-languages: ${path.basename(asset)}, built from ${result.manifest.buildRevision}, against stele-spec ${installed}`,
    );
    return result;
  });
  return adapters.map((entry) => {
    for (const asset of unpacked) {
      const bundled = asset.manifest.adapters.find((adapter) => adapter.languages.some((language) => language.id === entry.language));
      if (bundled !== undefined) {
        return { language: entry.language, command: adapterCommand(asset, bundled) };
      }
    }
    throw new Error(`stele-languages: no asset has an adapter for ${entry.language}`);
  });
}

let failed = 0;
if (process.argv.includes("--self-test")) {
  failed = run(conformance(["node", "conformance/protocol-only.mjs"], undefined), "self-test");
} else {
  const only = process.argv[process.argv.indexOf("--language") + 1];
  const listed = parseAdapters(JSON.parse(readFileSync(path.join(root, "conformance", "adapters.json"), "utf8")))
    .filter((adapter) => !process.argv.includes("--language") || adapter.language === only);
  const assets: string[] = [];
  for (const [index, argument] of process.argv.entries()) {
    if (argument !== "--asset") {
      continue;
    }
    const asset = process.argv[index + 1];
    if (asset === undefined || asset.startsWith("--")) {
      console.error("stele-languages: name the release asset after --asset");
      process.exit(2);
    }
    assets.push(path.resolve(asset));
  }
  const scratch = assets.length === 0 ? undefined : mkdtempSync(path.join(tmpdir(), "stele-languages-asset-"));
  try {
    const adapters = scratch === undefined ? listed : assetAdapters(assets, scratch, listed);
    if (adapters.length === 0) {
      console.log("No adapter to check.");
    }
    for (const adapter of adapters) {
      console.log(`\n# ${adapter.language}`);
      const built = adapter.build === undefined ? 0 : run(adapter.build, `build ${adapter.language}`);
      // The TypeScript executable also owns JavaScript; core filters cases by described language.
      const cases = adapter.language === "typescript" ? "cases" : `cases/${adapter.language}`;
      const code = built === 0 ? run(conformance(adapter.command, cases), adapter.language) : built;
      failed = Math.max(failed, code);
    }
  } finally {
    if (scratch !== undefined) {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
}
process.exitCode = failed;
