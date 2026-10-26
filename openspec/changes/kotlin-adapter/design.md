## Context

Protocol version 1 is frozen. Core's reference (`docs/reference/language-adapters.md` at the pinned `stele-spec` 0.1.0-rc.14) has language notes for Go and TypeScript, and later releases add Swift. None covers Kotlin, so this change states the Kotlin rules in its specification and in `cases/kotlin/`, the way `swift-adapter` did for Swift.

The facts that shape the approach:

- **Who runs it.** The first user is an Android app in a monorepo whose specifications share targets with a web app and an iOS app. Its CI runs on Ubuntu, and its developers work on macOS. The adapter must run on both, and the Android build already needs a JDK while the web app already needs Node.
- **Embedding.** Core embeds every adapter its pinned main asset lists. Adapters outside that asset are named in `languages` in `stele.config.json`; the Swift adapter set that precedent.
- **Running tests.** Core is adding a `gradle` runner at the same time, in its own change. The shared contract between the two changes is fixed: test files live under `src/test/**` and `src/androidTest/**`, and a test's title path is `[<fully qualified class>, <method>]`.
- **Unresolved imports.** Core treats an unresolved import as external only by a rule it knows: npm and Node, Go, and the external Swift modules. Any other unresolved import widens an execution to the whole repository. An adapter reports facts; it never decides what is external.
- **The app's conventions.** The package equals the directory, there is one top-level test class per file named `<Subject>Test`, test methods have plain camelCase names, tests use JUnit 4, and anchors sit in a `//` or KDoc comment directly above the declaration or test.

## Goals / Non-Goals

**Goals:**

- Read Kotlin with a real parser, so code is never mistaken for a comment, on macOS and Linux with nothing but Node.
- Report the declarations an Android app carries anchors on: classes, objects, companion objects, functions including `@Composable` ones, properties, and constructor properties.
- Report JUnit tests with title paths from which core's `gradle` runner can compose `--tests <class>.<method>` selectors.
- Resolve imports to repository folders well enough that local code is always found, so core can later treat what stays unresolved as external.
- Ship one file that needs no toolchain, no network, and no install step.

**Non-Goals:**

- **Running tests** and Gradle-aware discovery. That is core's `gradle` runner; see "What core still needs".
- **Deciding which imports are external.** The adapter reports `resolved: null`; the rule is core's.
- **Type resolution.** Same-file inheritance of test classes, a test class's superclass from another file, and JUnit 4 `@RunWith` runners other than the default are not interpreted.
- **Java.** `.java` files are not analyzed; Java folders count only as source roots for resolution.
- **Kotlin syntax newer than the grammar.** Context parameters (`context(scope: Scope) fun …`), still a preview feature, do not parse with the pinned grammar; see Risks.
- **A separate Android instrumented role.** #13 suggested one, but protocol version 1 has only `code` and `test`. `androidTest` files are test files, and core tells them apart by path, as its runner `match` patterns already do.

## Decisions

### 1. TypeScript on a tree-sitter grammar compiled to WebAssembly

The adapter is a TypeScript program in `languages/kotlin`. It parses each file with `web-tree-sitter` `0.27.0`, pinned exactly, and the Kotlin grammar of `fwcd/tree-sitter-kotlin`, compiled to WebAssembly. esbuild bundles the program, the parser runtime's WebAssembly, and the grammar's WebAssembly into one file, `stele-language-kotlin.cjs`. That file runs with `node` on any platform, without reading another file. A probe of this build answered in about 0.2 seconds from a cold start.

Two reviewers proposed different approaches. They were weighed as follows:

- **Kotlin/JVM on the compiler's PSI** (`kotlin-compiler-embeddable` in parse-only mode). It is exact, and it follows every Kotlin release, including context parameters. Rejected for this change because:
  - every run of every Stele command, and every edit in the language server, would start a JVM and the compiler's environment, which takes about one to three seconds before parsing starts;
  - the asset would be a fat JAR of over 50 MB that needs a matching Java runtime on every machine that runs Stele, not only on the machines that build Android;
  - this repository would gain a Gradle and Kotlin toolchain, and reproducible JARs, which no adapter needs today.

  It remains the upgrade path if grammar gaps prove costly (see Risks), and the specification and cases would not change.
- **TypeScript on tree-sitter** (chosen). It runs on Node 24, which Stele's built-in TypeScript adapter already requires, so Linux CI, macOS, and the language server need nothing new. It is one platform-independent file, so it is built on any host, unlike the darwin-only Swift adapter. It could be embedded in core's main asset later without a change to the adapter (see Open Questions). The adapter's tests call the analysis in process, so the pinned Stele runs them as `unit` evidence, which the Swift adapter could not do.
- **A native tree-sitter executable** (C or Go with cgo) was not chosen. It would need a C toolchain and one build per platform, like Go, with no gain over WebAssembly for files of this size.

Its cost is that tree-sitter-kotlin is a community grammar, not the compiler. The Swift adapter rejected tree-sitter-swift for that reason. Two checks make the difference here:

- **The grammar has caught up.** A probe of current Kotlin parsed the following cleanly: `when` guards, `$$` multi-dollar strings, data objects, value classes, `..<`, `expect` and `actual`, annotation use-site targets, enum entries with bodies, nested block comments, scripts, and one-line class bodies. Only context parameters failed. Implementation found three more one-line forms the grammar mishandles: a one-line top-level object (fixed by the patch in Decision 2), and an enum entry with a one-line body followed by `;`, or a companion object inside a one-line class, which are `syntax` errors, never silent misses.
- **Kotlin has no compiler-quality parser that runs outside the JVM.** Swift had SwiftSyntax as a native option.

### 2. The grammar: a pinned commit, built once, committed with its provenance

The grammar's last npm release that ships WebAssembly (`@tree-sitter-grammars/tree-sitter-kotlin` 1.1.0, January 2025) fails on enum entries with bodies, `when` guards, and multi-dollar strings. The maintained grammar, `fwcd/tree-sitter-kotlin`, has had no release since 0.3.8 (August 2024), but its main branch fixes all three. So the adapter pins a commit, currently `1852ea17b7f60fb3f9d84e0b1555d56b46b39fb1` (2026-08-01).

`tree-sitter build --wasm` with tree-sitter CLI `0.27.0` builds it into `languages/kotlin/grammar/tree-sitter-kotlin.wasm`, about 5.7 MB. The build is committed with:

- `grammar/grammar.json`, which records the repository, commit, patches, CLI version, and the SHA-256 of the file;
- `grammar/patches/object-literal.patch`, the one patch applied before the build (below);
- `grammar/LICENSE`, the grammar's MIT license.

**The patch.** Implementation found that the pinned grammar parses a top-level one-line `object Prices { val base = 1 }`, and the same with `data`, as an infix call: a bare `object` expression, the name, and a lambda. The parse has no error, so the object and its members would be silently missing. A bare `object` without `: Supertype` is not valid Kotlin as an expression, so the patch makes the delegation specifiers of a body-less object literal required and drops the conflict that only that alternative needed. The grammar's own corpus of 368 tests still passes with it, and the same object inside a class body, a multi-line object, and `object : Runnable { … }` parse as before. The patch is a candidate to send upstream to `fwcd/tree-sitter-kotlin`.

Two builds of the same commit were not byte-identical, so the committed bytes are the pin. The bundle and the release copy them, which keeps the release reproducible. `scripts/grammar.mts` rebuilds the file from the recorded commit and updates the record. It needs network access and downloads the WASI SDK, so it runs only when the pin changes. A test checks that the committed file matches the recorded SHA-256 and the ABI that the pinned `web-tree-sitter` accepts.

Alternatives considered:

- **Build the grammar at every build.** Rejected: it needs network access and a 100 MB SDK, and the output is not reproducible.
- **Depend on the npm package of an older grammar.** Rejected: it fails on enum entries with bodies, which are common Kotlin.

### 3. Protocol code of its own

The adapter keeps its own `protocol.ts`, `lines.ts`, and comment and binding helpers, following the TypeScript adapter's code. Every adapter in this repository is self-contained and builds alone. A shared workspace library would couple the TypeScript adapter, which core embeds, to a separately released one. The copied part is small, about 300 lines, and the conformance cases hold both to the same contract.

Unlike the TypeScript adapter, the analysis is asynchronous, because loading WebAssembly is. The parser and the grammar load once per process.

### 4. The Kotlin rules

The specification states the rules. These are the reasons for them:

- **Role by source set.** Gradle decides what is a test by source set, not by file name, so the role is read from the folder after `src`. `test` and `androidTest` are the agreed contract. Their variant forms (`testDebug`, `androidTestDebug`) and Kotlin Multiplatform's `…Test` sets (`commonTest`, `jvmTest`, `androidUnitTest`, `androidInstrumentedTest`) are test sets too, so a later module does not silently lose its tests. `testFixtures` holds helpers that tests share, so it stays code. A file under a plain `tests/` or `test/` folder outside `src` stays code, because that is not a Gradle source set.
- **Kinds.** The protocol's kinds are fixed. `object` and `companion object` map to `class`, as singleton classes. `enum class` maps to `enum`, and `fun interface` and `sealed interface` map to `interface`. Constructor properties are reported because data classes keep their state there. Constructors and `init` blocks are left out, as in the TypeScript adapter, because they are anchored through their class.
- **Extension functions keep their own name.** `fun String.shout()` is `shout`. Naming it `String.shout` would read as a member of a declared `String`. Two extensions of one name in a file are overloads, which the protocol allows.
- **Exported.** Kotlin's default visibility is public, so a declaration without a modifier is exported. `protected` is exported, because subclasses outside the module see it. `internal` is not: it is visible only inside the Gradle module, the closest Kotlin has to a non-public module member.
- **Test titles: the contract `[fqcn, method]`.** A Gradle filter selects `--tests com.coloc.shop.CartTest.addsItem`, so the adapter reports the class's fully qualified name as one title and the method as the next. Core composes the filter by joining the two titles with `.`. Gradle and JUnit name a nested class by its binary name, `Outer$Inner`, so that is its title, which keeps every title path at the contract's two elements. JUnit 4 runs only public methods and JUnit 5 every non-private one, so only `private` methods are left out. `@ParameterizedTest` and `@RepeatedTest` are selected by method name too, so their titles are exact.
- **What a test is.** A test is recognized by an annotation whose last name segment is `Test`, `ParameterizedTest`, or `RepeatedTest`. That covers JUnit 4 (`org.junit.Test`), JUnit 5, and `kotlin.test` without resolving imports. Only classes are suites. JUnit cannot instantiate an `object`, interface, or companion object, and a top-level function is never a test.

### 5. Dependencies: package folders in Gradle source roots

Kotlin imports name packages and declarations, not files. Under the package-equals-directory convention, a package is a folder in a source root. A dependency is reported against that folder, as the Swift adapter resolves a module to its folder and the Go adapter a package to its directory:

- **Package folders, not files.** A file can declare anything, whatever its name, so resolving `com.coloc.shop.Cart` to `Cart.kt` could miss the file that declares it. The package folder always holds it. Core includes the folder's whole tree, which also takes in subpackages; that over-reaches only toward staleness, never toward missing a change.
- **Candidates.** By Kotlin's naming conventions, packages are lowercase and classes start with an uppercase letter. So the package of `com.coloc.shop.Cart.Companion.empty` ends before `Cart`, and `com.coloc.shop.emptyCart` ends before its last segment. A package must hold a source file directly, so a shared prefix such as `com/` never captures `com.google.gson.Gson`. A lowercase segment that is not last, as in `com.coloc.sdk.Client`, makes `com.coloc` no candidate, so an external library that shares the app's prefix resolves to nothing instead of to the app.
- **Source roots from the settings file, read as text.** The nearest `settings.gradle.kts` or `settings.gradle` names the build's projects with `include`. The adapter collects the string literals of those calls and never runs Gradle. Running Gradle takes seconds to minutes, needs a JDK, and can touch the network, the reason the Swift adapter never runs `Package.swift`. The source roots are the `src/<set>/kotlin` and `src/<set>/java` folders that exist, found by listing folders. Listing a folder is probing, not reading, so only the settings file is an input. The search order (own module, `main` first, `kotlin` before `java`) makes a test's import of production code resolve to `main` even when the test set has a folder for the same package.
- **The package a test shares with its code.** Android tests usually live in the package of the class they test and need no import. Without a dependency, a test file would reach its subject only when the subject implements the requirement that the test proves. So a test file's `package` header is reported as a dependency on the same package in its module's code set (`main`, or `<x>Main` for `<x>Test`), only when that folder exists. It is a literal specifier that makes the package's declarations visible, which is what a dependency means in the protocol. A code file's header would only name its own folder, so it is not reported.
- **Not covered.** `includeBuild` composite builds, `project(…).projectDir` overrides, and folders set with `sourceSets { … srcDir(…) }` are not read. Imports into them resolve to nothing, and core then widens the execution, which is safe. Generated code, such as `R`, `BuildConfig`, and Hilt or Room output, has no source folder. Its package is usually the app's own, so it resolves to that folder.

### 6. Comments, positions, and syntax errors from the tree

Comments are the grammar's `line_comment` and `multiline_comment` nodes, which never occur inside string or template nodes. Positions use the adapter's own line table on `\n`, with UTF-8 byte columns, as in the TypeScript adapter. The binding rule is the protocol's. A declaration's start is its node's start, which includes its `modifiers` (annotations and keywords) but never the comments before it, so an annotation above `@Test` or `@Composable` binds.

A file is a `syntax` error when its tree has an error node or a missing node, at the line of the first one. The one exception is the grammar's zero-width automatic semicolon. The grammar reports that missing token at the end of valid one-line bodies, such as `object Prices { val base = 1 }`, so it is no error.

### 7. Build, layout, and its own release asset

`languages/kotlin` mirrors `languages/typescript`:

- `src/` holds the adapter;
- `tests/*.test.ts` hold Node tests that call the analysis in process, plus one conformance test that runs the built bundle with the pinned Stele;
- `scripts/build.mts` bundles into `dist/stele-language-kotlin.cjs`, with the `.wasm` loader set to `binary`;
- `grammar/` holds the committed grammar.

Kotlin fixture code is written as strings in tests, or as cases under `cases/kotlin/`, never as `.kt` files below `languages/`.

The release builds a third asset, `stele-language-kotlin-<version>.tgz`. It uses the same `writeArchive` and manifest code as the others, with `package` `@stele/language-kotlin`, the runtime `{ "node": ">=24.0.0" }` from the package's `engines`, and these files:

- `kotlin/stele-language-kotlin.cjs`, executable, for platform `any`;
- `kotlin/stele-language-kotlin.cjs.LEGAL.txt`, esbuild's legal comments, only when the bundle has any (the pinned dependencies have none);
- `kotlin/LICENSE.tree-sitter-kotlin`;
- `kotlin/LICENSE.web-tree-sitter`.

It is built on every host, so the build test covers it on Linux too. `release/asset.ts` already starts a portable adapter with Node, and `conformance/run.ts --asset` already takes several assets. The main asset is unchanged, so core embeds nothing new. A project opts in by unpacking the asset and naming the file:

```json
{
  "languages": {
    "stele-kotlin": { "command": ["node", "tools/stele/stele-language-kotlin.cjs"] }
  }
}
```

The file holds the grammar and the parser runtime. Core's artifact digest for a command inside the project covers the file's content, so a grammar change is a changed input.

A configured project still has to put its Kotlin folders in the scan. Core discovers files in its conventional folders and in target and runner folders, and `app/src/main/kotlin` is in neither, so the `android` target's `paths` (such as `android/**`) bring them in. The adapter then receives `build.gradle.kts` scripts in those folders too. They parse as `.kts`, and a project that does not want them can narrow the adapter with `"extensions": [".kt"]`.

### 8. This repository

`stele.config.json` is unchanged. The adapter's anchors are in TypeScript, which the built-in adapter reads, and no Kotlin file lies in a scan root. `conformance/adapters.json` lists `kotlin` with its build command. `pnpm verify` then builds the bundle, runs its tests, and runs conformance, which needs only Node. The CI jobs and the pre-push hook need no new toolchain.

## What core still needs

These changes are core's, and the parallel `gradle` runner change is where they belong. The adapter keeps to the shared contract, so nothing here changes it:

1. **The selector.** For a title path `[C, m]` in a `gradle` runner's files, the selector is `C.m`, passed as `--tests 'C.m'`. A nested class's title already holds `$`, as in `com.coloc.shop.CheckoutTest$Refunds`. Gradle matches it by binary name, and it must be quoted for the shell or passed without one. A method name with spaces from a backtick-quoted name needs the same care. A `suite` binding (`[C]`) can select the whole class, as `--tests 'C'`, if core wants class-level evidence.
2. **Roles beyond the contract.** The adapter also marks `src/testDebug`, `src/androidTestDebug`, and the Kotlin Multiplatform `…Test` sets as test files. Core's runner `match` patterns decide which runner, if any, runs them.
3. **External Kotlin imports.** Without a rule, every Kotlin execution that imports `kotlin.*` or `androidx.*` depends on the whole repository. The proposed rule, in the shape of the Swift one: an unresolved Kotlin import is external when its specifier starts with a documented prefix. The prefixes are `kotlin.`, `kotlinx.`, `java.`, `javax.`, `jdk.`, `android.`, `androidx.`, `dalvik.`, `com.android.`, `com.google.android.`, `org.junit.`, `junit.`, `org.jetbrains.`, `org.intellij.`, and `org.hamcrest.`. An import is also external when its file is in a Gradle build whose settings file the adapter read. In that build every local package was searched, so what remains is a Gradle-declared library. That build's `settings.gradle(.kts)`, its `build.gradle(.kts)` files, `gradle/libs.versions.toml`, and any `gradle.lockfile` then join the execution's inputs, so a dependency update makes the evidence stale, as `package.json` and the lock file do for npm. Matching group IDs to packages was considered and rejected: `com.squareup.retrofit2` provides `retrofit2`, so groups do not predict packages.
4. **Discovery.** `src/main/kotlin` and `src/test/kotlin` are not conventional roots, so an app declares its Kotlin folders as target `paths` and runner folders until core adds Gradle roots. Core should also skip `build/` and `.gradle/` below a Gradle module. It skips only `.git`, `dist`, and `node_modules` today, and generated Kotlin under `build/generated` would otherwise be scanned.

## Risks / Trade-offs

- **[A community grammar lags Kotlin]** Valid Kotlin the grammar cannot parse becomes a `syntax` file error, and Stele exits with code `2` for the whole command. Context parameters and the one-line forms in Decision 1 are the known cases. → A syntax error is never a silent miss, the same policy as Swift. The grammar is a deliberate pin that `scripts/grammar.mts` moves forward, and `cases/kotlin` plus the unit tests run a corpus of current Kotlin on every change. If gaps prove costly, the PSI adapter of Decision 1 can replace the parser behind the same specification and cases.
- **[A patched grammar]** The pin is a commit plus a patch, so moving the pin can conflict with the patch. → The patch is 23 lines and recorded in `grammar.json`; `scripts/grammar.mts` applies it and runs the grammar's corpus before it builds, and the patch can be dropped once upstream fixes the rule.
- **[A committed binary]** The repository gains 5.7 MB, and every grammar bump adds another copy to its history. → The bumps are rare and recorded with their provenance, and a test pins the file's SHA-256.
- **[Bundle size]** The single file is about 8 MB. → It needs no install step or second file, and its digest covers the grammar. A cold start costs about 0.2 seconds.
- **[Convention-based resolution]** A project that breaks package-equals-directory, or that sets its own source folders, resolves fewer imports. → What stays unresolved widens an execution, which is safe. The rule is stated and tested, and the agreed app conventions follow it.
- **[Package folders over-reach]** A dependency on `com/coloc/shop` takes in its subpackages. → Over-reach only makes evidence stale sooner. It never misses a change.
- **[Recognizing tests by annotation name]** A project's own annotation named `Test` would count. → That name is reserved by convention in JVM code, and the cost is an extra test entry, never a missing one.

## Verification plan

Approved by jensvansteen on 2026-10-26, confirmed in chat.

| Scenario | Level | Evidence ID | Placement | Rationale |
|---|---|---|---|---|
| Describe the Kotlin language | unit | `scn.kotlinadapter.c6987c34b12d.unit` | `languages/kotlin/tests/protocol.test.ts` | The description is what core and the release read; describe is pure, so calling it in process is the lowest convincing level. That the bundle answers the same is covered by the conformance entry. |
| Classify test files by their source sets | unit | `scn.kotlinadapter.22aaec84bacb.unit` | `languages/kotlin/tests/analyze.test.ts` | Roles decide where tests may appear and must match the gradle runner's contract (src/test, src/androidTest); a path rule over in-request content, so in-process analysis proves it. |
| Refuse another protocol version before its fields | unit | `scn.kotlinadapter.2670c9f7ae87.unit` | `languages/kotlin/tests/protocol.test.ts` | The refusal order and exit code come from the request reader and the answer function, which run in process without files. |
| Answer the same bytes whatever the order of the files | unit | `scn.kotlinadapter.e19b3c6b8db9.unit` | `languages/kotlin/tests/protocol.test.ts` | Determinism is a property of the serialized answer; the test serializes two answers exactly as the entry point writes them and compares the bytes. The conformance entry reruns it over the bundle. |
| Name members after their containers | unit | `scn.kotlinadapter.d6288d93f497.unit` | `languages/kotlin/tests/declarations.test.ts` | Parser rules over in-request content; the real grammar runs in process, so a unit test exercises exactly what ships. |
| Start declarations at their annotations | unit | `scn.kotlinadapter.0149be398c8f.unit` | `languages/kotlin/tests/declarations.test.ts` | Covers start lines through @Composable and the binding above them, which Android anchors depend on; parser rule over in-request content. |
| Report test classes and the methods JUnit runs | unit | `scn.kotlinadapter.9490f244a9de.unit` | `languages/kotlin/tests/tests.test.ts` | The title path [fqcn, method] is the contract with core's gradle runner; parser rule over in-request content. |
| Title nested test classes by their binary names | unit | `scn.kotlinadapter.7029bfaf2501.unit` | `languages/kotlin/tests/tests.test.ts` | Guards the $ binary names and package-less classes that the gradle selector relies on; parser rule over in-request content. |
| Ignore annotations in strings and templates | unit | `scn.kotlinadapter.32c63414a72a.unit` | `languages/kotlin/tests/analyze.test.ts` | The literal forms that derail text scanners must be classified by the parser; in-request content, in process. |
| Bind across comments but not across seven blank lines | unit | `scn.kotlinadapter.804e1653ead0.unit` | `languages/kotlin/tests/analyze.test.ts` | The protocol's binding rule over lines and comments; in-request content, in process. |
| Keep byte columns in nested block comments and CRLF files | unit | `scn.kotlinadapter.a32ecc9225fe.unit` | `languages/kotlin/tests/analyze.test.ts` | Columns and line endings are computed by the adapter's line table over the parsed comments; in process over in-request content. |
| Resolve imports to package folders across modules | unit | `scn.kotlinadapter.9f9877aa0ce3.unit` | `languages/kotlin/tests/dependencies.test.ts` | Resolution reads settings.gradle.kts and probes folders; a temporary project on disk with in-process analysis covers it without any outside tool. |
| Resolve a test's package to the code it tests | unit | `scn.kotlinadapter.910bd0a82b64.unit` | `languages/kotlin/tests/dependencies.test.ts` | The same-package rule that keeps Android test executions scoped; temporary project on disk, in process. |
| Read nothing without an import or a test package | unit | `scn.kotlinadapter.33dbbfd1e723.unit` | `languages/kotlin/tests/dependencies.test.ts` | An unneeded settings file must not become an input; temporary project on disk, in process. |
| Analyze unsaved content instead of the file on disk | unit | `scn.kotlinadapter.9edd54fa04e1.unit` | `languages/kotlin/tests/analyze.test.ts` | Needs a file on disk that the request overrides; temporary project, in process. |
| Report a syntax error and analyze the other files | unit | `scn.kotlinadapter.38fa0bf7ae68.unit` | `languages/kotlin/tests/analyze.test.ts` | Grammar error nodes, the automatic-semicolon exception, and per-file errors in one response; in process with the real grammar. |
| Pass the protocol cases and the adapter's own cases | integration | `scn.kotlinadapter.e690d8b1e5e0.integration` | `languages/kotlin/tests/conformance.test.ts` | The risk is the contract with the real pinned Stele and the shipped bundle: its embedded WebAssembly, strict validation, and the reverse-order rerun. |
| Build the Kotlin asset beside the main asset | integration | `scn.kotlinadapter.18db31a7e980.integration` | `release/tests/build.test.ts` | Reproducibility and the self-describing manifest come from the real bundler and the built executable; only two real builds compared byte for byte show them. |
| Prove and publish the Kotlin asset | integration | `scn.kotlinadapter.8db56a41d18e.integration` | `release/tests/build.test.ts` | Proving the unpacked bundle needs the real pinned Stele's conformance run over the built asset. |
| Prove and publish the Kotlin asset | unit | `scn.kotlinadapter.8db56a41d18e.unit` | `release/tests/workflow.test.ts` | A distinct risk the integration test cannot see: that the workflow uploads the Kotlin asset only after proving every asset. Reading the workflow file is pure. |

## Open Questions

- **Embedding later.** Once the adapter has proven itself on the Android app, should it move into the main asset, so core embeds it like `stele-typescript` and projects need no `languages` entry? That needs no adapter change, only a manifest move and a new core pin.
- **Upstreaming the rules.** As #13 notes, the Kotlin rules could become core's "Kotlin" language notes and canonical cases. This change keeps them in `cases/kotlin/`, so it needs no core release.
