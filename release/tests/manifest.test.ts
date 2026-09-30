import assert from "node:assert/strict";
import { test } from "node:test";
import { buildManifest, type BundledAdapter, type Runtime, sha256 } from "../manifest.ts";

const revision = "0123456789abcdef0123456789abcdef01234567";

function adapter(
  name: string,
  protocolVersions: number[],
  languages: { id: string; extensions: string[] }[],
  runtime?: Runtime,
): BundledAdapter {
  return {
    describe: { adapter: { name, version: "0.1.0" }, protocolVersions, languages },
    ...(runtime === undefined ? {} : { runtime }),
    files: [
      { path: `${name}/z`, content: Buffer.from("z"), platform: "any", executable: false },
      { path: `${name}/a`, content: Buffer.from("a"), platform: runtime === undefined ? "linux-arm64" : "any", executable: true },
    ],
  };
}

const go = [{ id: "go", extensions: [".go"] }];
const typescript = [
  { id: "javascript", extensions: [".js"] },
  { id: "typescript", extensions: [".mts", ".ts"] },
];

test("assembles the manifest from describe answers, runtimes, and digests", () => {
  const manifest = buildManifest("0.1.0-rc.1", revision, "0.1.0-rc.13", [
    adapter("stele-typescript", [1], typescript, { node: ">=24.0.0" }),
    adapter("stele-go", [1, 2], go),
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(manifest)), {
    schemaVersion: 1,
    package: "@stele/languages",
    version: "0.1.0-rc.1",
    buildRevision: revision,
    conformedTo: "0.1.0-rc.13",
    protocolVersions: [1],
    adapters: [
      {
        name: "stele-go",
        version: "0.1.0",
        languages: go,
        files: [
          { path: "stele-go/a", platform: "linux-arm64", executable: true, sha256: sha256(Buffer.from("a")) },
          { path: "stele-go/z", platform: "any", executable: false, sha256: sha256(Buffer.from("z")) },
        ],
      },
      {
        name: "stele-typescript",
        version: "0.1.0",
        runtime: { node: ">=24.0.0" },
        languages: typescript,
        files: [
          { path: "stele-typescript/a", platform: "any", executable: true, sha256: sha256(Buffer.from("a")) },
          { path: "stele-typescript/z", platform: "any", executable: false, sha256: sha256(Buffer.from("z")) },
        ],
      },
    ],
  });
  assert.throws(() => buildManifest("0.1", revision, "0.1.0", [adapter("stele-go", [1], go)]), /not a semantic version/);
  assert.throws(() => buildManifest("0.1.0", "abc", "0.1.0", [adapter("stele-go", [1], go)]), /not a full commit hash/);
  assert.throws(() => buildManifest("0.1.0", revision, "latest", [adapter("stele-go", [1], go)]), /conformed Stele version/);
  const unknown = adapter("stele-go", [1], go);
  unknown.files[1] = { ...unknown.files[1]!, platform: "windows-amd64" as "any" };
  assert.throws(() => buildManifest("0.1.0", revision, "0.1.0", [unknown]), /known platforms/);
});

// @verifies scn.releaseartifacts.922392da7c6f.unit
test("refuses adapters that share no protocol version", () => {
  assert.throws(
    () => buildManifest("0.1.0", revision, "0.1.0", [adapter("stele-go", [1], go), adapter("stele-typescript", [2], typescript)]),
    /share no protocol version: stele-go \[1\], stele-typescript \[2\]/,
  );
});
