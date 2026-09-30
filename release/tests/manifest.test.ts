import assert from "node:assert/strict";
import { test } from "node:test";
import { buildManifest, type BundledAdapter, sha256 } from "../manifest.ts";

const revision = "0123456789abcdef0123456789abcdef01234567";

function adapter(name: string, protocolVersions: number[], extensions: Record<string, string[]>): BundledAdapter {
  return {
    describe: {
      adapter: { name, version: "0.1.0" },
      protocolVersions,
      languages: Object.entries(extensions).map(([id, list]) => ({ id, extensions: list })),
    },
    files: [
      { path: `${name}/z`, content: Buffer.from("z"), executable: false },
      { path: `${name}/a`, content: Buffer.from("a"), executable: true },
    ],
  };
}

test("assembles the manifest from describe answers and digests", () => {
  const manifest = buildManifest("0.1.0-rc.1", revision, [
    adapter("stele-typescript", [1], { typescript: [".ts", ".mts"], javascript: [".js"] }),
    adapter("stele-go", [1, 2], { go: [".go"] }),
  ]);
  assert.deepEqual(manifest, {
    schemaVersion: 1,
    package: "@stele/languages",
    version: "0.1.0-rc.1",
    buildRevision: revision,
    protocolVersions: [1],
    adapters: [
      {
        name: "stele-go", version: "0.1.0", languages: ["go"], extensions: [".go"],
        files: [{ path: "stele-go/a", sha256: sha256(Buffer.from("a")) }, { path: "stele-go/z", sha256: sha256(Buffer.from("z")) }],
      },
      {
        name: "stele-typescript", version: "0.1.0", languages: ["javascript", "typescript"], extensions: [".js", ".mts", ".ts"],
        files: [
          { path: "stele-typescript/a", sha256: sha256(Buffer.from("a")) },
          { path: "stele-typescript/z", sha256: sha256(Buffer.from("z")) },
        ],
      },
    ],
  });
  assert.throws(() => buildManifest("0.1", revision, [adapter("stele-go", [1], { go: [".go"] })]), /not a semantic version/);
  assert.throws(() => buildManifest("0.1.0", "abc", [adapter("stele-go", [1], { go: [".go"] })]), /not a full commit hash/);
});

// @verifies scn.releaseartifacts.922392da7c6f.unit
test("refuses adapters that share no protocol version", () => {
  assert.throws(
    () => buildManifest("0.1.0", revision, [adapter("stele-go", [1], { go: [".go"] }), adapter("stele-typescript", [2], { typescript: [".ts"] })]),
    /share no protocol version: stele-go \[1\], stele-typescript \[2\]/,
  );
});
