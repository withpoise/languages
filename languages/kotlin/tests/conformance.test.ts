import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const adapter = path.resolve(import.meta.dirname, "..");
const root = path.resolve(adapter, "..", "..");
const stele = path.join(root, ".stele", "node_modules", ".bin", "stele");

// @verifies scn.kotlinadapter.e690d8b1e5e0.integration
// @verifies scn.kotlinfunctiontypes.8a2edbf511ab.integration
test(
  "passes the protocol cases and its own Kotlin cases with the pinned Stele",
  { skip: existsSync(stele) ? false : "the pinned Stele is not installed; run pnpm stele:install" },
  () => {
    const build = spawnSync("node", ["scripts/build.mts"], { cwd: adapter, encoding: "utf8" });
    assert.equal(build.status, 0, build.stderr);
    const bundle = path.join(adapter, "dist", "stele-language-kotlin.cjs");
    const run = spawnSync(stele, ["language", "conformance", "--cases", "cases/kotlin", "--", "node", bundle], { cwd: root, encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    for (const name of ["protocol/describe", "local/annotations", "local/declarations", "local/dependencies", "local/errors", "local/overlay", "local/tests", "local/nullable-function-types"]) {
      assert.match(run.stdout, new RegExp(`✓ ${name}\\b`));
    }
    assert.doesNotMatch(run.stdout, /✗/);
  },
);
