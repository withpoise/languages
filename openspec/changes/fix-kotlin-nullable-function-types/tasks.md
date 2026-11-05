## 1. Grammar and regressions

- [x] 1.1 Add a recorded grammar ambiguity patch and rebuild through the supported grammar command; verify upstream corpus and grammar digest checks pass.
- [x] 1.2 Add valid composition and malformed-type analysis regressions with evidence anchors; verify Kotlin tests cover declarations, bindings and per-file errors.
- [x] 1.3 Add a sanitized nullable Compose conformance case outside scan roots; verify the built adapter passes it through pinned Stele.

## 2. Verification and landing

- [ ] 2.1 Run full repository verification with the required Go toolchain, including all tests and conformance, and Stele validation for this change; verify every approved evidence entry passes.
- [ ] 2.2 Push the fix branch, open a PR, wait for green CI, and merge by the established method; verify the merge commit is on main.

## 3. Release

- [ ] 3.1 Prepare root version 0.1.0-rc.4 through the established release-preparation PR process; verify required checks pass before merging.
- [ ] 3.2 Create and push the annotated languages-v0.1.0-rc.4 tag under explicit authorization, watch the release workflow, and verify all three archives and checksum assets exist; report PR, merge SHA, tag, release URL and run ID.
