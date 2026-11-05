// Rebuilds grammar/tree-sitter-kotlin.wasm from the commit and patches that
// grammar/grammar.json records, and records the new file's SHA-256. Run it
// only to move the pin: it clones the grammar, needs network access, and lets
// the tree-sitter CLI download its WASI SDK. Two builds are not byte-identical,
// so the committed file, not this script, is what releases ship.
//
//   node scripts/grammar.mts [--commit <sha>]
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

interface GrammarRecord {
  repository: string;
  commit: string;
  patches: string[];
  treeSitterCli: string;
  file: string;
  sha256: string;
}

const grammar = path.resolve(import.meta.dirname, "..", "grammar");
const recordPath = path.join(grammar, "grammar.json");
const record = JSON.parse(readFileSync(recordPath, "utf8")) as GrammarRecord;
const commitIndex = process.argv.indexOf("--commit");
const commit = commitIndex === -1 ? record.commit : (process.argv[commitIndex + 1] ?? "");
if (!/^[0-9a-f]{40}$/u.test(commit)) {
  console.error("grammar: name a full commit hash");
  process.exit(2);
}

function run(program: string, args: string[], options: SpawnSyncOptions = {}): void {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const result = spawnSync(program, args, { stdio: "inherit", ...options, env });
  if (result.status !== 0) {
    throw new Error(`grammar: ${program} ${args.join(" ")} exited with code ${String(result.status)}`);
  }
}

const scratch = mkdtempSync(path.join(tmpdir(), "stele-kotlin-grammar-"));
try {
  const checkout = path.join(scratch, "tree-sitter-kotlin");
  // Fetch only the pinned commit, without downloading the grammar's history.
  run("git", ["init", "--quiet", checkout]);
  run("git", ["fetch", "--quiet", "--depth=1", record.repository, commit], { cwd: checkout });
  run("git", ["checkout", "--quiet", "FETCH_HEAD"], { cwd: checkout });
  for (const patch of record.patches) {
    run("git", ["apply", path.join(grammar, patch)], { cwd: checkout });
  }
  const cli = `tree-sitter-cli@${record.treeSitterCli}`;
  run("npx", ["--yes", cli, "generate"], { cwd: checkout });
  run("npx", ["--yes", cli, "test"], { cwd: checkout });
  const output = path.join(scratch, record.file);
  run("npx", ["--yes", cli, "build", "--wasm", "-o", output, "."], { cwd: checkout });
  copyFileSync(output, path.join(grammar, record.file));
  copyFileSync(path.join(checkout, "LICENSE"), path.join(grammar, "LICENSE"));
  const sha256 = createHash("sha256").update(readFileSync(output)).digest("hex");
  writeFileSync(recordPath, `${JSON.stringify({ ...record, commit, sha256 }, null, 2)}\n`);
  console.log(`grammar: ${record.file} rebuilt from ${commit}, sha256 ${sha256}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
