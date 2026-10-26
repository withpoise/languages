## 1. Package, grammar, and protocol

- [x] 1.1 Create `languages/kotlin`, the workspace package `@stele/language-kotlin` (Node 24, `web-tree-sitter` `0.27.0` pinned exactly, esbuild), with build, test, and typecheck scripts like `languages/typescript`, and add it to `pnpm-workspace.yaml`. Verify: `pnpm --filter @stele/language-kotlin build` writes `dist/stele-language-kotlin.cjs`, which answers describe when run with `node` from another folder.
- [x] 1.2 Commit the grammar: build `fwcd/tree-sitter-kotlin` at `1852ea17b7f60fb3f9d84e0b1555d56b46b39fb1` with tree-sitter CLI `0.27.0` into `grammar/tree-sitter-kotlin.wasm`, with `grammar/grammar.json` (repository, commit, patches, CLI, SHA-256), the object-literal patch, the grammar's `LICENSE`, and `scripts/grammar.mts` to rebuild it. Mark `*.wasm` binary in `.gitattributes`. Verify: the grammar test checks the committed file's SHA-256 against the record and loads it with the pinned `web-tree-sitter`.
- [x] 1.3 Read requests strictly, answer `describe` and refusals, and sort files by path. Verify: the protocol tests in `tests/protocol.test.ts` pass.

## 2. Analysis

- [x] 2.1 Classify roles by source set, parse with the grammar, and report `syntax` (ignoring the automatic semicolon), `unreadable`, and `unsupported` file errors and `content` overlays. Verify: the role, overlay, and error tests in `tests/analyze.test.ts` pass.
- [x] 2.2 Report declarations: kinds, container names, companions, constructor properties, overloads, start lines from annotations, script top levels, and exported visibility. Verify: the declaration tests in `tests/declarations.test.ts` pass.
- [x] 2.3 Report JUnit suites and tests with binary-name title paths. Verify: the test-inventory tests in `tests/tests.test.ts` pass.
- [x] 2.4 Collect comments from the tree, find annotations, and bind them by the protocol's rule with UTF-8 byte columns and CRLF lines. Verify: the annotation tests in `tests/analyze.test.ts` pass.
- [x] 2.5 Read `include` literals from the nearest settings file, list source roots, and resolve imports and test package headers to package folders, reporting the settings files read as inputs. Verify: `tests/dependencies.test.ts` passes over temporary projects.

## 3. Conformance

- [x] 3.1 Add `cases/kotlin/{annotations,declarations,dependencies,errors,overlay,tests}` in core's case format, using only invented example code, and list the adapter in `conformance/adapters.json`. Verify: `pnpm conformance` passes every protocol and Kotlin case, and `tests/conformance.test.ts` passes.

## 4. Release

- [x] 4.1 Build `stele-language-kotlin-<version>.tgz` on every host, with its manifest (`@stele/language-kotlin`, runtime `node`), the bundle, its legal notices, and the two licenses, leaving the main asset unchanged. Verify: `release/tests/build.test.ts` builds twice with identical bytes and proves every asset with `conformance/run.ts --asset`.
- [x] 4.2 Upload the Kotlin asset and its checksum in `.github/workflows/release.yml` after conformance over every asset. Verify: `release/tests/workflow.test.ts` passes, and `actionlint` reports nothing.

## 5. Documentation and traceability

- [x] 5.1 Update the README (adapter table, Releases, and how a project configures `stele-kotlin`, including target paths and `extensions`) and the AGENTS.md notes, including the rule that Kotlin fixture code never goes below `languages/` as a `.kt` or `.kts` file. Verify: `pnpm verify` passes.
- [x] 5.2 Anchor every requirement with `@implements` in the TypeScript sources and every planned evidence entry with `@verifies` in the tests. Verify: `pnpm stele check --change kotlin-adapter` reports every entry linked and passing, and `pnpm verify` passes.
