## Context

Core embeds the review renderer from a private stele-ui release: `internal/stele/review-ui.pin.json` pins the tag, the asset name, its SHA-256, and a copy of the asset's manifest, and `scripts/review-ui-release.mts` checks that the tag is annotated and points to the manifest's `buildRevision`, that every archive member is a regular file below `package/` without duplicates, that the inventory equals the manifest's files plus a few fixed names, and that every file has its pinned digest. This change produces the same kind of asset for the language adapters, so core's consumer can follow the same model. stele-ui cuts its releases by hand; this repository gets a workflow.

## Goals / Non-Goals

**Goals:** one asset per version, reproducible byte for byte from a commit and its toolchains; a manifest core can pin and check file by file, whose adapter identities come from the adapters themselves; a release that proves the exact bytes it publishes; releases only from reviewed commits on `main`.

**Non-Goals:** the core side (pin file, download, embedding, switching over); Windows builds; signing or provenance attestations; Ruby and Swift adapters, which need a runtime and are distributed separately; publishing to npm.

## Decisions

### 1. The version lives in the root `package.json`

The root `package.json` gains `"version": "0.1.0-rc.1"`. It is the one place a maintainer bumps, in a pull request like any other change; the adapters keep their own versions, which `describe` reports and the manifest records. A separate release manifest file would be a second place to keep in sync with nothing gained.

### 2. The tag check is a pure decision over facts Git reports

`release/tag.ts` decides from the tag name, the version, the tag's object type, the tag's commit, the checked-out commit, and whether `main` contains it; `release/check-tag.ts` gathers those facts with Git, without inherited `GIT_` variables, and exits `1` naming every problem. The workflow first re-fetches the tag by its full ref, since `actions/checkout` may leave an annotated tag lightweight in the clone, and fetches all history so `git merge-base --is-ancestor <commit> origin/main` can answer. Tests exercise the decision, not Git: creating repositories in tests is what jensvansteen/stele#53 warns against. The version must be a semantic version (the `semver.org` grammar); a prerelease part makes a GitHub prerelease.

### 3. A deterministic archive without dependencies

`release/archive.ts` writes POSIX ustar itself: regular files only, no directory entries (core's consumer rejects anything that is not a regular file), sorted by name in byte order, mode `0644` or `0755`, owner and group `0` with empty names, and the fixed modification time 1985-10-26T08:15:00Z (the one npm uses, since some tools reject time `0`). Node's `zlib.gzipSync` at level 9 writes a gzip header without a timestamp; the build also fixes its operating-system byte to `3`, so the header does not depend on the host. A `tar` package or the system `tar` would bring either a dependency or platform differences (BSD and GNU `tar` differ in headers and ordering).

### 4. Reproducible builds

- **TypeScript:** the existing esbuild bundle (`pnpm --filter @stele/language-typescript build`), whose output depends only on the sources and the locked esbuild and TypeScript versions.
- **Go:** `go build -trimpath -buildvcs=false -ldflags="-s -w -buildid="` from `languages/go` with `CGO_ENABLED=0`, `GOOS` and `GOARCH` for each of `darwin` and `linux` on `amd64` and `arm64`, `GOAMD64=v1`, `GOARM64=v8.0`, `GOFLAGS` cleared, and `GOTOOLCHAIN=local`, so no environment setting or automatic toolchain switch changes the bytes.
- **Toolchains:** identical bytes need identical Node, pnpm lockfile, and Go versions; the workflow installs the same ones as CI.

### 5. Identities from `describe`, not constants

After building, the script runs each adapter's `describe`: the bundle with `node`, and the Go executable for the host platform. The manifest's `name`, `version`, and `languages` (each language's `id` with its own `extensions`, exactly as `describe` reports them, never flattened) come from those answers; the build knows only where each adapter's files are, which platform each is for, and which is the entry point. The TypeScript adapter's `runtime` is `{"node": <range>}` from the `engines.node` of `languages/typescript/package.json`, so the range is declared once; the Go adapter needs no runtime and has none. `protocolVersions` is the set every adapter lists, and the build refuses adapters that share none. `conformedTo` is the `version` that `stele-artifact.json` pins, the `stele-spec` whose cases the release workflow runs over the asset. A host that is not one of the four Go platforms cannot describe the Go adapter, and the build says so.

### 6. Asset layout

```
package/LICENSE                                              this repository's MIT license
package/manifest.json
package/go/LICENSE.golang                                    the Go distribution's license, for the linked standard library
package/go/stele-language-go-darwin-amd64
package/go/stele-language-go-darwin-arm64
package/go/stele-language-go-linux-amd64
package/go/stele-language-go-linux-arm64
package/typescript/stele-language-typescript.cjs
package/typescript/stele-language-typescript.cjs.LEGAL.txt  TypeScript's Apache-2.0 notice from the bundle
```

The license notices are part of each adapter's `files`, so they are pinned like the executables: the Go binaries link the standard library, whose BSD license asks binary distributions to reproduce its notice, and the bundle carries TypeScript, whose notice esbuild already extracts. The manifest is `JSON.stringify(manifest, null, 2)` with a trailing newline:

Every file entry has its `platform`, `darwin-amd64`, `darwin-arm64`, `linux-amd64`, or `linux-arm64` for a platform-specific executable and `any` for a platform-independent file, and `executable`, true for an entry point (each Go executable and the TypeScript bundle) and false for a notice. Core selects the file to run by these fields and the adapter's `runtime`, never by parsing names:

```json
{
  "schemaVersion": 1,
  "package": "@stele/languages",
  "version": "0.1.0-rc.1",
  "buildRevision": "<40-hex commit>",
  "conformedTo": "0.1.0-rc.13",
  "protocolVersions": [1],
  "adapters": [
    { "name": "stele-go", "version": "0.1.0",
      "languages": [{ "id": "go", "extensions": [".go"] }],
      "files": [
        { "path": "go/LICENSE.golang", "platform": "any", "executable": false, "sha256": "…" },
        { "path": "go/stele-language-go-darwin-amd64", "platform": "darwin-amd64", "executable": true, "sha256": "…" }, …] },
    { "name": "stele-typescript", "version": "0.1.0", "runtime": { "node": ">=24.0.0" },
      "languages": [{ "id": "javascript", "extensions": [".cjs", ".js", ".jsx", ".mjs"] },
                    { "id": "typescript", "extensions": [".cts", ".mts", ".ts", ".tsx"] }],
      "files": [
        { "path": "typescript/stele-language-typescript.cjs", "platform": "any", "executable": true, "sha256": "…" },
        { "path": "typescript/stele-language-typescript.cjs.LEGAL.txt", "platform": "any", "executable": false, "sha256": "…" }] }
  ]
}
```

`stele-languages-<version>.tgz.sha256` is `<hex>  stele-languages-<version>.tgz\n`, the format `shasum -a 256 -c` reads.

### 7. Conformance over the asset

`node conformance/run.ts --asset <tgz>` unpacks the asset into a temporary directory, checks every file against the manifest, and, for each entry of `conformance/adapters.json`, finds the manifest adapter with a language whose `id` is the entry's language (missing is a failure), and runs the pinned Stele's conformance command with the entry's cases. It starts the executable file whose `platform` is the host's, or else the executable file for `any` platform with `node` when the adapter's `runtime` names Node, the same selection core makes. It refuses an asset whose `conformedTo` is not the installed `stele-spec` version, so the field states what was actually run. The adapters are then proven from the bytes that will be published, not from the working tree.

### 8. The workflow

`.github/workflows/release.yml` runs on `push` of `languages-v*` tags on `[self-hosted, stele-mac]` with `permissions: contents: write` and no Actions caches (`package-manager-cache: false`, `cache: false`, pnpm in `${{ runner.temp }}/setup-pnpm`), using checkout@v7 with full history, pnpm/action-setup@v6, setup-node@v7, and setup-go@v7. Steps: install, re-fetch and check the tag, install the pinned Stele with `STELE_RELEASE_TOKEN` (as CI does), `pnpm release:build --out "$RUNNER_TEMP/release"`, `node conformance/run.ts --asset …`, then `gh release create <tag> <asset> <asset>.sha256 --verify-tag --title <tag>` with `GH_TOKEN: ${{ github.token }}` and `--prerelease` for a prerelease version. A failure at any step publishes nothing, and nothing is cached or reused between runs.

### 9. The release package

`release/` is a private workspace package (`@stele/languages-release`) without dependencies, laid out like `conformance/`: `build.ts` (the command), `archive.ts`, `manifest.ts`, `tag.ts`, `check-tag.ts`, and `tests/`. `stele.config.json` adds `release/**/*.test.ts` to the Node runner. The build test builds twice into temporary directories and shares the result with the manifest and conformance tests; it needs Go and pnpm, which the packages job has, and the conformance test skips when the pinned Stele is not installed, like the adapters' conformance tests.

## Risks / Trade-offs

- [A Go or Node patch release changes the bytes] → Reproducibility is promised for the same toolchains; the workflow runs the same setup as CI, and core pins the asset's digest, not a rebuild.
- [The release depends on the maintainer's Mac being online] → Nothing is published until a run succeeds; re-running the workflow for the same tag rebuilds the same bytes.
- [`GITHUB_TOKEN` can create releases for any tag] → The tag check runs first and refuses anything but an annotated tag on `main` naming the version.
- [Running the whole build in `pnpm test` is slow] → Go's build cache and one shared build per test file keep it to seconds after the first run.

## Verification plan

Approved by jensvansteen on 2026-09-30, confirmed in chat. The scenario "Name each adapter by its describe answer and list its files' platforms and digests" was reworded afterwards for the manifest fields core selects by, and awaits approval again.

| Scenario | Level | Evidence ID | Placement | Rationale |
|---|---|---|---|---|
| Refuse a tag that does not name the version | unit | `scn.releaseartifacts.66e05dbf96a7.unit` | `release/tests/tag.test.ts` | The decision is pure over the tag and the version. |
| Refuse a lightweight tag or a commit off main | unit | `scn.releaseartifacts.800fa6934f10.unit` | `release/tests/tag.test.ts` | Pure over the facts Git reports; creating repositories in tests is what jensvansteen/stele#53 warns against. |
| Accept an annotated tag on main and mark prereleases | unit | `scn.releaseartifacts.cbe132cb5f43.unit` | `release/tests/tag.test.ts` | Pure over the same facts. |
| Write regular files in a fixed order with fixed metadata | unit | `scn.releaseartifacts.0a339c08d744.unit` | `release/tests/archive.test.ts` | The archive writer is pure over file contents; the test reads its headers directly. |
| Build the asset twice with identical bytes | integration | `scn.releaseartifacts.613462d6be41.integration` | `release/tests/build.test.ts` | The risk is the real toolchains, esbuild and Go cross-compilation, which only a real build exercises. |
| Name each adapter by its describe answer and list its files' platforms and digests | integration | `scn.releaseartifacts.cadbd3cd2863.integration` | `release/tests/build.test.ts` | Needs the built adapters to answer `describe` and the real archive to unpack. |
| Refuse adapters that share no protocol version | unit | `scn.releaseartifacts.922392da7c6f.unit` | `release/tests/manifest.test.ts` | Manifest assembly is pure over describe answers and digests. |
| Pass conformance from the unpacked asset | integration | `scn.releaseartifacts.5568c7f7a7c6.integration` | `release/tests/build.test.ts` | The risk is the pinned Stele running the published bytes; only running it proves that. |
| Check, build, and prove before publishing | unit | `scn.releaseartifacts.305c8a1780ac.unit` | `release/tests/workflow.test.ts` | A run is only observable by pushing a tag, which only the maintainer does; the test pins the workflow's trigger, runner, permissions, caches, and step order statically. |
