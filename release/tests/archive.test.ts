import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fixedTime, readArchive, writeArchive } from "../archive.ts";

// @verifies scn.releaseartifacts.0a339c08d744.unit
test("writes regular files in a fixed order with fixed metadata", () => {
  const files = [
    { name: "package/b.txt", content: Buffer.from("b\n"), executable: false },
    { name: "package/a/x", content: Buffer.alloc(513, 1), executable: false },
    { name: "package/a/run", content: Buffer.from("#!/bin/sh\n"), executable: true },
  ];
  const archive = writeArchive(files);
  assert.deepEqual(writeArchive([...files].reverse()), archive);
  assert.equal(archive.readUInt32LE(4), 0, "the gzip header has no timestamp");
  assert.equal(archive[9], 3);
  const members = readArchive(archive);
  assert.deepEqual(
    members.map((member) => [member.name, member.type, member.mode.toString(8), member.mtime, member.uid, member.gid]),
    [
      ["package/a/run", "0", "755", fixedTime, 0, 0],
      ["package/a/x", "0", "644", fixedTime, 0, 0],
      ["package/b.txt", "0", "644", fixedTime, 0, 0],
    ],
  );
  assert.deepEqual(members[1]?.content, Buffer.alloc(513, 1));

  // The system tar reads it as the same regular files.
  const directory = mkdtempSync(path.join(tmpdir(), "stele-languages-archive-"));
  try {
    writeFileSync(path.join(directory, "a.tgz"), archive);
    const listing = spawnSync("tar", ["-tvzf", "a.tgz"], { cwd: directory, encoding: "utf8" });
    assert.equal(listing.status, 0, listing.stderr);
    const lines = listing.stdout.trim().split("\n");
    assert.equal(lines.length, 3);
    assert.ok(lines.every((line) => line.startsWith("-")), listing.stdout);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  assert.throws(() => writeArchive([files[0]!, files[0]!]), /archived twice/);
});
