// Runs every adapter that conformance/adapters.json lists against the
// canonical cases of the pinned Stele, and its own cases under
// cases/<language>/.
//
//   node conformance/run.ts                    every adapter
//   node conformance/run.ts --language go      one adapter
//   node conformance/run.ts --self-test        the protocol-only adapter, to check the harness
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseAdapters } from "./adapters.ts";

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
let failed = 0;
if (process.argv.includes("--self-test")) {
  failed = run(conformance(["node", "conformance/protocol-only.mjs"], undefined), "self-test");
} else {
  const only = process.argv[process.argv.indexOf("--language") + 1];
  const adapters = parseAdapters(JSON.parse(readFileSync(path.join(root, "conformance", "adapters.json"), "utf8")))
    .filter((adapter) => !process.argv.includes("--language") || adapter.language === only);
  if (adapters.length === 0) {
    console.log("No adapter to check.");
  }
  for (const adapter of adapters) {
    console.log(`\n# ${adapter.language}`);
    const built = adapter.build === undefined ? 0 : run(adapter.build, `build ${adapter.language}`);
    const code = built === 0 ? run(conformance(adapter.command, `cases/${adapter.language}`), adapter.language) : built;
    failed = Math.max(failed, code);
  }
}
process.exitCode = failed;
