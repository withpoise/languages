import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { adapter } from "./helpers.ts";

const root = path.resolve(import.meta.dirname, "..", "..", "..");
const stele = path.join(root, ".stele", "node_modules", ".bin", "stele");

// @verifies scn.swiftadapter.4a5d1dcab66a.integration
test(
  "passes the protocol cases and its own Swift cases with the pinned Stele",
  { skip: existsSync(stele) ? false : "the pinned Stele is not installed; run pnpm stele:install" },
  () => {
    const run = spawnSync(stele, ["language", "conformance", "--cases", "cases/swift", "--", adapter], { cwd: root, encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    for (const name of ["protocol/describe", "local/annotations", "local/declarations", "local/dependencies", "local/errors", "local/overlay", "local/tests"]) {
      assert.match(run.stdout, new RegExp(`✓ ${name}\\b`));
    }
    assert.doesNotMatch(run.stdout, /✗/);
  },
);
