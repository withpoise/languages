<!-- stele: spec v1 -->
## Purpose

How Kotlin code is understood: the `stele-kotlin` language adapter reports the declarations, tests, annotations, and dependencies of Kotlin files through protocol version 1 of the language-adapter protocol, and is distributed as its own release asset that a project names in its configuration.

## ADDED Requirements

### Requirement: Describe Kotlin and classify its files
Verification-ID: req.kotlinadapter.12bf19d2554f

The adapter SHALL describe itself as `stele-kotlin`, supporting protocol version `1`, with the one language `kotlin` and the extensions `.kt` and `.kts`.

A file SHALL have the role `test` when its path has a folder named `src` followed by the folder of a Gradle test source set, which is a folder:

- named `test` or `androidTest`;
- whose name starts with `test` or `androidTest` followed by an uppercase letter, such as `testDebug` or `androidTestDebug`, except `testFixtures`;
- or whose name ends in `Test`, such as `commonTest`, `jvmTest`, or `androidUnitTest`.

Any other `.kt` or `.kts` file SHALL have the role `code`. Tests SHALL be reported only in test files. A file with another extension SHALL be an `unsupported` file error that names the extension.

#### Scenario: Describe the Kotlin language
Verification-ID: scn.kotlinadapter.c6987c34b12d

- **WHEN** the adapter answers a describe request
- **THEN** it exits with code `0` and reports the adapter `stele-kotlin`, the protocol versions `[1]`, and the language `kotlin` with the extensions `[".kt", ".kts"]`

#### Scenario: Classify test files by their source sets
Verification-ID: scn.kotlinadapter.22aaec84bacb

- **WHEN** the adapter analyzes `app/src/main/kotlin/shop/Cart.kt`, `app/src/test/kotlin/shop/CartTest.kt`, `app/src/androidTest/java/shop/CheckoutTest.kt`, `app/src/testDebug/kotlin/shop/DebugTest.kt`, `app/src/testFixtures/kotlin/shop/FakeCart.kt`, `shared/src/commonTest/kotlin/shop/PriceTest.kt`, and `tools/test/Seed.kt`, each declaring a class with a `@Test` method
- **THEN** the four files below `src/test`, `src/androidTest`, `src/testDebug`, and `src/commonTest` are test files with a test, and `app/src/main/kotlin/shop/Cart.kt`, `app/src/testFixtures/kotlin/shop/FakeCart.kt`, and `tools/test/Seed.kt` are code files that report the class and method as declarations and no tests

### Requirement: Read requests strictly and answer deterministically
Verification-ID: req.kotlinadapter.ab78968758a0

The adapter SHALL refuse a request with exit code `2` and an error response, before it reads any file, when the request is not one JSON object, has an unknown or missing field, names another protocol version or operation, has a root that is not absolute, or has a path that is not clean and relative. It SHALL refuse another protocol version before it reads any other field. The same request SHALL produce byte-identical output whatever the order of its files, with the files sorted by path.

#### Scenario: Refuse another protocol version before its fields
Verification-ID: scn.kotlinadapter.2670c9f7ae87

- **WHEN** the request is `{"protocolVersion": 2, "operation": "analyze", "fieldOfAFutureVersion": true}`
- **THEN** the adapter exits with code `2` and the error code `unsupported-version`, and lists the protocol versions `[1]`

#### Scenario: Answer the same bytes whatever the order of the files
Verification-ID: scn.kotlinadapter.e19b3c6b8db9

- **WHEN** the same analyze request for `app/src/main/kotlin/shop/Item.kt`, `app/src/test/kotlin/shop/CartTest.kt`, and `app/src/main/kotlin/shop/Cart.kt` is answered once in that order and once reversed
- **THEN** both outputs are byte-identical and list `app/src/main/kotlin/shop/Cart.kt`, `app/src/main/kotlin/shop/Item.kt`, and `app/src/test/kotlin/shop/CartTest.kt` in that order

### Requirement: Report Kotlin declarations
Verification-ID: req.kotlinadapter.fe201ccbd0eb

The adapter SHALL report these declarations at top level:

- `class`, including `data`, `sealed`, `abstract`, `open`, `inner`, `value`, and `annotation` classes, and `object` as `class`; `enum class` as `enum`; `interface`, including `fun interface` and `sealed interface`, as `interface`; and `typealias` as `type`.
- `fun` as `function`, named by the function's own name, also for an extension function such as `fun String.shout()`.
- `val` and `const val` as `constant`, and `var` as `variable`, also for an extension property. A destructuring declaration SHALL NOT be reported.

The adapter SHALL also report the members of a class, object, interface, or enum class, named after their containers and joined with `.`, such as `Cart.add` or `Cart.Companion.empty`:

- `fun` as `method`;
- `val` and `var` as `property`, including a `val` or `var` parameter of the primary constructor;
- nested and inner classes, objects, and interfaces, with their own kind, and a `companion object` as `class`, named by its own name or `Companion` when it has none.

Overloads SHALL be separate declarations with the same name. Constructors, `init` blocks, enum entries and their bodies, declarations inside the bodies of functions, accessors, lambdas, and `init` blocks, and object expressions SHALL NOT be reported. In a `.kts` script, the declarations of the script's top level SHALL be reported as top-level declarations.

A declaration's `line` SHALL be the line of its first annotation or modifier, such as `@Composable`, `@Suppress`, or `private`, or else of its keyword or, for a constructor property, its name.

A declaration SHALL be `exported` when its own visibility is `public` or `protected`, which it is when it has no visibility modifier, and every class, object, or interface that encloses it is exported. `internal` and `private` declarations SHALL NOT be exported.

#### Scenario: Name members after their containers
Verification-ID: scn.kotlinadapter.d6288d93f497

- **WHEN** a code file declares the following:
  - `class Cart(val id: String, private val owner: String, count: Int)` with `fun add(item: Item)`, `fun add(items: List<Item>)`, `internal var total: Int`, `constructor() : this("", "", 0)`, and `init { }`;
  - in `Cart`, a `companion object` with `fun empty(): Cart`, and a `private class Ledger` with `fun post()`;
  - `enum class Size { SMALL, LARGE; fun label() = name }`;
  - `object Prices` and `typealias Items = List<Item>`.
- **THEN** it reports `Cart` (`class`, exported), `Cart.id` (`property`, exported), `Cart.owner` (`property`, not exported), two exported `Cart.add` methods, `Cart.total` (`property`, not exported), `Cart.Companion` (`class`) and `Cart.Companion.empty` (`method`), `Cart.Ledger` (`class`, not exported) and `Cart.Ledger.post` (`method`, not exported), `Size` (`enum`) and `Size.label` (`method`), `Prices` (`class`), and `Items` (`type`). The constructor parameter `count`, the secondary constructor, the `init` block, and the enum entries are not reported, and an annotation above each `add` binds to its own overload.

#### Scenario: Start declarations at their annotations
Verification-ID: scn.kotlinadapter.0149be398c8f

- **WHEN** a code file declares `@Composable` on one line and `fun CartScreen(cart: Cart)` on the next, whose body declares `fun format()` and `val label`, then `fun String.shout(): String`, `const val LIMIT = 3`, `var count = 0`, and `val (a, b) = pair`, with an annotation above `@Composable`
- **THEN** it reports `CartScreen` (`function`) starting at the `@Composable` line, `shout` (`function`), `LIMIT` (`constant`), and `count` (`variable`). Nothing inside the body and nothing for the destructuring declaration is reported, and the annotation binds to `CartScreen`

### Requirement: Report JUnit tests with their class and method
Verification-ID: req.kotlinadapter.9c66baece2ae

In a test file the adapter SHALL report a `class`, at top level or nested in another class, as a `suite` when it declares at least one test method. A test method SHALL be a `fun` of that class whose annotations include `Test`, `ParameterizedTest`, or `RepeatedTest`, written by its simple name or qualified, such as `@org.junit.Test` or `@kotlin.test.Test`, and that is not `private`. It SHALL be reported as a `test`.

A suite's title path SHALL be its one exact title: the class's binary name, which is the file's package and the class's name joined with `.`, with every enclosing class's name before it joined with `$`, such as `com.coloc.shop.CartTest` or `com.coloc.shop.CartTest$Totals`; without a package, the binary name starts with the class name. A test's title path SHALL be its suite's title followed by its method's name as one exact title, without the backticks of a backtick-quoted name.

Functions of objects, companion objects, and interfaces, top-level functions, and local functions SHALL NOT be reported as tests.

#### Scenario: Report test classes and the methods JUnit runs
Verification-ID: scn.kotlinadapter.9490f244a9de

- **WHEN** `app/src/test/kotlin/com/coloc/shop/CartTest.kt` in package `com.coloc.shop` declares `class CartTest` with `@Test fun addsItem()`, `@org.junit.Test fun removesItem()`, `@ParameterizedTest fun addsCount(count: Int)`, `fun helper()`, `@Test private fun hidden()`, `` @Test fun `pays by card`() ``, and a `companion object` with `@Test fun shared()`, and an annotation is above the `@Test fun addsItem()` line
- **THEN** `CartTest` is a suite titled `com.coloc.shop.CartTest`, and the tests' exact title paths are `com.coloc.shop.CartTest`, `addsItem`; `com.coloc.shop.CartTest`, `removesItem`; `com.coloc.shop.CartTest`, `addsCount`; and `com.coloc.shop.CartTest`, `pays by card`. The annotation binds to `addsItem`, and `helper`, `hidden`, and `shared` are not tests

#### Scenario: Title nested test classes by their binary names
Verification-ID: scn.kotlinadapter.7029bfaf2501

- **WHEN** a test file in package `com.coloc.shop` declares `class CheckoutTest` with `@Test fun pays()` and a nested `inner class Refunds` with `@Test fun refundsCard()`, and a test file without a package declares `class SmokeTest` with `@Test fun starts()`
- **THEN** the suites are `com.coloc.shop.CheckoutTest`, `com.coloc.shop.CheckoutTest$Refunds`, and `SmokeTest`, and the tests are `com.coloc.shop.CheckoutTest`, `pays`; `com.coloc.shop.CheckoutTest$Refunds`, `refundsCard`; and `SmokeTest`, `starts`

### Requirement: Read annotations only from comments
Verification-ID: req.kotlinadapter.f915575b032b

The adapter SHALL report annotations only from comments: line comments, block comments, including nested block comments, and KDoc comments. It SHALL never report them from string literals, raw string literals, or string templates. It SHALL bind each annotation by the protocol's rule. Columns SHALL be byte offsets in the line's UTF-8 encoding, and a `\r` before `\n` SHALL belong to the line ending.

#### Scenario: Ignore annotations in strings and templates
Verification-ID: scn.kotlinadapter.32c63414a72a

- **WHEN** annotation text appears in a string literal, a raw string literal `"""…"""`, and a string template `"${…}"`, followed by a KDoc comment with an annotation and a function
- **THEN** only the annotation in the KDoc comment is reported, and it binds to the function

#### Scenario: Bind across comments but not across seven blank lines
Verification-ID: scn.kotlinadapter.804e1653ead0

- **WHEN** one annotation is followed by a KDoc comment, a block comment, and a function, and another annotation is followed by seven blank lines and a function
- **THEN** the first annotation binds to its function and the second binds to nothing

#### Scenario: Keep byte columns in nested block comments and CRLF files
Verification-ID: scn.kotlinadapter.a32ecc9225fe

- **WHEN** a file with CRLF line endings has `/* café /* inner */ @implements req.cart.1 */` above a function
- **THEN** the annotation's column counts `é` as two bytes, its text is `req.cart.1` without the closing delimiter, and it binds to the function

### Requirement: Resolve imports through Gradle source roots
Verification-ID: req.kotlinadapter.1e3fbd01df95

The adapter SHALL report every `import` as a `static` dependency whose specifier is the imported name as written, such as `com.coloc.shop.cart.Cart` or `com.coloc.shop.cart.*`, without an `as` alias.

A file's **build** SHALL be the nearest folder, from the file's folder up to the root, that holds `settings.gradle.kts` or `settings.gradle`, read in that order. Its **modules** SHALL be the build's folder and the folder of every project that a string literal in an `include` call of the settings names, such as `":core:data"` for `core/data`, relative to the build's folder. Without a settings file, the file's only module SHALL be the folder before the `src` folder of its path. A module's **source roots** SHALL be its folders `src/<set>/kotlin` and `src/<set>/java` that exist, ordered with the set `main` first and the other sets in byte order, and `kotlin` before `java`. Modules SHALL be searched with the file's own module first and the others in byte order of their folders.

An import SHALL resolve to the folder of a **package** in a source root, where the package's folder is its name with each `.` as `/`, and the folder directly holds a `.kt`, `.kts`, or `.java` file. The candidate packages SHALL be the prefixes of the import's name followed by its last segment, by `*`, or by a segment that starts with an uppercase letter, longest first. The import SHALL resolve to the first source root holding the longest candidate package that any source root holds, and to nothing when none does.

The `package` header of a file in a test source set SHALL be a `static` dependency, specified by the package name as written, when the package's folder exists in the source roots of the file's module for the code it tests: for a source set named `<x>Test`, the set `<x>Main`, and then for every test source set the set `main`. It SHALL resolve to the first such folder, and it SHALL NOT be reported otherwise.

A folder outside the root SHALL never be a module or a resolution. Every settings file read SHALL be an input, and a settings file SHALL be read only when an analyzed file has an import or a package header in a test source set.

#### Scenario: Resolve imports to package folders across modules
Verification-ID: scn.kotlinadapter.9f9877aa0ce3

- **WHEN** the root `settings.gradle.kts` includes `":app"` and `":core:data"`, `core/data/src/main/kotlin/com/coloc/data/Repo.kt` and `app/src/main/kotlin/com/coloc/shop/Cart.kt` exist, and `app/src/main/kotlin/com/coloc/shop/CartScreen.kt` imports `com.coloc.data.Repo`, `com.coloc.data.*`, `com.coloc.shop.Cart.Companion.empty`, `com.coloc.sdk.Client`, `kotlinx.coroutines.flow.Flow`, `androidx.compose.runtime.Composable`, and `org.junit.Test as JTest`
- **THEN** the imports resolve to `core/data/src/main/kotlin/com/coloc/data`, `core/data/src/main/kotlin/com/coloc/data`, `app/src/main/kotlin/com/coloc/shop`, nothing, nothing, nothing, and nothing, the last with the specifier `org.junit.Test`, and `settings.gradle.kts` is the only input

#### Scenario: Resolve a test's package to the code it tests
Verification-ID: scn.kotlinadapter.910bd0a82b64

- **WHEN** `app/src/test/kotlin/com/coloc/shop/CartTest.kt` in package `com.coloc.shop` imports nothing, `app/src/main/kotlin/com/coloc/shop/Cart.kt` exists, and `app/src/main/kotlin/com/coloc/shop/Cart.kt` itself is analyzed with its package header, all without a settings file
- **THEN** the test file has the dependency `com.coloc.shop` resolving to `app/src/main/kotlin/com/coloc/shop`, the code file has no dependency, and the response has no input

#### Scenario: Read nothing without an import or a test package
Verification-ID: scn.kotlinadapter.33dbbfd1e723

- **WHEN** a code file with a package header and no import is analyzed next to a `settings.gradle.kts`
- **THEN** the file has no dependency and the response has no input

### Requirement: Analyze unsaved content and report file errors
Verification-ID: req.kotlinadapter.5bb7e1e3527a

The adapter SHALL analyze a file's `content` from the request instead of the file on disk when it is given. It SHALL report the following as file errors and still analyze the other files:

- a file that does not parse, as a `syntax` error with the line of its first error;
- a file that cannot be read, as `unreadable`.

Valid Kotlin whose class body or block ends on the line of its last member, such as `object Prices { val base = 1 }`, SHALL parse.

#### Scenario: Analyze unsaved content instead of the file on disk
Verification-ID: scn.kotlinadapter.9edd54fa04e1

- **WHEN** `app/src/main/kotlin/shop/Cart.kt` on disk declares `fun add()`, and the request gives it with the content `fun remove()`
- **THEN** the file's only declaration is `remove`

#### Scenario: Report a syntax error and analyze the other files
Verification-ID: scn.kotlinadapter.38fa0bf7ae68

- **WHEN** `app/src/main/kotlin/shop/Broken.kt` has an unclosed `fun total() {` on line 3, `app/src/main/kotlin/shop/Cart.kt` declares `object Prices { val base = 1 }` on one line, and `app/src/main/kotlin/shop/Missing.kt` does not exist
- **THEN** `app/src/main/kotlin/shop/Broken.kt` is a `syntax` error on line 3, `app/src/main/kotlin/shop/Missing.kt` is `unreadable`, `app/src/main/kotlin/shop/Cart.kt` reports `Prices` and `Prices.base`, and the adapter exits with code `0`

### Requirement: Pass Stele's conformance cases
Verification-ID: req.kotlinadapter.4944ca1f476c

The built adapter SHALL pass every protocol case of the pinned Stele and the adapter's own cases in `cases/kotlin/`, byte-deterministically. Those cases SHALL cover annotations, declarations, dependencies, errors, overlays, and tests, as core's canonical cases do for TypeScript and Go.

#### Scenario: Pass the protocol cases and the adapter's own cases
Verification-ID: scn.kotlinadapter.e690d8b1e5e0

- **WHEN** the pinned Stele's conformance command runs the built adapter with `--cases cases/kotlin`
- **THEN** every protocol case and every case in `cases/kotlin` passes, and the command exits with code `0`

### Requirement: Publish the adapter as its own release asset
Verification-ID: req.kotlinadapter.4aace69cf11c

A release SHALL build `stele-language-kotlin-<version>.tgz` and its `.sha256` file beside `stele-languages-<version>.tgz`, in the same reproducible archive format, on any host. Its `package/manifest.json` SHALL have the main asset's format, with `package` `@stele/language-kotlin`, and SHALL list only `stele-kotlin`, exactly as the adapter describes itself, with the runtime `node` of the adapter's package. It SHALL list these files:

- the executable `kotlin/stele-language-kotlin.cjs`, for any platform, which holds the grammar and the parser runtime and needs no other file to run;
- the licenses of the grammar and of the parser runtime, and the bundle's legal notices, as non-executable files for any platform.

The asset SHALL also hold the repository's `LICENSE`. The main asset SHALL NOT contain the Kotlin adapter.

Building the same commit twice SHALL produce byte-identical assets. The conformance runner SHALL prove the Kotlin asset by running its executable with Node. The release workflow SHALL publish every asset only after all are proven.

#### Scenario: Build the Kotlin asset beside the main asset
Verification-ID: scn.kotlinadapter.18db31a7e980

- **WHEN** the release is built twice from the same commit into two directories
- **THEN** both directories hold byte-identical `stele-languages-<version>.tgz` and `stele-language-kotlin-<version>.tgz` assets with their `.sha256` files
- **AND** the main manifest names only `stele-go` and `stele-typescript`, and the Kotlin manifest names only `stele-kotlin`, with the name, version, and extensions its unpacked executable describes and the runtime `node`
- **AND** every file the Kotlin manifest lists exists with the listed SHA-256

#### Scenario: Prove and publish the Kotlin asset
Verification-ID: scn.kotlinadapter.8db56a41d18e

- **WHEN** the conformance runner is given the built assets, and the release workflow is read
- **THEN** the runner runs `stele-kotlin` from the Kotlin asset's executable with Node, every case passes, and the workflow runs conformance over every asset before `gh release create` uploads the Kotlin asset and its `.sha256` file with the others
