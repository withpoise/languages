## Why

The rc.3 Kotlin adapter rejects valid nullable annotated callbacks with `unexpected "->"`. The supplied Coloc PR #286 repro prevents analysis of Compose component signatures accepted by Kotlin.

## What Changes

- Correct the pinned grammar's handling of parenthesized, nullable, annotated function types, including suspend, receiver, nested and default-value forms.
- Add parser regressions and a sanitized analysis/conformance case derived from the supplied repro.
- Verify the full repository and prepare version 0.1.0-rc.4, then land and publish through the existing CI and release workflow under the user's release authorization.

## Capabilities

### New Capabilities

- `kotlin-function-types`: Accept valid Kotlin function-type compositions while retaining syntax-error reporting for malformed source.

### Modified Capabilities

None. The existing Kotlin adapter specification is an in-flight change, not an archived main specification; this focused delta complements it.

## Impact

Kotlin grammar patch/provenance/WASM, parser and analysis tests, cases outside scan roots, and root release version. No protocol, core sources, dependencies, or lockfile changes.
