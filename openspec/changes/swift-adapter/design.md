## Context

Protocol version 1 is frozen, and core's reference (`docs/reference/language-adapters.md` at the pinned `stele-spec` 0.1.0-rc.14) has language notes only for Go and TypeScript. The pinned Stele therefore ships protocol cases but no Swift cases. This change states the Swift rules in its specification and in `cases/swift/`, the way core's canonical cases state the rules for the other two languages.

Four facts about core shape the approach:

- **Embedding.** Core embeds every adapter that its pinned `stele-languages` manifest lists (`builtInLanguageAdapters`). Both core's reference and this README say that adapters which need a toolchain are distributed separately and named in `languages` in `stele.config.json`.
- **Running tests.** `stele test` runs only Go and Node, Vitest, Jest, and Playwright tests. It composes runner selectors itself from title paths, and protocol version 1 has no operation for running tests.
- **Discovery.** Core scans only its conventional folders, target folders, and runner folders. Of the folders below them, it skips only `.git`, `dist`, and `node_modules`.
- **Unresolved imports.** An unresolved import of a language other than Go, TypeScript, or JavaScript makes an execution depend on the whole repository.

## Goals / Non-Goals

**Goals:**

- Read Swift with Apple's own parser, so code is never mistaken for a comment.
- Report the declarations an app carries anchors on: types, extensions, functions, initializers, properties, SwiftUI views, and members with property wrappers.
- Report the tests of Swift Testing and XCTest with title paths from which a runner can compose `swift test --filter` and `xcodebuild -only-testing:` selectors.
- Resolve SwiftPM modules to folders.
- Ship one native executable per macOS architecture that needs no toolchain to run.

**Non-Goals:**

- **Running tests.** That is core's `stele test`; see "What core still needs".
- **Xcode project membership.** Reading `.xcodeproj` target membership and local packages referenced only by an Xcode project. These imports resolve to nothing in this version.
- **Base classes in another file.** Recognizing an `XCTestCase` subclass whose base class is declared in another file.
- **Local functions.** Declarations inside function bodies (unlike the TypeScript rule for nested functions).
- **Linux release binaries.** Anchor scanning works on Linux when built there; see Decision 9.
- **Upstreaming the rules.** Moving the Swift rules into core's reference and canonical cases; see Open Questions.

## Decisions

### 1. One Swift executable on SwiftSyntax

The adapter is one SwiftPM executable, `stele-language-swift`. It reads the request, parses each file with `SwiftParser` from swift-syntax `603.0.2`, the release that matches Swift 6.3, and writes the response. swift-syntax is pinned exactly in `Package.swift` and `Package.resolved` and is its only dependency, using the `SwiftSyntax`, `SwiftParser`, and `SwiftParserDiagnostics` products.

Alternatives considered:

- **Line-based or regex scanning.** Rejected. The protocol needs more than lines: extensions qualify members, `#if` branches nest, attributes decide where a declaration starts, and strings can hold `//`. Multi-line, raw, and regex literals are exactly where core's old TypeScript lexer failed (jensvansteen/stele#65).
- **A Node adapter with a small Swift helper that dumps syntax facts.** This would reuse the TypeScript adapter's protocol code and keep the anchors in TypeScript. Rejected because the helper would still do all the Swift-specific work. The rest would add a Node runtime and a second process to every request, and the `@implements` anchors would sit on forwarding code instead of the code that implements the rule. This is the same choice the Go adapter made: one native executable in its own language.
- **`swiftc -dump-parse`, SourceKit, or tree-sitter-swift.** Rejected. The first two have no stable output and need a toolchain at run time. tree-sitter-swift is a community grammar that lags the language. SwiftSyntax is the compiler's own parser, with exact positions, error recovery, and diagnostics.

### 2. No Foundation; a strict JSON reader and writer of its own

The executable imports only SwiftSyntax and the C library (`Darwin` or `Glibc`).

- **Reading.** A small JSON reader preserves the distinctions the strict request rules need. It tells integers from floats and booleans, sees unknown and duplicate fields, and checks `protocolVersion` before any other field.
- **Writing.** The writer emits fields in the protocol's order and escapes strings one fixed way, so output bytes never depend on dictionary order or the Foundation version.
- **Files.** Files are read as bytes. Invalid UTF-8 is a `syntax` error, never a silent replacement.

Leaving Foundation out also keeps a statically linked Linux build small.

### 3. Comments and positions from the syntax tree

Comments come from the trivia of the parsed tree's tokens, so string, multi-line string, raw string, and regular-expression literals can never open a comment. Positions come from the adapter's own line table on `\n` (a `\r` before it belongs to the line ending), with columns in UTF-8 bytes. SwiftSyntax already counts in UTF-8 bytes, so no conversion is needed. The binding rule is the protocol's: a line with only comments is skipped, more than six blank lines end the search, and the first declaration or test starting on the binding line wins. A declaration's `line` is the line of its first attribute or modifier, never its leading trivia, so an annotation above `@MainActor`, `@State`, or `@Test` binds.

### 4. The Swift rules

The specification states the rules. These are the reasons for them:

- **Role.** Folders named `Tests` and `…Tests` cover SwiftPM's `Tests/<Target>` and Xcode's `<App>Tests` and `<App>UITests` targets. A `…Tests.swift` name covers test files kept beside code. Folder `Testing` and names like `CartTesting.swift` stay code. The rule needs only the path, as the protocol requires.
- **Kinds.** The protocol's kinds are fixed. `struct` maps to `type`, as Go's struct types do. `actor` maps to `class`, as a reference type. An extension maps to `namespace`, a named container that adds members to a type declared elsewhere, so an annotation above `extension Cart: Codable` has something to bind to. Initializers and subscripts are reported because Swift code often keeps behavior in them, such as a failable `init` that parses. The TypeScript rule leaves out constructors.
- **Exported.** Exported means the declaration's effective access is `public` or `open`, so an app target, where everything is `internal`, reports nothing as exported. `package` access is not exported.
- **Test titles.** A title is the name a runner selects by, never the display name. Swift Testing identifies a test as `Module.Suite/sumsPrices()` and XCTest as `Module.Class/testAddsItem`. A parameterized `@Test(arguments:)` stays exact because both runners select it as a whole.
- **XCTest inheritance.** The parser sees only one file, and an analysis must not depend on which other files share the request. The language server sends only changed files. So a subclass counts only through bases declared in the same file.

### 5. Dependencies from Package.swift, read but never run

`Package.swift` is Swift, so the adapter parses it with the same parser and collects the literal target declarations wherever they appear, including in arrays bound to variables. It never runs `swift package dump-package`. That command compiles and runs the manifest, takes seconds, needs a toolchain, and can touch the network. The nearest manifest from a file's folder up to the root wins, and the local packages that manifest names with `.package(path:)` are followed one level deep. A module resolves to its folder. Core then includes that folder's whole tree, which is the right reach for Swift: a module's files see each other without imports. A manifest is read once per request, and only when an analyzed file has an import. Every manifest read is an input.

### 6. Build and layout

`languages/swift` holds:

- `Package.swift` (tools version 6.0, macOS 13 or later);
- `Sources/SteleSwift`, a library with the protocol and the analysis;
- `Sources/stele-language-swift`, the entry point;
- `Tests/SteleSwiftTests`, Swift Testing unit tests;
- `tests/*.test.ts`, Node tests that run the built executable;
- a `package.json` whose scripts are these:
  - `build`: `swift build -c release --scratch-path dist/build` and a copy to `dist/stele-language-swift`;
  - `test`: `swift test` and `node --test`;
  - `typecheck`: `tsc` for the Node tests.

The scratch path sits below `dist`, which core skips, so the pinned Stele never scans SwiftSyntax's thousands of checked-out sources. A `.build` folder would be scanned. Fixture Swift code is written as string literals in tests, or as cases under `cases/swift/`, never as `.swift` files below `languages/`.

Host builds keep `dist/build`. Release builds use a separate `dist/build-<triple>` per target so an overlapping build cannot overwrite the executable before packaging. The release test checks each packaged executable’s architecture with `lipo -archs`.

For releases, `release/build.ts` builds each architecture with `--triple arm64-apple-macosx13.0` and `--triple x86_64-apple-macosx13.0`. It passes `-Xswiftc -file-prefix-map=<package>=.` and strips the executables, so no host path ends up in them. SwiftSyntax is linked statically. The Swift runtime is part of macOS 13 and later, so the executable needs nothing else.

### 7. Its own release asset, never embedded

Swift is added to the release as a second asset, `stele-language-swift-<version>.tgz`, with its own `.sha256` file. It is built from the same tag, in the same archive format, by the same `writeArchive` and manifest code, and it has its own `package` name. The main asset and its manifest stay exactly as core pins them, so no core change and no new pin is needed, and core never embeds Swift. A project opts in:

```json
{
  "languages": {
    "stele-swift": { "command": ["stele-language-swift"] }
  }
}
```

The executable is unpacked from the asset onto `PATH`, or the command names it by a path inside the project. Core identifies an adapter outside the project by name and version, and one inside it by the executable's SHA-256.

`conformance/run.ts --asset` accepts the Swift asset as a second `--asset`. The rule "an adapter of the repository is missing from the asset" applies to the union of the given assets.

Alternative considered: one asset, with a manifest field that tells core not to embed Swift. Rejected because it needs a core change and a new manifest field. A separate asset needs neither.

**Wording.** The `release-artifacts` requirement "Build one reproducible asset" says the build produces *exactly one* asset. That change is complete but not archived, so `openspec/specs/` has no `release-artifacts` capability this change could modify. This change states the second asset in `swift-adapter`. See Open Questions.

### 8. This repository reads its own Swift through the adapter

`stele.config.json` gains `"languages": {"stele-swift": {"command": ["languages/swift/dist/stele-language-swift"]}}`. That lets the pinned Stele read the `@implements` anchors in the adapter's Swift sources, which is the only way they can be read: core has no Swift reader. Every `stele` command here then needs the built executable:

- `pnpm verify` builds it, in `pnpm test` and `pnpm conformance`, before `stele check --all`;
- the CI `self-verify` job gains a build step;
- without a build, Stele exits with code `2` and names the adapter's command.

Evidence lives in Node tests (`languages/swift/tests/*.test.ts`), which the existing `node` runner entry for `languages/**/*.test.ts` runs. They start the built executable exactly as Stele does: one request on standard input, the response on standard output. The pinned Stele cannot run Swift tests, so the Swift unit tests in `Tests/` carry no anchors. They cover the internals, such as the JSON reader, the line table, and the access-level rules, and run in `pnpm test`.

### 9. Linux

Only the parse step touches the platform, and SwiftSyntax, the C library, and the adapter's own code all build with the Linux Swift toolchain. So anchor scanning works on Linux when the adapter is built there with `swift build`. The Linux CI jobs after a merge build and test it on GitHub's Ubuntu image, which ships a Swift toolchain. The setup step is pinned to Swift 6.3 if the image has a different version. Releases ship only darwin executables. Linux release binaries would need the Static Linux SDK (`swift build --swift-sdk <arch>-swift-linux-musl`) on the maintainer's Mac. That can be added later without changing the specification's other rules, but the release requirement would then list the extra executables.

## What core still needs (jensvansteen/stele#68)

These changes are core's, outside this repository. They are listed so the next plan starts from them:

1. **Swift runners in `stele test`.** Two new runner kinds:
   - `swift`: `swift test --package-path <package> --filter '<pattern>'`, batched per package, which is the nearest `Package.swift`.
   - `xcodebuild`: `xcodebuild test -scheme … -destination … -only-testing:<target>/<suite>/<test>`, batched per scheme and destination.

   The selector is the test target followed by the title path joined with `/`. Examples: `CartTests/TotalsTests/sumsPrices()` for Swift Testing and `CartTests/CartTests/testAddsItem` for XCTest. The target comes from the SwiftPM folder `Tests/<target>` or from a runner field. Results come from `--xunit-output` or Swift Testing's event stream for `swift`, and from `xcrun xcresulttool get test-results tests` on the `-resultBundlePath` bundle for `xcodebuild`. Skipped results become `test-skipped`, and XCUITest screen recordings become attachments.
2. **Discovery.** `Sources`, `Tests`, and Xcode target folders are not conventional roots. Until core adds Swift roots, an app declares them as target `paths`. Core should also skip `.build`, `.swiftpm`, and `DerivedData`; it skips only `.git`, `dist`, and `node_modules` today.
3. **External Swift imports.** A rule for which unresolved Swift imports are external, such as the Apple SDK modules (`Foundation`, `SwiftUI`, `XCTest`, `Testing`, and so on) and packages that `Package.resolved` names. Without it, every Swift execution depends on the whole repository.

## Risks / Trade-offs

- **[Build cost]** SwiftSyntax takes about two minutes to build in release mode, and the first build needs network access → the scratch path is kept between local runs. CI on the Mac keeps it as well. `Package.resolved` pins the exact revision.
- **[Reproducibility]** Swift builds are less proven to be reproducible than Go builds → the build test compares two builds byte for byte, as it already does for the main asset. If Mach-O UUIDs or embedded paths differ, the build fixes them with linker and prefix-map flags before release, never by excluding the file from the comparison.
- **[A broken adapter blocks this repository's own checks]** With the self-hosting configuration, a crashing adapter makes every `stele` command here exit with code `2` → conformance runs before `stele check` in `pnpm verify`, so the failing case is named first.
- **[Evidence levels]** The anchored tests drive the built executable, so most entries are `e2e` where the other adapters have `unit` → this is the lowest level the pinned Stele can run (Decision 8). If core later runs Swift tests, the evidence can move into Swift unit tests in a follow-up, with new approvals.
- **[Toolchain drift]** Swift 6.4 syntax may not parse with swift-syntax 603 → a syntax error is a file error, never a silent miss. Updating swift-syntax is a deliberate pin change.
- **[Folder-based roles]** A code file inside a `…Tests` folder becomes a test file, so its anchors bind only to tests → this matches SwiftPM and Xcode conventions, and the rule is stated and tested.

## Verification plan

Proposed, awaiting approval.

| Scenario | Level | Evidence ID | Placement | Rationale |
|---|---|---|---|---|
| Describe the Swift language | e2e | `scn.swiftadapter.e47ea3df184e.e2e` | `languages/swift/tests/protocol.test.ts` | The description is what core and the release read from the executable; only the built executable answering on standard input shows it, and the pinned Stele cannot run a lower-level Swift test. |
| Classify test files by their folders and names | e2e | `scn.swiftadapter.b64cda26c2fd.e2e` | `languages/swift/tests/analyze.test.ts` | Roles decide where tests may appear; the request carries the files as `content`, so the built executable is the only moving part, and it is the lowest level Stele can run. |
| Refuse another protocol version before its fields | e2e | `scn.swiftadapter.533437eedc96.e2e` | `languages/swift/tests/protocol.test.ts` | Refusals are exit codes and error responses of the process itself, which only running the executable observes. |
| Answer the same bytes whatever the order of the files | e2e | `scn.swiftadapter.a7d326807fbf.e2e` | `languages/swift/tests/protocol.test.ts` | Byte determinism is a property of the written output, so the test compares two runs of the executable byte for byte. |
| Name members after their type and extension | e2e | `scn.swiftadapter.dab51fa84500.e2e` | `languages/swift/tests/analyze.test.ts` | Parser rules over in-request content; the lowest level Stele can run is the built executable. |
| Report SwiftUI views and property-wrapper members from their attributes | e2e | `scn.swiftadapter.f871f0ca2923.e2e` | `languages/swift/tests/analyze.test.ts` | Covers the start line through attributes and the binding above them, which an app's anchors depend on; same level as the other parser rules. |
| Report declarations of every conditional-compilation branch | e2e | `scn.swiftadapter.0be271d5917d.e2e` | `languages/swift/tests/analyze.test.ts` | Parser rule over in-request content. |
| Report Swift Testing suites, nested suites, and global tests | e2e | `scn.swiftadapter.2fe4a7087ece.e2e` | `languages/swift/tests/analyze.test.ts` | Title paths are what a runner will select by; parser rule over in-request content. |
| Report tests that an extension adds to a suite | e2e | `scn.swiftadapter.d6732da48881.e2e` | `languages/swift/tests/analyze.test.ts` | Parser rule over in-request content. |
| Report only the methods XCTest runs | e2e | `scn.swiftadapter.5bf98103b618.e2e` | `languages/swift/tests/analyze.test.ts` | Guards against reporting helpers or parameterized methods that XCTest never runs; parser rule over in-request content. |
| Recognize a subclass of a suite declared in the same file | e2e | `scn.swiftadapter.96d350bd9620.e2e` | `languages/swift/tests/analyze.test.ts` | Proves the same-file limit both ways; parser rule over in-request content. |
| Ignore annotations in strings and regular expressions | e2e | `scn.swiftadapter.db6e8940e79e.e2e` | `languages/swift/tests/analyze.test.ts` | The derailing literal forms are text the parser must classify; in-request content, built executable. |
| Bind across comments but not across seven blank lines | e2e | `scn.swiftadapter.0d1ba72f4331.e2e` | `languages/swift/tests/analyze.test.ts` | The binding rule over lines and comments; in-request content, built executable. |
| Keep byte columns in block comments and CRLF files | e2e | `scn.swiftadapter.6f0496b08569.e2e` | `languages/swift/tests/analyze.test.ts` | Columns and line endings are output bytes, so they are checked on the executable's actual output. |
| Resolve module imports to target folders | e2e | `scn.swiftadapter.1788b35cdf91.e2e` | `languages/swift/tests/dependencies.test.ts` | Resolution reads manifests and probes folders in a temporary project on disk, through the executable as Stele runs it. |
| Resolve nothing and read nothing without a manifest or an import | e2e | `scn.swiftadapter.eadfedba5cfd.e2e` | `languages/swift/tests/dependencies.test.ts` | Unread manifests must not become inputs; temporary project on disk, built executable. |
| Analyze unsaved content instead of the file on disk | e2e | `scn.swiftadapter.ca3b9efbe389.e2e` | `languages/swift/tests/analyze.test.ts` | Needs a file on disk that the request overrides; temporary project, built executable. |
| Report a syntax error and analyze the other files | e2e | `scn.swiftadapter.c9899363d09c.e2e` | `languages/swift/tests/analyze.test.ts` | Parser diagnostics and per-file errors in one response; built executable. |
| Pass the protocol cases and the adapter's own cases | integration | `scn.swiftadapter.4a5d1dcab66a.integration` | `languages/swift/tests/conformance.test.ts` | The risk is the contract with the real pinned Stele: its protocol cases, its strict validation, and its determinism rerun over the built executable. |
| Build the Swift asset beside the main asset | integration | `scn.swiftadapter.50a61b391188.integration` | `release/tests/build.test.ts` | Reproducibility and per-architecture executables come from the real Swift toolchain; only two real builds compared byte for byte show them. |
| Prove and publish both assets | integration | `scn.swiftadapter.0e8ea8ba994e.integration` | `release/tests/build.test.ts` | Proving the unpacked Swift executable needs the real pinned Stele's conformance run over the built asset. |
| Prove and publish both assets | unit | `scn.swiftadapter.0e8ea8ba994e.unit` | `release/tests/workflow.test.ts` | A distinct risk the integration test cannot see: that the workflow uploads both assets only after proving them. Reading the workflow file is pure. |

## Open Questions

- **The `release-artifacts` wording.** Should the four completed changes be archived first, so that this change can carry a `MODIFIED` delta for "Build one reproducible asset" and "Prove the adapters of the asset"? Otherwise the second asset stays stated only in `swift-adapter` (Decision 7). Either way, the specifications, approach, and tasks of this change stay the same.
- **Upstreaming the Swift rules.** Should they later become core's "Swift" language notes and canonical cases, as #13 plans for Kotlin? This change keeps them in `cases/swift/` so that it needs no core release.
