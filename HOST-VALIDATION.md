# Issue #174 host validation — 2026-11-13

Worktree: `/Users/m1/Projects/stele/worktrees/stele-languages-subpath-imports-174`.
Branch: `fix/subpath-imports-174`, based on fetched adapter `origin/main` (`100b70b`). Only the TypeScript resolver fix, its tests, its TypeScript/JavaScript cases, its conformance harness change, the coordinated OpenSpec change, and this handoff belong to the branch. Unrelated AGENTS.md, README.md and AGENTS.md.bak-20261103 changes remain on the main checkout, untouched.

jensvs authorized preparing a normal-hook commit only. No push, PR, release, Stele approval or approval-log entry is authorized here.

```zsh
cd ~/Projects/stele/worktrees/stele-languages-subpath-imports-174
export MISE_GO_VERSION=1.24.13 MISE_GOLANGCI_LINT_VERSION=2.13.2
pnpm install --frozen-lockfile
pnpm stele:check
# If .stele is absent, install the artifact named by stele-artifact.json:
# pnpm stele:install -- --release
pnpm verify
git diff --cached --check
git commit -m 'fix(typescript): resolve package subpath imports (#174)'
```

The repository has a pre-push verification hook and no pre-commit hook. Keep the configured hooks enabled. Report any verification failure explicitly; do not record approvals or bypass checks. The new linkage plan has five evidence entries requiring separate maintainer approval. The release tests compile Swift for both Mac architectures and check archive reproducibility; keep source files unchanged while verification runs.

Release order: review/land this adapter commit, maintainer adapter release, then promote core's complete languages.pin.json from that real release and rerun core gates. Do not create a synthetic release pin to make core package proof pass.

## Host attempt results (2026-11-13)

- `pnpm install --frozen-lockfile`: passed; hooks remain configured as `.githooks`.
- `pnpm verify`: started normally. Pinned Stele integrity check and every workspace typecheck passed. The Go tests, 9 harness tests, 32 Kotlin tests and 23 TypeScript tests passed. Swift/release builds were still running when concurrent core validation exhausted host disk space. This verification process was explicitly stopped; the full gate is **incomplete**, not green. Only ignored Swift output created in this new worktree was removed to recover space.
- After recovery, `pnpm --filter @stele/language-typescript typecheck` and `pnpm --filter @stele/language-typescript test`: passed again; all 23 tests, including canonical and adapter-owned JavaScript/TypeScript conformance, passed.
- `git diff --cached --check`: passed. No source files changed during the release reproducibility checks. No approval-log entry or Stele approval was added.

Before push/landing, rerun full `pnpm verify` on the host with sufficient disk headroom and complete the separate maintainer linkage review. Its five new evidence entries remain unapproved as explicitly requested. A normal local commit is possible because this repository has no pre-commit hook; this does not imply the pre-push gate is green. Logs: `/tmp/stele-174-adapter-verify-20261113.log` and `/tmp/stele-174-adapter-focused-20261113.log`.

## Updated authorization and validation (2026-11-18)

jensvs explicitly approved pushing/opening the adapter PR, then explicitly approved the five reviewed linkage evidence entries in this chat. This supersedes the earlier prohibition on recording those five approvals only. The pinned Stele CLI recorded all five with `--confirmed-in-chat --by jensvs`, preserving entry digests and the reviewed source revision. Proposal-stage verification now passes with 5/5 approvals and complete anchors. Core's two entries, releases, pin promotion, merges and unrelated approvals remain outside this authorization.

During the normal push attempt, all language tests, all 16 release tests (including byte-identical rebuilds), harness self-test and language conformance passed. The first push was stopped after a separate required plan check confirmed the five missing approvals; no remote branch or PR was created. After committing the authorized approvals, retry the normal push with its pre-push hook enabled. The earlier source commit and unrelated main-checkout changes remain intact.
