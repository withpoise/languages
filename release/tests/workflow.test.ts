import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const workflow = readFileSync(path.resolve(import.meta.dirname, "..", "..", ".github", "workflows", "release.yml"), "utf8");

function position(text: string): number {
  const index = workflow.indexOf(text);
  assert.notEqual(index, -1, `the release workflow lacks ${text}`);
  return index;
}

// @verifies scn.releaseartifacts.305c8a1780ac.unit
test("checks, builds, and proves before publishing", () => {
  assert.match(workflow, /^on:\n {2}push:\n {4}tags: \["languages-v\*"\]\n\n/mu);
  assert.match(workflow, /^permissions:\n {2}contents: write\n\n/mu);
  assert.equal(workflow.match(/^\s*runs-on:.*$/gmu)?.join(), "    runs-on: [self-hosted, stele-mac]");
  for (const action of ["actions/checkout@v7", "pnpm/action-setup@v6", "actions/setup-node@v7", "actions/setup-go@v7"]) {
    position(`uses: ${action}`);
  }
  assert.deepEqual(workflow.match(/uses: \S+/gu), [
    "uses: actions/checkout@v7",
    "uses: pnpm/action-setup@v6",
    "uses: actions/setup-node@v7",
    "uses: actions/setup-go@v7",
  ]);
  position("dest: ${{ runner.temp }}/setup-pnpm");
  position("package-manager-cache: false");
  assert.match(workflow, /setup-go@v7\n\s+with:\n\s+go-version: "1\.24"\n\s+cache: false\n/u);
  assert.doesNotMatch(workflow, /cache: true|actions\/cache/u);

  const check = position("node release/check-tag.ts");
  const build = position("pnpm release:build");
  const prove = position("node conformance/run.ts");
  const publish = position("gh release create");
  assert.ok(check < build && build < prove && prove < publish, "the steps run out of order");
  assert.match(workflow.slice(publish), /"\$asset" "\$asset\.sha256"/u);
  assert.match(workflow.slice(publish), /--verify-tag/u);
  assert.match(workflow, /GH_TOKEN: \$\{\{ github\.token \}\}\n\s+PRERELEASE: \$\{\{ steps\.tag\.outputs\.prerelease \}\}/u);
  assert.match(workflow, /flags\+=\(--prerelease\)/u);
});

// @verifies scn.swiftadapter.0e8ea8ba994e.unit
test("proves both assets before publishing both with their checksums", () => {
  const build = position("pnpm release:build");
  const prove = position("node conformance/run.ts");
  const publish = position("gh release create");
  assert.ok(build < prove && prove < publish, "the steps run out of order");
  const proving = workflow.slice(prove, publish);
  assert.match(proving, /--asset "\$RUNNER_TEMP\/release\/stele-languages-\$\{version\}\.tgz"/u);
  assert.match(proving, /--asset "\$RUNNER_TEMP\/release\/stele-language-swift-\$\{version\}\.tgz"/u);
  assert.match(workflow, /swift="\$RUNNER_TEMP\/release\/stele-language-swift-\$\{GITHUB_REF_NAME#languages-v\}\.tgz"/u);
  assert.match(workflow.slice(publish), /"\$asset" "\$asset\.sha256" "\$kotlin" "\$kotlin\.sha256" "\$swift" "\$swift\.sha256"/u);
});

// @verifies scn.kotlinadapter.8db56a41d18e.unit
test("proves the Kotlin asset before publishing it with its checksum", () => {
  const build = position("pnpm release:build");
  const prove = position("node conformance/run.ts");
  const publish = position("gh release create");
  assert.ok(build < prove && prove < publish, "the steps run out of order");
  const proving = workflow.slice(prove, publish);
  assert.match(proving, /--asset "\$RUNNER_TEMP\/release\/stele-language-kotlin-\$\{version\}\.tgz"/u);
  assert.match(workflow, /kotlin="\$RUNNER_TEMP\/release\/stele-language-kotlin-\$\{GITHUB_REF_NAME#languages-v\}\.tgz"/u);
  assert.match(workflow.slice(publish), /"\$kotlin" "\$kotlin\.sha256"/u);
  assert.match(workflow.slice(publish), /shasum -a 256 -c .*\$\(basename "\$kotlin"\)\.sha256/u);
});
