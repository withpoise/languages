## Why

Stele cannot read Swift, so a native macOS or iOS app cannot anchor its code or tests to a shared specification. jensvansteen/stele#68 and #5 ask for a SwiftSyntax-based adapter, distributed separately from core because core embeds only the adapters that need no toolchain to build. Protocol version 1 is frozen and two adapters already pass it, so a third can now be written against a stable contract.

## What Changes

- Add `languages/swift`, the `stele-swift` adapter: one Swift executable, `stele-language-swift`, built with SwiftPM on SwiftSyntax 603 and no other dependency. It answers protocol version 1 for `.swift` files, and this change states its Swift rules:
  - test files are those in a `Tests`, `…Tests`, or `…UITests` folder, or named `…Tests.swift`;
  - declarations are types, extensions, functions, initializers, and properties, members named after their type, and `exported` follows Swift's `public` and `open`;
  - tests are Swift Testing `@Test` functions and suites, and the `test…` methods of `XCTestCase` subclasses, with their title paths;
  - annotations come only from comments, never from string, raw-string, or regex literals;
  - imports resolve to target folders through the nearest `Package.swift` and the local packages it names.
- Write the Swift rules as conformance cases in `cases/swift/`, mirroring the six groups of core's canonical TypeScript and Go cases. List the adapter in `conformance/adapters.json` and pass every protocol case and every Swift case with the pinned Stele.
- Publish the adapter for `darwin-arm64` and `darwin-amd64` as a second asset of each release, `stele-language-swift-<version>.tgz`. Its manifest uses the same format as the main asset. `stele-languages-<version>.tgz`, the asset core pins and embeds, stays unchanged, so Swift support is opt-in through `languages` in a project's `stele.config.json`.
- Have this repository verify itself through the adapter: its own `stele.config.json` names the built executable, so the `@implements` anchors in the adapter's Swift sources are read by the adapter itself.
- Update the README table, the README's Releases section, and the AGENTS.md toolchain notes. In CI, build the Swift adapter before the pinned Stele checks the repository.

Not in this change: running Swift tests. Under AGENTS.md ("adapters report facts; core decides") and protocol version 1, which has no operation for running tests, `swift test --filter` and `xcodebuild test -only-testing:` runners belong to core's `stele test` (jensvansteen/stele#68). `design.md` describes what this adapter reports for those runners and what core still needs.

## Capabilities

### New Capabilities

- `swift-adapter`: How Swift code is understood, and how the adapter is distributed.

### Modified Capabilities

None. The new asset is stated in `swift-adapter`. See `design.md`, Decision 7, on the wording of `release-artifacts`, which is not yet archived.

## Impact

- New SwiftPM package in `languages/swift` (Swift 6, macOS 13 or later), which depends only on `swiftlang/swift-syntax`, pinned exactly to `603.0.2`. It sits beside a private workspace package `@stele/language-swift`, whose `package.json` runs `swift build`, `swift test`, and the Node tests, and it is added to `pnpm-workspace.yaml`.
- Building needs Swift 6.3 (Xcode 26) and, the first time, network access to fetch swift-syntax. Running the built adapter needs no toolchain.
- `release/build.ts`, `release/manifest.ts`, and `conformance/run.ts --asset` learn the second asset. `.github/workflows/release.yml` uploads it.
- `stele.config.json` gains `languages.stele-swift`. Every `stele` command in this repository then needs the built adapter, which `pnpm verify` builds before `stele check`.
- No change to core. Swift evidence for an app still needs core's Swift runners, Swift-aware discovery, and a rule for which Swift imports are external (`design.md`, "What core still needs").
