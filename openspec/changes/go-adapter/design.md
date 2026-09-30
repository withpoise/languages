## Context

The protocol reference (`docs/reference/language-adapters.md` in the pinned `stele-spec`, Go notes) states every rule this adapter implements, and the canonical cases in `fixtures/language-adapter/v1/cases/protocol` and `cases/go` prove them. Core's built-in scanner (`internal/stele/goanchors.go`) is the behavior this adapter replaces; it is read as a reference, never copied (AGENTS.md: contracts, not code, cross the boundary). It differs from protocol version 1 where the canonical cases already expect otherwise:

- It counts every line after an annotation, comment lines included, against a six-line window; the protocol skips comment-only lines without limit and counts only blank lines.
- It recognizes comment-only lines by their text (`//`, `/*`, `*` prefixes), so a raw-string line starting with `*` is skipped and `/* c */ func F()` is not a binding line; the protocol uses real comments.
- It binds only to functions, methods, and single-specification type declarations; the protocol reports variables, constants, interfaces, and every specification of a group (the canonical `declarations` case binds an annotation inside a `type (…)` group).
- It accepts a test only with the literal parameter type `*testing.T` and ignores results.
- It reports no dependencies, and reads positions from comment text from which the Go scanner strips `\r`.

Running tests (`go test -json` batching, build tags) stays in core: protocol version 1 has no run operation, and an adapter never builds runner selectors.

## Goals / Non-Goals

**Goals:** pass every protocol and Go case byte-deterministically; a module without dependencies that core can build or compile in at a pinned commit; the test rule of `go test` rather than of core's scanner; unit tests that pin each difference from core listed above.

**Non-Goals:** subtests (`t.Run`), examples, benchmarks, and fuzz targets (not in protocol version 1); build constraints (a test in a `//go:build integration` file is reported; core's runner derives the tags); `go.work`, nested modules, and `replace` directives (the protocol resolves through the root `go.mod` only); type checking or loading packages; switching core over or embedding the adapter into core releases.

## Decisions

### 1. `go/parser` per file, no package loading

Each file is parsed on its own with `go/parser` (`ParseComments | SkipObjectResolution`). Nothing is type-checked and no `go` command runs at analysis time, so analysis needs no toolchain, no module download, and no build configuration, and a file's result depends only on its content (plus `go.mod` for resolution). The first error of `parser.ParseFile` makes the file a `syntax` error with that error's message and line. `go/types` or `golang.org/x/tools/go/packages` would add toolchain and network dependence for nothing the protocol asks.

The syntax accepted is that of the Go release that builds the adapter; `go.mod` says `go 1.24`, matching core and CI.

### 2. Comments from the parse tree, extents from the bytes

The parser's comment list decides where comments are, so text inside interpreted and raw strings can never open one. The Go scanner strips `\r` from a comment's `Text`, which makes `Comment.End()` and every offset inside a block comment wrong in a CRLF file, so each comment's extent is re-read from the raw bytes from its start offset: to the end of the line for `//`, to the first `*/` for `/*`. Annotations are found in those bytes: `@`, a requested tag, one or more spaces or tabs, and a character that is not whitespace; the text runs to the earliest of the end of the line, the next annotation on the line, and `*/`, without trailing whitespace (`\r` included). Lines are split on `\n` and columns are byte offsets, which is what `go/token` reports.

### 3. Binding from a line table

A table marks each line blank (only whitespace), comment-only (every other byte inside a comment extent), or code. The binding walks the lines after the annotation's line, skips comment-only lines, counts blank ones, gives up after the sixth blank line or at the end of the file, and takes the first entry of the inventory (declarations in a code file, tests in a test file) whose `line` is the binding line.

### 4. The test rule of `go test`, with the file's name for `testing`

`cmd/go` runs `TestXxx` when it has no receiver, no type parameters, no results, exactly one parameter of type `*T` or `*pkg.T`, and a name that is `Test` or continues with a rune that is not lowercase; any other signature fails the package's build. The adapter applies that rule and makes `pkg` exact: the name under which the file imports `testing` (`testing`, an alias, or `.` for `*T`). So `func TestX(t *tst.T)` after `import tst "testing"` is a test, which core's scanner misses, and `func TestX(t *other.T)` is not, which `cmd/go` would only find out when compiling. `TestMain(m *testing.M)` is not a test; `TestMain(t *testing.T)` is.

### 5. Declarations

- Functions start at `func`, never at their doc comment. A method's name is its receiver's base type after removing `*`, parentheses, and type-parameter lists (`IndexExpr`, `IndexListExpr`), joined with `.` to the method's name; a receiver that names no identifier, which only invalid Go has, is not reported.
- A single specification starts at its `var`, `const`, or `type` keyword and ends where the declaration ends. In a group, each name starts at its own identifier and ends where its specification ends, so each name is "the first token that belongs to it alone".
- `_` is never reported, as a function, method, type, variable, or constant. `exported` is `token.IsExported` of the declaration's own name, so `suite.TestMethod` is exported.
- Sorting is the protocol's: `line`, `endLine` descending, `name`, `kind`.

### 6. Resolution through a minimal `go.mod` reader

`golang.org/x/mod/modfile` would be the module's only dependency, so the adapter reads the `module` directive itself: the first `module` line outside comments, its path bare, double-quoted, or back-quoted, with a trailing `//` comment. The root `go.mod` is read at most once per request, and only when an analyzed file has an import; it is then an input if it exists. An import resolves to `.` when it equals the module path, and below it, at a `/` boundary, to the directory when `os.Stat` finds a directory on disk; the probe is not an input. Directories that only overlay files would create do not exist.

### 7. Strict requests, deterministic responses

The request is decoded into generic JSON values with `UseNumber`, and trailing content refuses it. `protocolVersion` is checked first, then `operation`, then every other field, as the protocol orders them, all before any file is read. Paths must satisfy `path.Clean(p) == p`, be relative, and not start with `..`. Responses are Go structs in the protocol's field order, lists always present, encoded with `SetEscapeHTML(false)` and one trailing newline. Files are sorted by path, and every list by the protocol's order, so the request's order never shows.

### 8. One public package, one executable

The module is `github.com/jensvansteen/stele-languages/languages/go`, `go 1.24`, with no `require`. Its one public package, `adapter`, exports `Answer(input []byte) (output []byte, exitCode int)` and the adapter's name and version; the executable `cmd/stele-language-go` reads standard input, calls it, and writes the output. Core can therefore either run the built executable or compile the module in at a pinned commit and pass it the same bytes; either way the protocol's JSON is the only interface. The adapter is `stele-go` version `0.1.0`, the version also recorded in `package.json`, which a unit test keeps equal.

`languages/go/package.json` (`@stele/language-go`, private) makes the Go module a workspace package: `build` runs `go build -trimpath -o dist/stele-language-go ./cmd/stele-language-go`, `test` runs `go test ./...`, and `typecheck` runs `go vet ./...`. `conformance/adapters.json` lists `go` with the build `pnpm --filter @stele/language-go build` and the command `languages/go/dist/stele-language-go`; `dist/` is already ignored.

### 9. Fixtures stay out of scan roots

The node runner's glob `languages/**/*.test.ts` makes `languages/` a scan root of the pinned Stele, and core scans `.go` files there, so no `.go` fixture file may live under `languages/go` (`testdata/` included): its annotations would become dangling anchors, and one that does not parse would fail core's scan. Unit tests write their Go sources from string literals into temporary roots or pass them as content; core's Go scanner reads only comments, so the annotations inside those literals are never anchors. The adapter's own cases live in `cases/go/`, each project with its own `go.mod`: the aliased and dot-imported `testing` package, binding across more than six comment lines, and a quoted module path.

### 10. CI

The packages job runs `pnpm typecheck` and `pnpm test`, which now run `go vet` and `go test`, so it gets `actions/setup-go@v6` with `go-version: "1.24"`, like the conformance job. The Actions cache stays off on the Mac: `cache: ${{ matrix.runner == 'linux' }}`, with `cache-dependency-path: languages/go/go.mod` in both jobs, since a module without requirements has no `go.sum` for setup-go to key on. The conformance and self-verify jobs already install Go 1.24.

## Risks / Trade-offs

- [The parser learns syntax only with a new Go release] → `go.mod` pins the language version with core's; a syntax error is a file error, never a silent miss.
- [Only the root `go.mod` resolves imports, so a repository with nested modules, such as this one, gets no dependencies for them] → The protocol's Go notes define it so; nearest-module resolution is a protocol change to propose in core.
- [Build constraints are ignored, so a test that `go test` skips without tags is still reported] → Core selects and runs tests with the tags it derives; reporting the test is what lets an anchor bind to it.
- [The public `Answer` function is an API core may compile against] → It carries only protocol bytes, so its signature never needs to change with the protocol.

## Verification plan

Approved by jensvansteen on 2026-09-30, confirmed in chat.

| Scenario | Level | Evidence ID | Placement | Rationale |
|---|---|---|---|---|
| Describe the Go language | unit | `scn.goadapter.4dc634708a47.unit` | `languages/go/adapter/protocol_test.go` | `Answer` is pure over the request bytes; the conformance run covers the executable. |
| Classify test files by their name | unit | `scn.goadapter.ea8e60213013.unit` | `languages/go/adapter/analyze_test.go` | Pure over file names and contents given in the request. |
| Report another language's file as unsupported | unit | `scn.goadapter.466934497f1f.unit` | `languages/go/adapter/analyze_test.go` | Pure over the request. |
| Refuse another protocol version before its fields | unit | `scn.goadapter.4fad5ab84840.unit` | `languages/go/adapter/protocol_test.go` | Request reading is pure; the risk is the order of checks, which a direct call shows. |
| Refuse a path that escapes the root | unit | `scn.goadapter.a742b5785afb.unit` | `languages/go/adapter/protocol_test.go` | A temporary root with a file beside it proves nothing outside is read. |
| Answer the same bytes whatever the order of the files | unit | `scn.goadapter.e1dcd2a10330.unit` | `languages/go/adapter/protocol_test.go` | Byte comparison of two in-process answers; the conformance run repeats it on the executable. |
| Name methods after their receiver's base type | unit | `scn.goadapter.06166cc5d4bc.unit` | `languages/go/adapter/analyze_test.go` | Parser logic in process. |
| Report each name of a group as its own declaration | unit | `scn.goadapter.ab40ffc69252.unit` | `languages/go/adapter/analyze_test.go` | Parser logic in process; pins the start lines core's scanner never reported. |
| Report only the functions go test runs | unit | `scn.goadapter.7a2bb6d9666a.unit` | `languages/go/adapter/analyze_test.go` | The rule is pure over the parse tree; no `go test` run is needed to read a test file. |
| Recognize the testing package under another name | unit | `scn.goadapter.13f8f7484b85.unit` | `languages/go/adapter/analyze_test.go` | Pure over the file's imports; pins where the adapter departs from core's scanner. |
| Ignore annotations in string literals | unit | `scn.goadapter.c91ebd3f97d4.unit` | `languages/go/adapter/analyze_test.go` | The parser decides in process what is a comment. |
| Bind across comment lines but not across seven blank lines | unit | `scn.goadapter.bcf23f3ece9e.unit` | `languages/go/adapter/analyze_test.go` | The binding rule is pure over lines and comments; pins the window core's scanner counts differently. |
| Keep byte columns in block comments and CRLF files | unit | `scn.goadapter.c052403411bc.unit` | `languages/go/adapter/analyze_test.go` | Pure over the bytes given as content; a CRLF fixture file could be normalized by Git, a string cannot. |
| Resolve module-path imports to directories inside the root | unit | `scn.goadapter.08648fbadd04.unit` | `languages/go/adapter/dependencies_test.go` | Resolution and inputs over a temporary project on disk. |
| Resolve nothing and read nothing without a go.mod or an import | unit | `scn.goadapter.e5c32d0fc039.unit` | `languages/go/adapter/dependencies_test.go` | Resolution and inputs over temporary projects on disk. |
| Analyze unsaved content instead of the file on disk | unit | `scn.goadapter.2077fd6dcb9b.unit` | `languages/go/adapter/analyze_test.go` | A temporary root with one file on disk and content in the request. |
| Report a syntax error and analyze the other files | unit | `scn.goadapter.ca3b8b88d3ac.unit` | `languages/go/adapter/analyze_test.go` | Parser errors and file reads in process over a temporary root. |
| Pass the canonical and the adapter's own cases | integration | `scn.goadapter.069fcd030485.integration` | `languages/go/cmd/stele-language-go/conformance_test.go` | The risk is the contract with the real pinned Stele: its cases, its strict validation, and its determinism run over the executable `go build` produces. |
