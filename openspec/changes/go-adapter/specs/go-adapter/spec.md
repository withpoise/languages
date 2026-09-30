<!-- stele: spec v1 -->
## Purpose

How Go code is understood: the `stele-go` language adapter reports the declarations, tests, annotations, and dependencies of Go files through protocol version 1 of the language-adapter protocol.

## ADDED Requirements

### Requirement: Describe Go and classify its files
Verification-ID: req.goadapter.99add4d768ae

The adapter SHALL describe itself as `stele-go`, supporting protocol version `1`, with the one language `go` and the extension `.go`. A file whose name ends in `_test.go` SHALL have the role `test`, and any other `.go` file the role `code`; tests SHALL be reported only in test files. A file with another extension SHALL be an `unsupported` file error that names the extension.

#### Scenario: Describe the Go language
Verification-ID: scn.goadapter.4dc634708a47

- **WHEN** the adapter answers a describe request
- **THEN** it exits with code `0` and reports the adapter `stele-go`, the protocol versions `[1]`, and the language `go` with the extensions `[".go"]`

#### Scenario: Classify test files by their name
Verification-ID: scn.goadapter.ea8e60213013

- **WHEN** the adapter analyzes `cart/cart.go`, `cart/cart_test.go`, and `cart/testing.go`, each declaring `func TestAdd(t *testing.T)`
- **THEN** only `cart/cart_test.go` is a test file with the test `TestAdd`, and `cart/testing.go` reports `TestAdd` as a declaration and no tests

#### Scenario: Report another language's file as unsupported
Verification-ID: scn.goadapter.466934497f1f

- **WHEN** the adapter is asked to analyze `cart/cart.py`
- **THEN** the file is an `unsupported` file error that names the extension `.py`, and the response still exits with code `0`

### Requirement: Read requests strictly and answer deterministically
Verification-ID: req.goadapter.325de136f239

The adapter SHALL refuse with exit code `2` and an error response a request that is not one JSON object, has an unknown or missing field, names another protocol version or operation, or has a root that is not absolute or a path that is not clean and relative, before it reads any file; another protocol version SHALL be refused before any other field is read. The same request SHALL produce byte-identical output whatever the order of its files, with the files sorted by path.

#### Scenario: Refuse another protocol version before its fields
Verification-ID: scn.goadapter.4fad5ab84840

- **WHEN** the request is `{"protocolVersion": 2, "operation": "analyze", "fieldOfAFutureVersion": true}`
- **THEN** the adapter exits with code `2` and the error code `unsupported-version`, and lists the protocol versions `[1]`

#### Scenario: Refuse a path that escapes the root
Verification-ID: scn.goadapter.a742b5785afb

- **WHEN** an analyze request names the file `cart/../../outside.go`, which exists outside the root
- **THEN** the adapter exits with code `2` and the error code `invalid-request`, and reads no file

#### Scenario: Answer the same bytes whatever the order of the files
Verification-ID: scn.goadapter.e1dcd2a10330

- **WHEN** the same analyze request for `b.go`, `a_test.go`, and `a.go` is answered once in that order and once reversed
- **THEN** both outputs are byte-identical and list `a.go`, `a_test.go`, and `b.go` in that order

### Requirement: Report declarations as the protocol's Go notes define them
Verification-ID: req.goadapter.dc63a8adfea6

The adapter SHALL report every top-level function as `function`, every method as `method` named `Receiver.Method` after its receiver's base type without pointer, parentheses, or type parameters, every type as `interface` for an interface type and `type` otherwise, every variable as `variable`, and every constant as `constant`. Each name of a multi-name specification SHALL be its own declaration, and `_` SHALL never be reported. A specification inside a parenthesized group SHALL start at its name, and a single specification at its `var`, `const`, or `type` keyword. `exported` SHALL follow Go's rule for the declaration's own name.

#### Scenario: Name methods after their receiver's base type
Verification-ID: scn.goadapter.06166cc5d4bc

- **WHEN** a file declares `func (cart *Cart) Add()`, `func (Cart) size()`, `func (box *Box[K, V]) Get()`, and `func (list (*List)) Len()`
- **THEN** the declarations are the exported methods `Cart.Add`, `Box.Get`, and `List.Len`, and the unexported method `Cart.size`

#### Scenario: Report each name of a group as its own declaration
Verification-ID: scn.goadapter.ab40ffc69252

- **WHEN** a file declares `const MaxItems = 50` on one line, and a `var (` group whose next lines are `minItems, spare = 1, 2`, `_ = MaxItems`, and `ErrFull = errors.New("full")`, followed by a `type (` group with `Shopper interface{ Fill() }`
- **THEN** `MaxItems` is an exported constant starting at its `const` keyword, `minItems` and `spare` are unexported variables starting on their shared line, `ErrFull` is an exported variable on its own line, `Shopper` is an exported interface, and no declaration is named `_`

### Requirement: Report the test functions go test runs
Verification-ID: req.goadapter.a72a78c9feea

In a test file the adapter SHALL report as a `test`, with the title path of its own name, every top-level function without a receiver or type parameters and without results whose name is `Test` or `Test` followed by a character that is not a lowercase letter, and whose only parameter has the type `*T` of the package `testing` under the name the file imports it as. Every function SHALL still be a declaration, and an annotation in a test file SHALL bind only to a test.

#### Scenario: Report only the functions go test runs
Verification-ID: scn.goadapter.7a2bb6d9666a

- **WHEN** a test file declares `TestAdd(t *testing.T)`, `Test(t *testing.T)`, `Testlower(t *testing.T)`, `TestBench(b *testing.B)`, `TestTwo(t *testing.T, n int)`, `TestResult(t *testing.T) error`, `TestGeneric[T any](t *testing.T)`, and the method `(s suite) TestMethod(t *testing.T)`, with an annotation above `Testlower`
- **THEN** only `TestAdd` and `Test` are tests, every function is a declaration, and the annotation above `Testlower` binds to nothing

#### Scenario: Recognize the testing package under another name
Verification-ID: scn.goadapter.13f8f7484b85

- **WHEN** one test file imports `tst "testing"` and declares `TestAliased(t *tst.T)`, another imports `. "testing"` and declares `TestDotted(t *T)`, and a third imports `testing` and `other "example.com/shop/other"` and declares `TestOther(t *other.T)`
- **THEN** `TestAliased` and `TestDotted` are tests and `TestOther` is not

### Requirement: Read annotations only from comments
Verification-ID: req.goadapter.1a6879a7a0b8

The adapter SHALL report annotations only from comments, never from interpreted or raw string literals, with their line and their column as a 1-based byte offset in the line, and SHALL bind each by the protocol's rule: comment-only lines are skipped whatever their number, more than six blank lines before the binding line or the end of the file bind to nothing, and otherwise the annotation binds to the first declaration (code file) or test (test file) starting on the binding line.

#### Scenario: Ignore annotations in string literals
Verification-ID: scn.goadapter.c91ebd3f97d4

- **WHEN** annotation text appears in an interpreted string, and at the start of a line inside a multi-line raw string
- **THEN** neither is reported as an annotation

#### Scenario: Bind across comment lines but not across seven blank lines
Verification-ID: scn.goadapter.bcf23f3ece9e

- **WHEN** one annotation is followed by eight comment-only lines and `func Documented() {}`, and another by seven blank lines and `func TooFar() {}`
- **THEN** the first binds to `Documented` and the second binds to nothing

#### Scenario: Keep byte columns in block comments and CRLF files
Verification-ID: scn.goadapter.c052403411bc

- **WHEN** a file with `\r\n` line endings has `var greeting = "héllo" /* @implements req.order.8f9a0b1c2d3e After text */` on line 3, followed by `func Greet() {}`
- **THEN** the annotation is on line 3 at the byte column of its `@` in the UTF-8 line, its text is `req.order.8f9a0b1c2d3e After text` without the closing delimiter or a carriage return, and it binds to `Greet`

### Requirement: Resolve imports through the root go.mod
Verification-ID: req.goadapter.37ed7a898b9a

The adapter SHALL report every import of a file as a `static` dependency with its path as the specifier and the line of the path. With a `go.mod` in the root, an import path equal to its module path SHALL resolve to `.`, and one below it, at a path-segment boundary, to the matching directory when that directory exists on disk; any other import SHALL resolve to nothing. The root `go.mod` SHALL be an input whenever an analyzed file has an import and the `go.mod` exists.

#### Scenario: Resolve module-path imports to directories inside the root
Verification-ID: scn.goadapter.08648fbadd04

- **WHEN** the root `go.mod` declares `module "example.com/shop" // the shop`, the directories `cart` and `internal/store` exist, and `api/handler.go` imports `fmt`, `example.com/shop`, `example.com/shop/cart`, `store "example.com/shop/internal/store"`, `_ "example.com/shop/internal/missing"`, and `example.com/shopping/other`
- **THEN** they resolve to nothing, `.`, `cart`, `internal/store`, nothing, and nothing, each dependency is `static` on the line of its path, and `go.mod` is the only input

#### Scenario: Resolve nothing and read nothing without a go.mod or an import
Verification-ID: scn.goadapter.e5c32d0fc039

- **WHEN** the root has no `go.mod` and `cart/cart.go` imports `example.com/shop/store`, and, in a second request with a `go.mod`, the only file has no import
- **THEN** the import resolves to nothing and neither response lists an input

### Requirement: Analyze unsaved content and report file errors
Verification-ID: req.goadapter.ddda509fc006

The adapter SHALL analyze a request file's `content` instead of the file on disk, whether or not the file exists. A file that does not parse SHALL be a `syntax` file error with the line of the first error, a file that does not exist or cannot be read SHALL be an `unreadable` file error, and the other files SHALL still be analyzed.

#### Scenario: Analyze unsaved content instead of the file on disk
Verification-ID: scn.goadapter.2077fd6dcb9b

- **WHEN** `cart.go` on disk declares `Old`, and the request gives `cart.go` with content declaring `New` and `draft.go`, which does not exist, with content declaring `Draft`
- **THEN** `cart.go` reports `New` and not `Old`, and `draft.go` reports `Draft`

#### Scenario: Report a syntax error and analyze the other files
Verification-ID: scn.goadapter.ca3b8b88d3ac

- **WHEN** `broken.go` ends inside `func (` on line 3, `missing.go` does not exist, and `ok.go` declares `Run`
- **THEN** `broken.go` is a `syntax` error on line 3, `missing.go` is an `unreadable` error, and `ok.go` has the declaration `Run`

### Requirement: Pass Stele's conformance cases
Verification-ID: req.goadapter.736468e20d0b

The adapter SHALL build with the Go toolchain alone, from a module without dependencies outside the standard library, into one executable, and that executable SHALL pass every protocol and Go case of the pinned Stele and the adapter's own cases in `cases/go/`, byte-deterministically.

#### Scenario: Pass the canonical and the adapter's own cases
Verification-ID: scn.goadapter.069fcd030485

- **WHEN** the adapter is built with `go build` and the pinned Stele's conformance command runs the executable with `--cases cases/go`
- **THEN** every case passes and the command exits with code `0`
