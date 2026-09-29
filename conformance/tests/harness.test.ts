import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseAdapters } from "../adapters.ts";

const root = path.resolve(import.meta.dirname, "..", "..");
const stele = path.join(root, ".stele", "node_modules", ".bin", "stele");

test("reads the adapters of the repository", () => {
  const adapters = parseAdapters([
    { language: "typescript", build: ["pnpm", "build"], command: ["node", "dist/adapter.cjs"] },
    { language: "go", command: ["stele-go"] },
  ]);
  assert.deepEqual(adapters.map((adapter) => adapter.language), ["typescript", "go"]);
  assert.equal(adapters[1]?.build, undefined);
});

// @verifies scn.conformanceharness.9578073da653.unit
test("rejects an adapter entry without a command", () => {
  for (const [entries, message] of [
    [{}, /must be a list/],
    [[1], /\[0\] must be an object/],
    [[{ language: "go" }], /\[0\].command must be a non-empty list/],
    [[{ language: "go", command: [] }], /\[0\].command must be a non-empty list/],
    [[{ language: "Go", command: ["x"] }], /\[0\].language must be/],
    [[{ language: "go", command: ["x"] }, { language: "go", command: ["y"] }], /\[1\].language must be a new/],
    [[{ language: "go", command: ["x"], build: [""] }], /\[0\].build must be/],
    [[{ language: "go", command: ["x"], cwd: "." }], /\[0\].cwd is not a field/],
  ] as const) {
    assert.throws(() => parseAdapters(entries), message);
  }
});

// @verifies scn.conformanceharness.35b792e6c94a.integration
test(
  "checks the harness and the pinned Stele with the protocol-only adapter",
  { skip: existsSync(stele) ? false : "the pinned Stele is not installed; run pnpm stele:install" },
  () => {
    const result = spawnSync("node", ["conformance/run.ts", "--self-test"], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /✓ protocol\/unsupported-version/);
    assert.match(result.stdout, /Stele ships no canonical cases for none/);
  },
);
