// Decides whether a pushed tag may cut a release, from facts Git reports.

/** A semantic version without build metadata: MAJOR.MINOR.PATCH[-PRERELEASE]. */
const versionPattern =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?$/u;

export const tagPrefix = "languages-v";

export interface TagFacts {
  /** The pushed tag's name, such as languages-v0.1.0-rc.1. */
  tag: string;
  /** The version of the root package.json. */
  version: string;
  /** What the tag ref points to: "tag" for an annotated tag, "commit" for a lightweight one. */
  tagType: string;
  /** The commit the tag points to. */
  tagCommit: string;
  /** The commit being built. */
  headCommit: string;
  /** Whether main contains the tag's commit. */
  onMain: boolean;
}

export interface TagDecision {
  problems: string[];
  prerelease: boolean;
}

export function isVersion(version: string): boolean {
  return versionPattern.test(version);
}

/**
 * Decides whether a tag may cut a release: an annotated tag named
 * languages-v<version> for the root package.json's semantic version, on the
 * commit being built, which main contains. A version with a prerelease part
 * is published as a prerelease.
 *
 * @implements req.releaseartifacts.25d134ac84b1 Release only from an annotated tag on main that names the version
 */
export function decideTag(facts: TagFacts): TagDecision {
  const problems: string[] = [];
  if (!isVersion(facts.version)) {
    problems.push(`the version ${JSON.stringify(facts.version)} in package.json is not a semantic version MAJOR.MINOR.PATCH[-PRERELEASE]`);
  }
  if (facts.tag !== `${tagPrefix}${facts.version}`) {
    problems.push(`the tag ${facts.tag} does not name the version ${facts.version} in package.json; expected ${tagPrefix}${facts.version}`);
  }
  if (facts.tagCommit === "") {
    problems.push(`the tag ${facts.tag} does not exist in this clone`);
  } else {
    if (facts.tagType !== "tag") {
      problems.push(`the tag ${facts.tag} is not annotated; create it with git tag -a`);
    }
    if (facts.tagCommit !== facts.headCommit) {
      problems.push(`the tag ${facts.tag} points to ${facts.tagCommit}, not to the checked-out commit ${facts.headCommit}`);
    }
    if (!facts.onMain) {
      problems.push(`main does not contain the tag's commit ${facts.tagCommit}`);
    }
  }
  return { problems, prerelease: facts.version.includes("-") };
}
