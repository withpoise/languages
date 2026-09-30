## 1. Module and protocol

- [x] 1.1 Create the module `languages/go` (`go 1.24`, no requirements), `package.json` (`@stele/language-go` with `build`, `test`, `typecheck`), and the `pnpm-workspace.yaml` entry; verify `pnpm -r test` and `pnpm -r typecheck` run `go test ./...` and `go vet ./...`.
- [x] 1.2 Read requests strictly and answer describe, analyze, and refusals through `adapter.Answer`, with the executable in `cmd/stele-language-go`; verify with the protocol unit tests and the adapter version test against `package.json`.

## 2. Analysis

- [x] 2.1 Classify files, read content or disk, and report `unsupported`, `unreadable`, and `syntax` errors; verify with the classification, overlay, and error unit tests.
- [x] 2.2 Report declarations: functions, methods by receiver base type, types and interfaces, variables and constants per name, group start lines, no `_`; verify with the declaration unit tests.
- [x] 2.3 Report the tests `go test` runs, with the file's name for `testing`; verify with the test-function unit tests.
- [x] 2.4 Find annotations in comment extents read from the bytes, build the line table, and bind; verify with the annotation unit tests, including CRLF and comment-only lines.
- [x] 2.5 Report imports and resolve them through the root `go.mod`, listing it as an input; verify with the dependency unit tests.

## 3. Conformance and CI

- [x] 3.1 List the adapter in `conformance/adapters.json` with its build and command, add `cases/go/` (aliased and dot-imported `testing`, comment lines beyond six, quoted module path), and verify `pnpm conformance` passes every protocol, Go, and local case.
- [x] 3.2 Add the conformance integration test that builds the executable and runs the pinned Stele with `--cases cases/go`; verify it passes under `go test ./...`.
- [ ] 3.3 Install Go 1.24 in the CI packages job, with the cache only on Linux and keyed on `languages/go/go.mod` in both Go jobs; verify the workflow with `pnpm verify` locally and the pull request's checks.
- [ ] 3.4 Update the README table and the AGENTS.md toolchain notes.

## 4. Traceability

- [ ] 4.1 Anchor every requirement with `@implements` and every planned evidence entry with `@verifies`; check with `pnpm stele verify --stage proposal --change go-adapter` and `pnpm stele check --change go-adapter`, which report the unapproved plan until the maintainer approves it.
