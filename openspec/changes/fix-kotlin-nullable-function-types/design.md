## Context

See proposal.md for motivation. The supplied request contains unsaved Kotlin content; its root points outside this repository and must be replaced with a temporary test root. No Coloc checkout is needed or permitted.

The grammar at pinned commit 1852ea17b7f60fb3f9d84e0b1555d56b46b39fb1 explicitly gives `_annotation_constructor_invocation` static precedence 1, always consuming `(` after an annotation name as arguments. Consequently `@Composable ()` consumes the function parameter list and the following arrow becomes unexpected. Parenthesized and nullable type productions already exist; the annotation ambiguity is the specific gap observed in the grammar.

## Goals / Non-Goals

**Goals:** Resolve annotation/function-parameter ambiguity compositionally, retain positions and syntax diagnostics, and ship the verified bundle in rc.4.

**Non-Goals:** Protocol changes, parsing Verification-IDs in the adapter, core changes, Kotlin compiler integration, or a dependency/lockfile update.

## Decisions

- Add a recorded grammar patch to allow ambiguity between an annotation argument list and a following function type, retaining alternatives until later tokens disambiguate. Validate the exact conflict and precedence changes against upstream grammar corpus and local regressions during implementation. Avoid text rewriting or ignoring syntax errors: both would obscure positions and malformed source.
- Retain annotation-argument preference through dynamic precedence so both parses survive until later tokens resolve them. The malformed return-type regressions also expose hidden missing identifier tokens: web-tree-sitter marks the empty visible leaf as erroneous without exposing the hidden child. Report these leaves as syntax errors while retaining the existing automatic-semicolon exception.
- Rebuild only through `pnpm --filter @stele/language-kotlin grammar`, retaining the existing upstream pin and object-literal patch, and record the resulting digest. Preserve grammar node shapes consumed by declaration analysis.
- Add a table of valid compositions and malformed counterparts as source strings in Kotlin tests; use in-process analysis to assert declarations and bindings. Add a sanitized repro case under `cases/kotlin`, outside scan roots, and prove it with the built adapter.
- Use the existing root-version release process from 6e0cb4b: prepare rc.4 through a PR, wait for CI, merge with the established recent merge method, then create the annotated tag and watch the release workflow. The user's explicit authorization covers this release despite the general maintainer-only tag rule. Never record Stele approvals without the separately required decision.

## Risks / Trade-offs

- [Grammar ambiguity changes unrelated annotation parsing] → Run upstream corpus plus annotation-argument, receiver, suspend and nested regressions, malformed cases, and full repository conformance.
- [Committed WASM provenance drifts] → Use the supported builder and digest test; retain patch provenance.
- [Valid parse changes declaration boundaries] → Assert enclosing declarations and comment bindings in analysis tests and conformance.

## Migration Plan

No consumer configuration migration. Verify locally, land the fix and release preparation, publish languages-v0.1.0-rc.4, and confirm all three archives and their checksum files on the release. If publication fails, fix within scope before retrying; do not move a published tag.

## Verification plan

Approved by jensvs at 12:32 Brussels on 2026-11-05 against review digest `sha256:6fb97e91a69ecdc3feb4a1bd415efd54eb0d179f63a8a2b1f95ffbfec840a278`; recorded through `stele approve --confirmed-in-chat --by jensvs`.

| Scenario | Level | Evidence ID | Advisory placement | Rationale |
|---|---|---|---|---|
| Parse function type compositions | unit | `scn.kotlinfunctiontypes.4f8bd345b7d9.unit` | languages/kotlin/tests/analyze.test.ts and grammar.test.ts | The real grammar and declaration analysis run in process; source-string matrices prove type composition, positions and bindings without an outside tool. |
| Analyze the nullable Compose callback repro | unit | `scn.kotlinfunctiontypes.8a2edbf511ab.unit` | languages/kotlin/tests/analyze.test.ts | In-process analysis of sanitized repro content proves the declaration and import response without reading the original project. |
| Analyze the nullable Compose callback repro | integration | `scn.kotlinfunctiontypes.8a2edbf511ab.integration` | languages/kotlin/tests/conformance.test.ts and cases/kotlin/nullable-function-types | The real pinned Stele conformance tool proves the bundled adapter with embedded WASM and deterministic protocol output; this catches packaging risks absent from in-process analysis. |
| Reject malformed function types | unit | `scn.kotlinfunctiontypes.dc437e75ccad.unit` | languages/kotlin/tests/analyze.test.ts | In-process multi-file analysis with malformed type strings proves syntax errors remain visible and valid files still succeed. |
