## 1. Package and protocol

- [ ] 1.1 Create `languages/swift`: a SwiftPM package (tools 6.0, macOS 13) with swift-syntax pinned to `603.0.2` and a committed `Package.resolved`, plus the workspace package `@stele/language-swift`, whose build, test, and typecheck scripts use the `dist/build` scratch path. Add it to `pnpm-workspace.yaml`. Verify: `pnpm --filter @stele/language-swift build` writes `dist/stele-language-swift`, and `git status` shows no `.build` folder.
- [ ] 1.2 Write the strict JSON reader and the protocol-order writer without Foundation, and answer `describe`, refusals, and file ordering. Verify: Swift unit tests for the reader and writer pass, and the protocol tests in `tests/protocol.test.ts` pass.
- [ ] 1.3 Configure `stele.config.json` `languages.stele-swift` to use the built executable, and add the build step to the CI `self-verify` job. Verify: `pnpm stele verify --stage proposal --change swift-adapter` reads the Swift sources and reports their anchors.

## 2. Analysis

- [ ] 2.1 Classify roles, parse with SwiftParser, and report `syntax` and `unreadable` file errors and `content` overlays. Verify: the role, overlay, and syntax-error tests in `tests/analyze.test.ts` pass.
- [ ] 2.2 Report declarations: kinds, member names, extensions, overloads, `#if` branches, start lines from attributes, and effective access. Verify: the declaration tests in `tests/analyze.test.ts` and the access-level unit tests pass.
- [ ] 2.3 Report Swift Testing and XCTest suites and tests with their title paths, including extensions and same-file subclasses. Verify: the test-inventory tests in `tests/analyze.test.ts` pass.
- [ ] 2.4 Collect comments from trivia, find annotations, and bind them by the protocol's rule with UTF-8 byte columns and CRLF lines. Verify: the annotation tests in `tests/analyze.test.ts` pass.
- [ ] 2.5 Report imports and resolve them through the nearest `Package.swift` and its local packages, reporting the manifests read as inputs. Verify: `tests/dependencies.test.ts` passes over temporary projects.

## 3. Conformance

- [ ] 3.1 Add `cases/swift/{annotations,declarations,dependencies,errors,overlay,tests}` in core's case format, using only invented example code, and list the adapter in `conformance/adapters.json`. Verify: `pnpm conformance` passes every protocol and Swift case, and `tests/conformance.test.ts` passes.

## 4. Release

- [ ] 4.1 Build `stele-language-swift-<version>.tgz` for `darwin-arm64` and `darwin-amd64` with its manifest, SwiftSyntax's license, and `.sha256`, leaving the main asset unchanged, and let `conformance/run.ts` take several `--asset`s. Verify: `release/tests/build.test.ts` builds twice with identical bytes and proves both assets.
- [ ] 4.2 Upload both assets and checksums in `.github/workflows/release.yml` after conformance over both. Verify: `release/tests/workflow.test.ts` passes, and `actionlint` reports nothing.

## 5. Documentation and traceability

- [ ] 5.1 Update the README (adapter table, Releases section, and how a project configures `stele-swift`) and the AGENTS.md toolchain notes, including the rule that Swift fixture code never goes below `languages/` as a `.swift` file. Verify: the documentation build or link check used for the README passes, if any, and `pnpm verify` passes.
- [ ] 5.2 Anchor every requirement with `@implements` in the Swift sources and every planned evidence entry with `@verifies` in the Node tests. Verify: `pnpm stele check --change swift-adapter` reports every entry linked and passing, and `pnpm verify` passes.
