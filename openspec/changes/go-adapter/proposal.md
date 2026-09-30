## Why

Stele core understands Go with a built-in scanner (`internal/stele/goanchors.go`) that binds anchors only to functions, methods, and single type declarations, counts comment lines against the six-line window, and reports no dependencies. The decision on jensvansteen/stele#64 moves Go support out of core into this repository as the reference implementation of the language-adapter protocol, which core will later embed into its releases before it deletes the built-in scanner (#3). Protocol version 1 and its canonical Go cases now ship in the pinned Stele, so the adapter can be proven against them before core switches over.

## What Changes

- Add `languages/go`, the `stele-go` adapter: a Go module with no dependencies outside the standard library that builds one executable, `stele-language-go`, answering protocol version 1 as the Go notes of the protocol reference define it: `.go` files, `_test.go` files as test files, every top-level declaration, the test functions `go test` runs, annotations read only from comments, and imports resolved through the module path of the root `go.mod`, with content overlays and per-file errors.
- Expose the protocol exchange (request bytes in, response bytes and exit code out) as the module's one public package, so a later core change can compile the adapter in or run the built executable, and the JSON contract stays the only interface either way.
- Add a `package.json` so the workspace's `pnpm test` and `pnpm typecheck` run `go test ./...` and `go vet ./...`, list the adapter in `conformance/adapters.json` with its build command, add its own cases in `cases/go/`, and pass every protocol and Go case of the pinned Stele.
- Install Go 1.24 in the CI packages job, which now runs the Go tests; update the README table and the AGENTS.md toolchain notes.

## Capabilities

### New Capabilities

- `go-adapter`: How Go code is understood.

### Modified Capabilities

None.

## Impact

- New Go module `github.com/jensvansteen/stele-languages/languages/go` (Go 1.24, no requirements) and private package `@stele/language-go`, added to `pnpm-workspace.yaml`.
- `.github/workflows/ci.yml`: `actions/setup-go` in the packages job, with the Actions cache only on GitHub's Linux runner.
- No change to core: Stele keeps its built-in Go scanner and runs Go tests itself until a core change embeds this adapter.
