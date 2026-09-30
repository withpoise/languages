import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { gitEnvironment } from "../../conformance/pin.ts";
import { adapterCommand, unpackAsset } from "../asset.ts";
import { buildRelease, type Release } from "../build.ts";
import { sha256 } from "../manifest.ts";

const root = path.resolve(import.meta.dirname, "..", "..");
const stele = path.join(root, ".stele", "node_modules", ".bin", "stele");
const scratch = mkdtempSync(path.join(tmpdir(), "stele-languages-release-test-"));
let first: Release;
let second: Release;

before(() => {
  first = buildRelease(path.join(scratch, "first"));
  second = buildRelease(path.join(scratch, "second"));
});

after(() => {
  rmSync(scratch, { recursive: true, force: true });
});

// @verifies scn.releaseartifacts.613462d6be41.integration
test("builds the asset twice with identical bytes", () => {
  const version = (JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version: string }).version;
  assert.equal(path.basename(first.asset), `stele-languages-${version}.tgz`);
  const bytes = readFileSync(first.asset);
  assert.ok(bytes.equals(readFileSync(second.asset)), "the two builds differ");
  assert.equal(readFileSync(first.checksum, "utf8"), `${sha256(bytes)}  stele-languages-${version}.tgz\n`);
  assert.equal(readFileSync(second.checksum, "utf8"), readFileSync(first.checksum, "utf8"));
});

// @verifies scn.releaseartifacts.cadbd3cd2863.integration
test("names each adapter by its describe answer and lists its files with their platforms and digests", () => {
  const unpacked = unpackAsset(readFileSync(first.asset), path.join(scratch, "unpacked"));
  const { manifest } = unpacked;
  assert.deepEqual(manifest, first.manifest);
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, env: gitEnvironment(process.env), encoding: "utf8" });
  assert.equal(manifest.buildRevision, head.stdout.trim());
  const pin = JSON.parse(readFileSync(path.join(root, "stele-artifact.json"), "utf8")) as { version: string };
  assert.equal(manifest.conformedTo, pin.version);
  assert.deepEqual(manifest.protocolVersions, [1]);
  assert.deepEqual(manifest.adapters.map((adapter) => adapter.name), ["stele-go", "stele-typescript"]);
  const files = (name: string) =>
    manifest.adapters
      .find((adapter) => adapter.name === name)
      ?.files.map((file) => `${file.path} ${file.platform} ${file.executable ? "executable" : "data"}`);
  assert.deepEqual(files("stele-go"), [
    "go/LICENSE.golang any data",
    "go/stele-language-go-darwin-amd64 darwin-amd64 executable",
    "go/stele-language-go-darwin-arm64 darwin-arm64 executable",
    "go/stele-language-go-linux-amd64 linux-amd64 executable",
    "go/stele-language-go-linux-arm64 linux-arm64 executable",
  ]);
  assert.deepEqual(files("stele-typescript"), [
    "typescript/stele-language-typescript.cjs any executable",
    "typescript/stele-language-typescript.cjs.LEGAL.txt any data",
  ]);
  const engines = JSON.parse(readFileSync(path.join(root, "languages", "typescript", "package.json"), "utf8")) as {
    engines: { node: string };
  };
  assert.deepEqual(
    manifest.adapters.map((adapter) => adapter.runtime),
    [undefined, { node: engines.engines.node }],
  );
  for (const adapter of manifest.adapters) {
    for (const file of adapter.files) {
      assert.equal(sha256(readFileSync(path.join(unpacked.directory, file.path))), file.sha256, file.path);
    }
    const [program = "", ...args] = adapterCommand(unpacked, adapter);
    const answer = spawnSync(program, args, { input: '{"protocolVersion":1,"operation":"describe"}', encoding: "utf8" });
    assert.equal(answer.status, 0, answer.stderr);
    const described = JSON.parse(answer.stdout) as {
      adapter: { name: string; version: string };
      languages: { id: string; extensions: string[] }[];
    };
    assert.deepEqual(
      { name: adapter.name, version: adapter.version, languages: adapter.languages },
      { ...described.adapter, languages: described.languages },
    );
  }
});

// @verifies scn.releaseartifacts.5568c7f7a7c6.integration
test(
  "passes conformance from the unpacked asset",
  { skip: existsSync(stele) ? false : "the pinned Stele is not installed; run pnpm stele:install" },
  () => {
    const run = spawnSync("node", ["conformance/run.ts", "--asset", first.asset], { cwd: root, encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /# go\n/);
    assert.match(run.stdout, /# typescript\n/);
    assert.match(run.stdout, /stele-go 0\.1\.0/);
    assert.match(run.stdout, /✓ local\/test-names/);
    assert.doesNotMatch(run.stdout, /✗/);
  },
);
