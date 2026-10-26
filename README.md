# stele-languages

Language adapters for [Stele](https://github.com/jensvansteen/stele): how code is understood. An adapter tells Stele, for a set of files, which declaration each `@implements` names, which test each `@verifies` selects and by which title path, which declarations could carry an anchor, and which files a file depends on. It speaks the versioned **language-adapter protocol** that Stele core defines, and proves it with the conformance cases core ships.

| Adapter | Languages | Status |
|---|---|---|
| [`languages/typescript`](languages/typescript) | TypeScript, JavaScript | parser-based, passes the canonical cases |
| [`languages/go`](languages/go) | Go | the reference adapter, moved out of core: `go/parser`-based, standard library only, passes the canonical cases |
| [`languages/swift`](languages/swift) | Swift | SwiftSyntax-based, passes the protocol cases and its own Swift cases; distributed separately, not embedded in core |
| [`languages/kotlin`](languages/kotlin) | Kotlin | tree-sitter-based (WebAssembly, one Node file), passes the protocol cases and its own Kotlin cases; distributed separately, not embedded in core |
| `languages/ruby` | Ruby | planned |

## Conformance

Every adapter must pass core's canonical cases for its languages, byte-deterministically, plus its own cases in `cases/<language>/`:

```bash
pnpm install
pnpm stele:install -- --checkout ../stele   # a Stele checkout at the pinned commit
pnpm conformance
```

`stele-artifact.json` pins the Stele that defines the protocol: a commit now, a private release once one carries the protocol. The installer builds or downloads exactly that artifact into `.stele/` and refuses anything else. `pnpm conformance:self-test` checks the harness and the pinned Stele with an adapter that handles no language.

## Releases

Adapters that need no extra toolchain to build (TypeScript, Go) are pinned and embedded into Stele releases, the way the review renderer is. Adapters that need a language toolchain to build (Swift, and later Ruby), and adapters still proving themselves (Kotlin), are distributed separately and named in a project's `stele.config.json`.

A release has three private GitHub release assets. `stele-languages-<version>.tgz` is the asset that Stele core pins by its SHA-256 and embeds. It holds only regular files below `package/`:

| File | What it is |
|---|---|
| `manifest.json` | `schemaVersion` 1, `package` `@stele/languages`, the `version`, the `buildRevision` commit, `conformedTo` (the pinned `stele-spec` version whose cases the release ran), the `protocolVersions` every adapter supports, and per adapter its `name`, `version`, and `languages` (each `id` with its `extensions`) exactly as its own `describe` answers, its `runtime` if it needs one (`{"node": …}` from the TypeScript package's `engines`), and its `files`, each with its `path`, `platform` (`darwin-arm64`, `darwin-amd64`, `linux-arm64`, `linux-amd64`, or `any`), whether it is the `executable` entry point, and its `sha256` |
| `typescript/stele-language-typescript.cjs` | The TypeScript adapter for any platform, run with Node 24, and its bundled license notices in `.LEGAL.txt` |
| `go/stele-language-go-<goos>-<goarch>` | The Go adapter for `darwin` and `linux` on `amd64` and `arm64`, without cgo, and Go's license in `go/LICENSE.golang` |
| `LICENSE` | This repository's license |

`stele-language-swift-<version>.tgz` holds the Swift adapter, which core never embeds. It has the same format, with `package` `@stele/language-swift` in its manifest, and it holds these files:

| File | What it is |
|---|---|
| `manifest.json` | The manifest, listing only `stele-swift` |
| `swift/stele-language-swift-darwin-<arch>` | The Swift adapter for macOS 13 or later on `arm64` and `amd64`. It needs no Swift toolchain to run |
| `swift/LICENSE.swift-syntax` | SwiftSyntax's license, which the executables link statically |
| `LICENSE` | This repository's license |

A project opts in by naming the executable in its `stele.config.json`, from `PATH` or by a path inside the project:

```json
{ "languages": { "stele-swift": { "command": ["stele-language-swift"] } } }
```

`stele-language-kotlin-<version>.tgz` holds the Kotlin adapter, which core never embeds either. It has the same format, with `package` `@stele/language-kotlin` and the `runtime` `{"node": …}` from the Kotlin package's `engines`, and it holds these files:

| File | What it is |
|---|---|
| `manifest.json` | The manifest, listing only `stele-kotlin` |
| `kotlin/stele-language-kotlin.cjs` | The Kotlin adapter for any platform, run with Node 24. It embeds the tree-sitter parser runtime and the Kotlin grammar as WebAssembly and reads no other file |
| `kotlin/LICENSE.tree-sitter-kotlin`, `kotlin/LICENSE.web-tree-sitter` | The licenses of the grammar and the parser runtime it embeds |
| `LICENSE` | This repository's license |

A project unpacks the file into its repository, names it in its `stele.config.json`, and puts its Kotlin folders in a target's `paths`, since `src/main/kotlin` is not one of Stele's conventional folders. `extensions` keeps `build.gradle.kts` scripts out when the project does not anchor them:

```json
{
  "languages": {
    "stele-kotlin": { "command": ["node", "tools/stele/stele-language-kotlin.cjs"], "extensions": [".kt"] }
  },
  "targets": [{ "name": "android", "paths": ["android/**"] }]
}
```

The adapter treats files below `src/test/`, `src/androidTest/`, their variants (`src/testDebug/`), and Kotlin Multiplatform `src/<x>Test/` as test files. It titles a JUnit test `[<fully qualified class>, <method>]`, and resolves imports to package folders in the source roots of the modules `settings.gradle(.kts)` includes. See `openspec/changes/kotlin-adapter` for the rules and for what core's `gradle` runner needs. Its grammar is a committed WebAssembly build of a pinned `fwcd/tree-sitter-kotlin` commit with one patch, recorded in `languages/kotlin/grammar/grammar.json`; `pnpm --filter @stele/language-kotlin grammar` rebuilds it.

The build is reproducible: the same commit, Node, lockfile, Go, and Swift produce the same bytes. The Kotlin asset is built on every host; the Swift asset is built only on macOS. A consumer picks the file to run by `platform`, `executable`, and `runtime`, never by its name. `pnpm release:build --out <directory>` writes the assets and their `.sha256` files, and `node conformance/run.ts --asset <tgz> --asset <tgz>` runs every adapter of the assets against the pinned Stele.

To cut a release:

1. In a pull request, set `version` in the root `package.json` to the new version, such as `0.1.0-rc.1`, and merge it into `main`.
2. Tag the merged commit on `main` with an annotated tag named after the version, and push the tag:

   ```bash
   git switch main && git pull --ff-only
   git tag -a languages-v0.1.0-rc.1 -m "stele-languages 0.1.0-rc.1"
   git push origin languages-v0.1.0-rc.1
   ```

3. The release workflow checks the tag, builds both assets, runs conformance over them, and publishes them and their `.sha256` files on the maintainer's Mac; a version with a prerelease part, such as `-rc.1`, becomes a prerelease. A tag that is lightweight, off `main`, or names another version is refused and publishes nothing. To retry, fix the cause and re-run the workflow; to replace a tag, delete the tag and any release it made first.
4. Pin the new release in core: its tag, asset name, `assetSha256`, and manifest. Core pins only `stele-languages-<version>.tgz`.

## License

MIT
