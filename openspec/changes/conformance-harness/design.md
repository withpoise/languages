## Context

Language adapters prove themselves against the protocol and cases that Stele core ships in its package (jensvansteen/stele#64). stele-ui already consumes core's contract through a pinned private artifact (`stele-artifact.json` with version and SHA-256); this repository does the same, with one difference: no release carries the protocol yet, so the pin must also work for a commit.

## Goals / Non-Goals

**Goals:** the exact Stele that defines the protocol, reproducibly, locally and in CI; one command that proves every adapter; no core sources in this repository.

**Non-Goals:** the adapters themselves (one change each); embedding adapters in Stele releases; toolchains of languages without an adapter yet.

## Decisions

### 1. A pin that is a commit until a release exists

`release` is `null` while only a commit carries the protocol. The installer then builds the package from that commit: from a local checkout at that commit without tracked changes, or from a fresh clone in CI. Once a release carries it, `release` names the tag, asset, and SHA-256, and CI downloads and checks it instead, exactly as stele-ui does. A checkout install cannot be byte-compared with a release, because the package carries a host-selected binary; the commit is the identity.

### 2. Stele in `.stele/`, not in the workspace

The artifact is installed with npm into an ignored `.stele/` with its own `package.json`, so its bundled OpenSpec and binaries never enter the pnpm workspace or its lockfile, and `pnpm stele` runs it. The canonical cases are found beside its executable, as the conformance command expects.

### 3. Adapters and their cases are data

`conformance/adapters.json` lists each adapter's language, command, and build. An adapter's own cases live in `cases/<language>/` at the top level, outside the folders Stele scans, so the example anchors in their projects never count as this repository's anchors.

### 4. A protocol-only adapter checks the harness

Before any language adapter exists, and whenever the pin moves, `--self-test` runs the pinned Stele against a small adapter that handles no language and answers only the protocol cases.

## Risks / Trade-offs

- [Building core in CI needs Go and a token] → CI sets up Go 1.24 and uses `STELE_RELEASE_TOKEN`, the same read-only secret stele-ui uses; forked pull requests skip those jobs.
- [A commit pin can disappear after a squash merge] → The pin moves to the merged commit or a release when core merges; the pull request's head stays fetchable meanwhile.

## Verification plan

Proposed, awaiting approval.

| Scenario | Level | Evidence ID | Placement | Rationale |
|---|---|---|---|---|
| Reject a pin with an invalid value | unit | `scn.conformanceharness.54d6b66a5afa.unit` | `conformance/tests/pin.test.ts` | Pin reading is pure; a table covers every field. |
| Refuse a checkout at another commit | unit | `scn.conformanceharness.c9c09946c014.unit` | `conformance/tests/pin.test.ts` | The decision is pure over the commit and status that Git reports; creating repositories in tests is what jensvansteen/stele#53 warns against. |
| Refuse a release asset with another digest | unit | `scn.conformanceharness.5f4393a02859.unit` | `conformance/tests/pin.test.ts` | The decision is pure over the computed digest. |
| Report an installed Stele that does not match the pin | unit | `scn.conformanceharness.779914490680.unit` | `conformance/tests/pin.test.ts` | Pure over the installed version and receipt. |
| Run Git without a hook's variables | unit | `scn.conformanceharness.a54d70c19934.unit` | `conformance/tests/pin.test.ts` | The environment Git receives is computed by one function every Git call uses. |
| Reject an adapter entry without a command | unit | `scn.conformanceharness.9578073da653.unit` | `conformance/tests/harness.test.ts` | Manifest reading is pure. |
| Check the harness with the protocol-only adapter | integration | `scn.conformanceharness.35b792e6c94a.integration` | `conformance/tests/harness.test.ts` | The risk is the real pinned Stele and its shipped cases; only running it proves the wiring. |
