// Checks that a pushed tag may cut a release, and prints whether it is a
// prerelease. Run by the release workflow after it fetched the tag and main.
//
//   node release/check-tag.ts languages-v0.1.0-rc.1
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gitEnvironment } from "../conformance/pin.ts";
import { decideTag, type TagDecision } from "./tag.ts";

const root = path.resolve(import.meta.dirname, "..");

function git(args: string[]): { status: number; output: string } {
  const result = spawnSync("git", args, { cwd: root, env: gitEnvironment(process.env), encoding: "utf8" });
  return { status: result.status ?? 2, output: (result.stdout ?? "").trim() };
}

/**
 * The step output the release workflow publishes with: whether the release
 * is a prerelease.
 *
 * @implements req.releaseartifacts.d3aa2ea4140b Tell the release workflow how to publish
 */
function workflowOutput(decision: TagDecision): string {
  return `prerelease=${String(decision.prerelease)}`;
}

const tag = process.argv[2];
if (tag === undefined || tag === "") {
  console.error("release: name the tag, such as languages-v0.1.0-rc.1");
  process.exit(2);
}
const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version?: unknown };
const tagCommit = git(["rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`]).output;
const decision = decideTag({
  tag,
  version: typeof version === "string" ? version : "",
  tagType: git(["cat-file", "-t", `refs/tags/${tag}`]).output,
  tagCommit,
  headCommit: git(["rev-parse", "HEAD"]).output,
  onMain: tagCommit !== "" && git(["merge-base", "--is-ancestor", tagCommit, "refs/remotes/origin/main"]).status === 0,
});
if (decision.problems.length > 0) {
  for (const problem of decision.problems) {
    console.error(`release: ${problem}`);
  }
  process.exit(1);
}
console.log(workflowOutput(decision));
