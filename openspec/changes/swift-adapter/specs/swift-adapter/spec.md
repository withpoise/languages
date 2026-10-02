<!-- stele: spec v1 -->
## Purpose

How Swift code is understood: the `stele-swift` language adapter reports the declarations, tests, annotations, and dependencies of Swift files through protocol version 1 of the language-adapter protocol, and is distributed as its own release asset that a project names in its configuration.

## ADDED Requirements

### Requirement: Describe Swift and classify its files
Verification-ID: req.swiftadapter.35e13bfb942a

The adapter SHALL describe itself as `stele-swift`, supporting protocol version `1`, with the one language `swift` and the extension `.swift`. A file SHALL have the role `test` when one of its folders is named `Tests` or ends in `Tests`, such as `CartTests` or `ShopUITests`, or when its name ends in `Tests.swift`; any other `.swift` file SHALL have the role `code`. Tests SHALL be reported only in test files. A file with another extension SHALL be an `unsupported` file error that names the extension.

#### Scenario: Describe the Swift language
Verification-ID: scn.swiftadapter.e47ea3df184e

- **WHEN** the adapter answers a describe request
- **THEN** it exits with code `0` and reports the adapter `stele-swift`, the protocol versions `[1]`, and the language `swift` with the extensions `[".swift"]`

#### Scenario: Classify test files by their folders and names
Verification-ID: scn.swiftadapter.b64cda26c2fd

- **WHEN** the adapter analyzes `Sources/Cart/Cart.swift`, `Sources/Cart/CartTesting.swift`, `Tests/CartTests/Totals.swift`, `ShopUITests/Launch.swift`, and `Shop/CheckoutTests.swift`, each declaring a `@Test` function
- **THEN** only `Tests/CartTests/Totals.swift`, `ShopUITests/Launch.swift`, and `Shop/CheckoutTests.swift` are test files with a test, and the two files below `Sources/Cart` report the function as a declaration and no tests

### Requirement: Read requests strictly and answer deterministically
Verification-ID: req.swiftadapter.2d2cfc9bf84a

The adapter SHALL refuse a request with exit code `2` and an error response, before it reads any file, when the request is not one JSON object, has an unknown or missing field, names another protocol version or operation, has a root that is not absolute, or has a path that is not clean and relative. It SHALL refuse another protocol version before it reads any other field. The same request SHALL produce byte-identical output whatever the order of its files, with the files sorted by path.

#### Scenario: Refuse another protocol version before its fields
Verification-ID: scn.swiftadapter.533437eedc96

- **WHEN** the request is `{"protocolVersion": 2, "operation": "analyze", "fieldOfAFutureVersion": true}`
- **THEN** the adapter exits with code `2` and the error code `unsupported-version`, and lists the protocol versions `[1]`

#### Scenario: Answer the same bytes whatever the order of the files
Verification-ID: scn.swiftadapter.a7d326807fbf

- **WHEN** the same analyze request for `Sources/Cart/Item.swift`, `Tests/CartTests/CartTests.swift`, and `Sources/Cart/Cart.swift` is answered once in that order and once reversed
- **THEN** both outputs are byte-identical and list `Sources/Cart/Cart.swift`, `Sources/Cart/Item.swift`, and `Tests/CartTests/CartTests.swift` in that order

### Requirement: Report Swift declarations
Verification-ID: req.swiftadapter.048e3c66d35c

The adapter SHALL report these declarations:

- Types: `class` and `actor` as `class`, `struct` and `typealias` as `type`, `enum` as `enum`, and `protocol` as `interface`.
- Extensions, as `namespace`, named after the extended type as written, without generic arguments.
- Top-level functions as `function`, and top-level `let` and `var` as `constant` and `variable`, one per bound name. Names bound by a tuple pattern are not reported.

The adapter SHALL also report the members of a type, an extension, or a protocol, named after their container and joined with `.`, such as `Cart.add` or `Shop.Cart.add`:

- `func`, `init`, and `subscript` as `method`. An initializer is named `init` and a subscript `subscript`.
- `let` and `var` as `property`. This includes computed properties and properties with a property wrapper.
- Nested types, with their own kind.

Overloads SHALL be separate declarations with the same name. Declarations in every branch of an `#if` block SHALL be reported. Enum cases, macro expansions such as `#Preview`, and declarations inside function bodies, closures, and accessors SHALL NOT be reported.

A declaration's `line` SHALL be the line of its first attribute or modifier, such as `@MainActor`, `@State`, or `public`, or else of its keyword.

A declaration SHALL be `exported` when every one of these is `public` or `open`:

- its own access level or, when it has none, the access level of its extension;
- the access level of every type that encloses it.

An extension SHALL be `exported` when it is marked `public` or declares an exported member.

#### Scenario: Name members after their type and extension
Verification-ID: scn.swiftadapter.dab51fa84500

- **WHEN** a file declares the following:
  - `public struct Cart` with `public func add(_ item: Item)`, `public func add(_ items: [Item])`, `private var items`, and `init()`;
  - `extension Cart` with `var total: Int { … }`;
  - `actor Ledger` with `enum Entry` and its `case debit`.
- **THEN** it reports `Cart` (`type`, exported), two exported `Cart.add` methods, `Cart.items` (`property`, not exported), `Cart.init` (`method`, not exported), `Cart` (`namespace`, not exported), `Cart.total` (`property`, not exported), `Ledger` (`class`), and `Ledger.Entry` (`enum`). The case is not reported, and an annotation above each `add` binds to its own overload.

#### Scenario: Report SwiftUI views and property-wrapper members from their attributes
Verification-ID: scn.swiftadapter.f871f0ca2923

- **WHEN** a file declares the following:
  - `@MainActor struct CartView: View` with `@State private var count = 0` on two lines (the attribute on the first) and `var body: some View { … }`;
  - `#Preview { CartView() }`;
  - an annotation above `@MainActor`.
- **THEN** it reports `CartView` starting at the `@MainActor` line, `CartView.count` starting at the `@State` line, and `CartView.body`. The preview reports nothing, and the annotation binds to `CartView`.

#### Scenario: Report declarations of every conditional-compilation branch
Verification-ID: scn.swiftadapter.0be271d5917d

- **WHEN** a file declares `func debugTotal()` under `#if DEBUG` and `func releaseTotal()` under `#else`
- **THEN** both are reported as `function` declarations

### Requirement: Report Swift Testing and XCTest tests with their title paths
Verification-ID: req.swiftadapter.e4202f2ec293

In a test file the adapter SHALL report the following.

**Swift Testing.** Every function with the attribute `@Test` or `@Testing.Test`, at top level or in a type or extension, SHALL be a `test`. Its title SHALL be its name followed by its argument labels in Swift's form, such as `sumsPrices()`, `adds(count:)`, or `adds(_:)`. A display name and the `arguments` of a parameterized test SHALL NOT change the title, and the title SHALL be exact.

**Swift Testing suites.** A type or extension SHALL be a `suite` when it has the attribute `@Suite` or contains a test or a suite. Its title path SHALL be the titles of its enclosing types, then its own name; an extension's own name is split at each `.`.

**XCTest.** A class SHALL be a `suite` when its inheritance clause names `XCTestCase` or `XCTest.XCTestCase`, or names a class of the same file that is such a suite. Its methods SHALL be `test`s, titled with their name, when all of these hold:

- they are declared in the class or in an extension of it in the same file;
- they are instance methods whose name starts with `test`;
- they take no parameters;
- they are neither `private` nor `fileprivate`.

Every test's title path SHALL begin with the titles of its enclosing suites.

#### Scenario: Report Swift Testing suites, nested suites, and global tests
Verification-ID: scn.swiftadapter.2fe4a7087ece

- **WHEN** `Tests/CartTests/Totals.swift` declares the following:
  - `@Suite("Totals") struct TotalsTests` with `@Test("sums prices") func sumsPrices()`, `@Test(arguments: [1, 2]) func adds(count: Int)`, and a nested `struct Discounts` with `@Test func appliesCoupon()`;
  - a top-level `@Test func emptyCart()`;
  - an annotation above the `@Test("sums prices")` line.
- **THEN** the suites are `TotalsTests` and `TotalsTests`, `Discounts`. The exact title paths of the tests are `TotalsTests`, `sumsPrices()`; `TotalsTests`, `adds(count:)`; `TotalsTests`, `Discounts`, `appliesCoupon()`; and `emptyCart()`. The annotation binds to `sumsPrices()`.

#### Scenario: Report tests that an extension adds to a suite
Verification-ID: scn.swiftadapter.d6732da48881

- **WHEN** a test file declares `extension TotalsTests` with `@Test func roundsDown()`, and `extension Shop.Checkout` with `@Test func pays()`
- **THEN** the extensions are the suites `TotalsTests` and `Shop`, `Checkout`, and the tests are `TotalsTests`, `roundsDown()` and `Shop`, `Checkout`, `pays()`

#### Scenario: Report only the methods XCTest runs
Verification-ID: scn.swiftadapter.5bf98103b618

- **WHEN** a test file declares the following:
  - `final class CartTests: XCTestCase` with `func testAddsItem()`, `func testPays() async throws`, `func helper()`, `func testWith(_ count: Int)`, `static func testShared()`, and `private func testHidden()`;
  - `class Basket` with `func testNothing()`.
- **THEN** `CartTests` is the only suite, `CartTests`, `testAddsItem` and `CartTests`, `testPays` are the only tests, and `Basket` reports no tests

#### Scenario: Recognize a subclass of a suite declared in the same file
Verification-ID: scn.swiftadapter.96d350bd9620

- **WHEN** a test file declares `class CheckoutCase: XCTestCase`, then `final class PaymentTests: CheckoutCase` with `func testRefunds()`, and `final class ReceiptTests: SharedCase` with `func testPrints()`, where `SharedCase` is declared in another file
- **THEN** `PaymentTests`, `testRefunds` is a test, and `ReceiptTests` reports no tests

### Requirement: Read annotations only from comments
Verification-ID: req.swiftadapter.a8eafe610615

The adapter SHALL report annotations only from comments: line comments, documentation comments (`///`), block comments, and documentation blocks. It SHALL never report them from string literals, multi-line string literals, raw string literals, or regular-expression literals. It SHALL bind each annotation by the protocol's rule. Columns SHALL be byte offsets in the line's UTF-8 encoding, and a `\r` before `\n` SHALL belong to the line ending.

#### Scenario: Ignore annotations in strings and regular expressions
Verification-ID: scn.swiftadapter.db6e8940e79e

- **WHEN** annotation text appears in a string literal, a multi-line string literal, a raw string literal `#"…"#`, and a regular-expression literal `/…/`, followed by a `///` comment with an annotation and a function
- **THEN** only the annotation in the `///` comment is reported, and it binds to the function

#### Scenario: Bind across comments but not across seven blank lines
Verification-ID: scn.swiftadapter.0d1ba72f4331

- **WHEN** one annotation is followed by a `///` documentation comment, a block comment, and a function, and another annotation is followed by seven blank lines and a function
- **THEN** the first annotation binds to its function and the second binds to nothing

#### Scenario: Keep byte columns in block comments and CRLF files
Verification-ID: scn.swiftadapter.6f0496b08569

- **WHEN** a file with CRLF line endings has `/* café @implements req.cart.1 */` above a function
- **THEN** the annotation's column counts `é` as two bytes, its text is `req.cart.1` without the closing delimiter, and it binds to the function

### Requirement: Resolve imports through Package.swift
Verification-ID: req.swiftadapter.63badeab68c4

The adapter SHALL report every `import` declaration as a `static` dependency. The specifier SHALL be the import path as written, such as `Cart` or `Cart.Item` for `import struct Cart.Item`. Attributes such as `@testable` and modifiers SHALL be ignored, and the imports of every `#if` branch SHALL be reported.

An import SHALL resolve through the nearest `Package.swift` from the file's folder up to the root, and through the `Package.swift` of each local package that it names with `.package(path:)`. In those manifests, a call of `.target`, `.executableTarget`, `.testTarget`, `.macro`, or `.systemLibrary` with a string-literal `name` declares a module, wherever the call appears. A specifier whose first component names such a module SHALL resolve to the module's folder:

- the literal `path` of the call, relative to the manifest's folder;
- without a `path`, `Tests/<name>` for a test target, and for any other target the first of `Sources/<name>`, `Source/<name>`, `src/<name>`, and `srcs/<name>` that exists.

Any other specifier, and any folder outside the root, SHALL resolve to nothing. Every `Package.swift` read SHALL be an input, and a manifest SHALL be read only when an analyzed file has an import.

#### Scenario: Resolve module imports to target folders
Verification-ID: scn.swiftadapter.1788b35cdf91

- **WHEN** the root `Package.swift` declares the following, and a test file imports `Cart`, `@testable import Pricing`, `import struct Cart.Item`, `Foundation`, and `Core`:
  - `.target(name: "Cart")`, with `Sources/Cart` on disk;
  - `.target(name: "Pricing", path: "Modules/Pricing")`;
  - `.testTarget(name: "CartTests")`;
  - `.package(path: "Packages/Core")`, whose own manifest declares `.target(name: "Core")`.
- **THEN** the imports resolve to `Sources/Cart`, `Modules/Pricing`, `Sources/Cart`, nothing, and `Packages/Core/Sources/Core`, and `Package.swift` and `Packages/Core/Package.swift` are the inputs

#### Scenario: Resolve nothing and read nothing without a manifest or an import
Verification-ID: scn.swiftadapter.eadfedba5cfd

- **WHEN** an Xcode app's `Shop/ContentView.swift` imports `SwiftUI` and `Pricing` with no `Package.swift` between its folder and the root, and another request analyzes a file without imports next to a `Package.swift`
- **THEN** both imports resolve to nothing, and neither response has an input

### Requirement: Analyze unsaved content and report file errors
Verification-ID: req.swiftadapter.b9c4c80e97d8

The adapter SHALL analyze a file's `content` from the request instead of the file on disk when it is given. It SHALL report the following as file errors and still analyze the other files:

- a file that does not parse, as a `syntax` error with the line of its first error;
- a file that cannot be read, as `unreadable`.

#### Scenario: Analyze unsaved content instead of the file on disk
Verification-ID: scn.swiftadapter.ca3b9efbe389

- **WHEN** `Sources/Cart/Cart.swift` on disk declares `func add()`, and the request gives it with the content `func remove()`
- **THEN** the file's only declaration is `remove`

#### Scenario: Report a syntax error and analyze the other files
Verification-ID: scn.swiftadapter.c9899363d09c

- **WHEN** `Sources/Cart/Broken.swift` has an unclosed `func total() {` on line 3, `Sources/Cart/Cart.swift` parses, and `Sources/Cart/Missing.swift` does not exist
- **THEN** `Sources/Cart/Broken.swift` is a `syntax` error on line 3, `Sources/Cart/Missing.swift` is `unreadable`, `Sources/Cart/Cart.swift` has its declarations, and the adapter exits with code `0`

### Requirement: Pass Stele's conformance cases
Verification-ID: req.swiftadapter.c489e251c25a

The built adapter SHALL pass every protocol case of the pinned Stele and the adapter's own cases in `cases/swift/`, byte-deterministically. Those cases SHALL cover annotations, declarations, dependencies, errors, overlays, and tests, as core's canonical cases do for TypeScript and Go.

#### Scenario: Pass the protocol cases and the adapter's own cases
Verification-ID: scn.swiftadapter.4a5d1dcab66a

- **WHEN** the pinned Stele's conformance command runs the built adapter with `--cases cases/swift`
- **THEN** every protocol case and every case in `cases/swift` passes, and the command exits with code `0`

### Requirement: Publish the adapter as its own release asset
Verification-ID: req.swiftadapter.cd9297c64dd7

A release SHALL build `stele-language-swift-<version>.tgz` and its `.sha256` file beside `stele-languages-<version>.tgz`, in the same reproducible archive format. Its `package/manifest.json` SHALL have the main asset's format, with `package` `@stele/language-swift`, and SHALL list only `stele-swift`, exactly as the adapter describes itself. It SHALL list these files:

- the executables `swift/stele-language-swift-darwin-arm64` and `swift/stele-language-swift-darwin-amd64`, each for its own platform;
- SwiftSyntax's license, as a non-executable file for any platform.

The asset SHALL also hold the repository's `LICENSE`. The main asset SHALL NOT contain the Swift adapter.

Building the same commit twice with the same toolchains SHALL produce byte-identical assets. The conformance runner SHALL prove the Swift asset by running its executable for the host platform. The release workflow SHALL publish both assets only after both are proven.

#### Scenario: Build the Swift asset beside the main asset
Verification-ID: scn.swiftadapter.50a61b391188

- **WHEN** the release is built twice from the same commit into two directories
- **THEN** both directories hold byte-identical `stele-languages-<version>.tgz` and `stele-language-swift-<version>.tgz` assets with their `.sha256` files
- **AND** the main manifest names only `stele-go` and `stele-typescript`, and the Swift manifest names only `stele-swift`, with the name, version, and extensions its unpacked host executable describes
- **AND** every file the Swift manifest lists exists with the listed SHA-256

#### Scenario: Prove and publish both assets
Verification-ID: scn.swiftadapter.0e8ea8ba994e

- **WHEN** the conformance runner is given both built assets, and the release workflow is read
- **THEN** the runner runs `stele-swift` from the Swift asset's executable for the host platform, every case passes, and the workflow runs conformance over both assets before `gh release create` uploads both assets and their `.sha256` files
