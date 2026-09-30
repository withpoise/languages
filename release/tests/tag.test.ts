import assert from "node:assert/strict";
import { test } from "node:test";
import { decideTag, type TagFacts } from "../tag.ts";

const commit = "0123456789abcdef0123456789abcdef01234567";
const good: TagFacts = {
  tag: "languages-v0.1.0-rc.1",
  version: "0.1.0-rc.1",
  tagType: "tag",
  tagCommit: commit,
  headCommit: commit,
  onMain: true,
};

// @verifies scn.releaseartifacts.66e05dbf96a7.unit
test("refuses a tag that does not name the version", () => {
  const other = decideTag({ ...good, tag: "languages-v0.1.0-rc.2" });
  assert.equal(other.problems.length, 1);
  assert.match(other.problems[0] ?? "", /languages-v0\.1\.0-rc\.2 does not name the version 0\.1\.0-rc\.1/);
  const loose = decideTag({ ...good, tag: "languages-v0.1", version: "0.1" });
  assert.deepEqual(loose.problems.length, 1);
  assert.match(loose.problems[0] ?? "", /"0\.1" in package\.json is not a semantic version/);
  for (const version of ["01.0.0", "1.0.0+build", "v1.0.0", "1.0.0-", ""]) {
    assert.ok(decideTag({ ...good, tag: `languages-v${version}`, version }).problems.length > 0, version);
  }
  assert.ok(decideTag({ ...good, tag: "v0.1.0-rc.1" }).problems.length > 0);
});

// @verifies scn.releaseartifacts.800fa6934f10.unit
test("refuses a lightweight tag or a commit off main", () => {
  assert.match(decideTag({ ...good, tagType: "commit" }).problems.join("\n"), /is not annotated/);
  assert.match(decideTag({ ...good, onMain: false }).problems.join("\n"), /main does not contain/);
  assert.match(decideTag({ ...good, headCommit: "f".repeat(40) }).problems.join("\n"), /not to the checked-out commit/);
  const all = decideTag({ ...good, tagType: "commit", headCommit: "f".repeat(40), onMain: false });
  assert.equal(all.problems.length, 3);
  assert.deepEqual(decideTag({ ...good, tagType: "", tagCommit: "", onMain: false }).problems, [
    "the tag languages-v0.1.0-rc.1 does not exist in this clone",
  ]);
});

// @verifies scn.releaseartifacts.cbe132cb5f43.unit
test("accepts an annotated tag on main and marks prereleases", () => {
  assert.deepEqual(decideTag(good), { problems: [], prerelease: true });
  assert.deepEqual(decideTag({ ...good, tag: "languages-v0.1.0", version: "0.1.0" }), { problems: [], prerelease: false });
});
