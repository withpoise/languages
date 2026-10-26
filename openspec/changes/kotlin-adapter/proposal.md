## Why

Stele cannot read Kotlin, so an Android app cannot anchor its code or tests to a shared specification. A project's `android` target fails with `LINK_TARGET_IMPLEMENTATION_MISSING`, because no `@implements` anchor in a `.kt` file is ever seen, and no `@verifies` anchor in a JUnit test can become evidence. #13 asks for a Kotlin adapter of protocol version 1, next to TypeScript, Go, and Swift. The protocol is frozen and three adapters pass it, so a fourth can be written against a stable contract. Core is adding a `gradle` test runner at the same time; together they let Android tests count as evidence.

## What Changes

- Add `languages/kotlin`, the `stele-kotlin` adapter: a TypeScript program that reads Kotlin with the tree-sitter Kotlin grammar compiled to WebAssembly. It builds into one self-contained file, `stele-language-kotlin.cjs`, which runs wherever Node 24 runs, on macOS and Linux alike. It answers protocol version 1 for `.kt` and `.kts` files, and this change states its Kotlin rules:
  - test files are those below a Gradle test source set, such as `src/test/` or `src/androidTest/`;
  - declarations are classes, interfaces, objects, companion objects, functions, properties, constructor properties, and type aliases. Members are named after their container, and `exported` follows Kotlin's `public` and `protected`;
  - tests are the `@Test` methods of test classes, each with the title path `[<fully qualified class>, <method>]`, the shape a `gradle --tests` filter selects by;
  - annotations come only from comments, never from string literals or templates;
  - imports, and the package a test shares with its code, resolve to package folders in the Gradle source roots of the build's modules. Anything else, such as the Kotlin standard library, AndroidX, JUnit, or a Gradle-declared library, resolves to nothing.
- Pin the grammar to a reviewed commit of `fwcd/tree-sitter-kotlin`, and commit its WebAssembly build, with a script that rebuilds it and a record of where it came from.
- Write the Kotlin rules as conformance cases in `cases/kotlin/`, mirroring core's six case groups. List the adapter in `conformance/adapters.json`, and pass every protocol case and every Kotlin case with the pinned Stele.
- Publish the adapter as a third asset of each release, `stele-language-kotlin-<version>.tgz`, built on any host. The main asset, which core pins and embeds, stays unchanged, so Kotlin support is opt-in through `languages` in a project's `stele.config.json`.
- Update the README (adapter table, Releases, configuration) and the AGENTS.md toolchain notes.

Not in this change: running Kotlin tests, Gradle-aware discovery, and the rule for which unresolved Kotlin imports are external. Under AGENTS.md ("adapters report facts; core decides"), these belong to core's `gradle` runner work. `design.md` states what this adapter reports for that runner and what core still needs.

## Capabilities

### New Capabilities

- `kotlin-adapter`: How Kotlin code is understood, and how the adapter is distributed.

### Modified Capabilities

None. The new asset is stated in `kotlin-adapter`, as the Swift asset is stated in `swift-adapter`.

## Impact

- New workspace package `@stele/language-kotlin` in `languages/kotlin`, added to `pnpm-workspace.yaml`. It depends on `web-tree-sitter` `0.27.0`, pinned exactly, and on a committed `tree-sitter-kotlin.wasm` (about 5.8 MB) built from a pinned grammar commit. Building and testing need only Node 24 and pnpm. Rebuilding the grammar needs network access and the tree-sitter CLI, and is a deliberate pin change.
- `release/build.ts`, `release/manifest.ts`, `.github/workflows/release.yml`, and the release tests learn the third asset. `conformance/run.ts --asset` already accepts several assets.
- This repository's `stele.config.json` is unchanged: the adapter is written in TypeScript, so the built-in TypeScript adapter reads its anchors, and no `.kt` file lies in a scan root.
- No change to core. Kotlin evidence for an app still needs core's `gradle` runner, and a rule for which Kotlin imports are external (`design.md`, "What core still needs").
