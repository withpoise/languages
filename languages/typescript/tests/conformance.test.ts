import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const adapter = path.resolve(import.meta.dirname, "..");
const root = path.resolve(adapter, "..", "..");
const stele = path.join(root, ".stele", "node_modules", ".bin", "stele");

// @verifies scn.typescriptadapter.e7466785914e.integration
test(
  "passes the canonical and its own conformance cases with the pinned Stele",
  { skip: existsSync(stele) ? false : "the pinned Stele is not installed; run pnpm stele:install" },
  () => {
    const build = spawnSync("node", ["scripts/build.mts"], { cwd: adapter, encoding: "utf8" });
    assert.equal(build.status, 0, build.stderr);
    const bundle = path.join(adapter, "dist", "stele-language-typescript.cjs");
    const run = spawnSync(stele, ["language", "conformance", "--cases", "cases", "--", "node", bundle], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /✓ typescript\/declarations/);
    assert.match(run.stdout, /✓ local\/typescript\/jsx/);
    assert.match(run.stdout, /✓ local\/javascript\/subpath-imports/);
    assert.doesNotMatch(run.stdout, /✗/);
  },
);
