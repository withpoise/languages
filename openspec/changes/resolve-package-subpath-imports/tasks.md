## Implementation

- [x] Add adapter resolver and focused regression tests.
- [x] Add adapter-owned and core canonical TypeScript/JavaScript cases.
- [x] Add core embedded execution regressions and documentation.
- [x] Pass adapter typechecking, build, and all 23 TypeScript adapter tests (including conformance).
- [x] Pass the new embedded execution regressions with the final bundle in an isolated development build.
- [x] Demonstrate that the original resolver and released embedded adapter fail the positive regressions.
- [x] Pass documentation build, core lint/vet/typechecking, TypeScript coverage, and all 1,574 race-enabled core tests with 100% statement coverage.
- [ ] Pass full repository gates after the real adapter release/pin promotion and linkage approval.

## Maintainer integration

- [x] Review and approve the five adapter linkage entries (jensvs explicitly confirmed in chat on 2026-11-18; core approval remains separate).
- [ ] Release reviewed adapter through maintainer workflow.
- [ ] Promote core languages.pin.json from that real release and rerun all gates.
- [ ] Validate and archive coordinated changes after completion.

## Verification notes (2026-11-04)

The new adapter passed all 20 current-core plus adapter-owned conformance cases for TypeScript/JavaScript. The pinned Stele rc.14 also passed all 18 applicable canonical/adapter-owned cases. The core CLI suite passed 66 tests (2 release-only renderer checks skipped). Core `npm run verify` reached package proof and failed on the newly added imports cases because `languages.pin.json` still names the original released adapter. This is an expected release integration dependency, not a reason to regenerate the expected responses or skip the regressions.

The development embedded test used a temporary copy with the final adapter bundle and a temporary manifest digest; the committed release pin was restored and remains unchanged. No release identity or approval was fabricated. Both new proposal checks pass specification and anchor validation, with only the new evidence approvals outstanding. The adapter's original untracked AGENTS.md backup is unrelated and was left untouched.

Final review also verified core's canonical plus recorded cases against the final bundle: 37/37 passed, with no recorded expectations regenerated. Final isolated embedded regressions passed for both bundler and native aliases and for unmapped widening. Two final-source TypeScript/Go release builds were byte-identical.

Core `verify:self` completed with 549/551 passing: package installation is blocked by the old adapter pin, and a release-only renderer test was skipped. The change-specific core check passes strict specification/anchor validation and the unmapped regression, while the scoped regression fails under the old pin and the two new evidence entries remain unapproved. Core's full all-active-changes gate is deferred until pin promotion and approval.

Adapter workspace typechecking, Go, Swift, harness and TypeScript tests passed. The broad `pnpm verify` run's main-asset reproducibility comparison spanned an in-progress source edit; the same final-source comparison was rerun successfully without the unchanged Swift build. Its other 12 release tests, including Swift reproducibility and unpacked-asset conformance, passed. Harness self-test and all language conformance passed afterwards. The subsequent all-changes traceability gate was stopped when it began repeating unchanged Swift release builds; the new change's proposal check is clean except for its five missing maintainer approvals. Adapter specs retain format v1 for the pinned rc.14 verifier.

## 2026-11-13 branch preparation

Moved only this fix from the old main checkout into `worktrees/stele-languages-subpath-imports-174`, based on fetched `origin/main` (`100b70b`). Main's unrelated AGENTS.md, README.md and backup modifications were preserved byte-for-byte. Installs, workspace typechecks, Go/harness/Kotlin tests and all 23 TypeScript tests passed. Full verification was stopped during Swift/release builds after the parallel core hook reported host ENOSPC. Focused TypeScript typechecking/tests passed again after recovery. Full host verification and the five new maintainer evidence approvals remain pending; no approval was recorded. See HOST-VALIDATION.md for exact commands and logs.

## 2026-11-18 approval and push preparation

jensvs approved push/PR creation and then explicitly confirmed the five adapter evidence approvals in chat. The pinned Stele CLI recorded only those five entries with agent-confirmed provenance, and proposal verification passes 5/5. All language tests, 16 release tests, harness self-test and language conformance passed in the normal push hook; the full final hook will be rerun after this metadata commit. Core is still paused pending a real adapter release and pin promotion. No merge, release or core approval has been performed.
