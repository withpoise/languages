## Decisions

Preserve existing tsconfig paths and baseUrl resolution, then resolve # imports before workspace lookup. Use the nearest package.json bounded by the analysis root; a nearer empty or malformed manifest stops inheritance. Report manifests read.

Exact keys precede one-star patterns ranked by prefix and suffix length. Captures are nonempty. Substitute all target stars. Separate target selection from filesystem lookup: import/node/default conditions use manifest order; arrays skip invalid/null/unmatched entries; missing selected files never choose another target. Direct null blocks. Strict JSON package parsing prevents partial malformed maps. Local ./ targets use existing source lookup. Reject traversal, encoded names, backslashes, queries/fragments and node_modules segments before normalization. External targets and alias chains stay unresolved.

#/ is required by the issue as a bundler compatibility extension. A synchronous Node fixture hook executes it in integration tests while the real embedded adapter analyzes it. Standard # aliases are tested with native Node lookup too. Core closure and widening ownership remain unchanged.

## Rollout and verification

Adapter-owned cases allow development against the existing protocol without a release cycle. Release the reviewed adapter through the maintainer workflow, then promote the complete release pin in core together with canonical cases. Never manufacture a release pin from uncommitted source. Local bundle validation may temporarily stage a development manifest, restoring the committed pin afterwards. Existing evidence becomes stale when adapter identity changes.

Run targeted adapter tests/typecheck/build and TypeScript plus JavaScript conformance, then pnpm verify. Run core integration regressions, npm run verify, docs:build, verify:self, check:changes and the change-specific check. Linkage approvals and release publication require the maintainer. Do not archive until all release and verification tasks are complete.
