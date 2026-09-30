<!-- stele: spec v1 -->
## Purpose

Building, proving, and publishing this repository's language adapters as one reproducible release asset that Stele core can pin by digest and embed.

## ADDED Requirements

### Requirement: Release only from an annotated tag on main that names the version
Verification-ID: req.releaseartifacts.25d134ac84b1

The release version SHALL be the `version` of the root `package.json`, a semantic version. A release SHALL be cut only from an annotated tag named `languages-v<version>` for exactly that version, whose commit is the commit being built and is contained in `main`. Any other tag SHALL be refused with a message naming each problem, before anything is built. A version with a prerelease part SHALL be published as a prerelease.

#### Scenario: Refuse a tag that does not name the version
Verification-ID: scn.releaseartifacts.66e05dbf96a7

- **WHEN** the root `package.json` has the version `0.1.0-rc.1` and the tag is `languages-v0.1.0-rc.2`, or the version is `0.1` and the tag `languages-v0.1`
- **THEN** the release is refused with a message naming the tag and the version, or saying the version is not a semantic version

#### Scenario: Refuse a lightweight tag or a commit off main
Verification-ID: scn.releaseartifacts.800fa6934f10

- **WHEN** the tag `languages-v0.1.0-rc.1` matches the version but is lightweight, or points to a commit that `main` does not contain, or to another commit than the one checked out
- **THEN** the release is refused with a message naming each problem

#### Scenario: Accept an annotated tag on main and mark prereleases
Verification-ID: scn.releaseartifacts.cbe132cb5f43

- **WHEN** an annotated tag `languages-v0.1.0-rc.1` on a commit of `main` matches the version, and another release has the version `0.1.0`
- **THEN** both are accepted, `0.1.0-rc.1` as a prerelease and `0.1.0` as a release

### Requirement: Build one reproducible asset
Verification-ID: req.releaseartifacts.b422e7af9d5f

The build SHALL produce exactly one asset, `stele-languages-<version>.tgz`, a gzip-compressed tar archive whose members are regular files below `package/`, in byte order of their names, with fixed modification times, owners, and permissions and a gzip header without a timestamp, and a file `stele-languages-<version>.tgz.sha256` with the asset's SHA-256 and name. Building the same commit twice with the same toolchains SHALL produce byte-identical assets.

#### Scenario: Write regular files in a fixed order with fixed metadata
Verification-ID: scn.releaseartifacts.0a339c08d744

- **WHEN** the archive is written from the files `package/b.txt`, `package/a/x`, and the executable `package/a/run`, each with another modification time
- **THEN** the archive holds exactly those three regular files in the order `package/a/run`, `package/a/x`, `package/b.txt`, with the same fixed time, owner, and group, mode `0755` for the executable and `0644` otherwise, and its gzip header has no timestamp

#### Scenario: Build the asset twice with identical bytes
Verification-ID: scn.releaseartifacts.613462d6be41

- **WHEN** the release is built twice from the same commit into two directories
- **THEN** both assets are byte-identical, and each `.sha256` file holds the asset's SHA-256 followed by its name

### Requirement: Describe every bundled adapter from its own answers
Verification-ID: req.releaseartifacts.24d0e4baaa42

The asset SHALL hold `package/manifest.json` with `schemaVersion` `1`, `package` `@stele/languages`, the `version`, the 40-hex `buildRevision` of the built commit, `conformedTo`, the version of the pinned `stele-spec` whose conformance cases the release runs, the `protocolVersions` every bundled adapter supports, and one entry per adapter, sorted by name. An entry SHALL have the `name`, `version`, and `languages` (each language's `id` and its own `extensions`) exactly as the adapter's `describe` answer reports them; a `runtime` when the adapter needs one, `{"node": <range>}` from the Node engine its package declares for the TypeScript adapter and none for the Go adapter; and its `files`, each with its path below `package/`, its `platform` (`darwin-amd64`, `darwin-arm64`, `linux-amd64`, or `linux-arm64` for a platform-specific executable, `any` for a platform-independent file), whether it is an `executable` entry point, and its SHA-256. The TypeScript adapter SHALL be the executable `typescript/stele-language-typescript.cjs` for any platform, and the Go adapter the executables `go/stele-language-go-<goos>-<goarch>` for `darwin` and `linux` on `amd64` and `arm64`, built without cgo; license notices SHALL be non-executable files for any platform. The build SHALL refuse adapters that share no protocol version.

#### Scenario: Name each adapter by its describe answer and list its files' platforms and digests
Verification-ID: scn.releaseartifacts.cadbd3cd2863

- **WHEN** the built asset is unpacked
- **THEN** its manifest conformed to the pinned `stele-spec` version and names `stele-go` and `stele-typescript` with the names, versions, and per-language extensions their unpacked executables describe, the TypeScript adapter with the Node runtime its package declares, each Go executable with its own platform and the bundle and notices for any platform, every listed file exists with the listed SHA-256, and no other file but the manifest and the license exists

#### Scenario: Refuse adapters that share no protocol version
Verification-ID: scn.releaseartifacts.922392da7c6f

- **WHEN** one adapter describes the protocol versions `[1]` and another `[2]`
- **THEN** the manifest is not written, and the build names both adapters

### Requirement: Prove the adapters of the asset
Verification-ID: req.releaseartifacts.42205354a05f

The conformance runner SHALL run every adapter of an unpacked asset, the Go adapter from the executable for the host platform, against the pinned Stele's canonical cases and the adapter's own cases, choosing each adapter's executable by the manifest's `platform`, `executable`, and `runtime` fields, never by file names, and fail when any case fails, an adapter of the repository is missing from the asset, or the asset's `conformedTo` is not the installed Stele's version.

#### Scenario: Pass conformance from the unpacked asset
Verification-ID: scn.releaseartifacts.5568c7f7a7c6

- **WHEN** the conformance runner is given the built asset
- **THEN** it runs `stele-go` and `stele-typescript` from the unpacked files, every case passes, and it exits with code `0`

### Requirement: Publish the release from the maintainer's Mac
Verification-ID: req.releaseartifacts.d3aa2ea4140b

A release workflow SHALL run on a pushed `languages-v*` tag on the maintainer's self-hosted Mac without Actions caches, check the tag, build the asset, run conformance over it, and only then publish the asset and its `.sha256` file as a GitHub release of the tag with the repository's own token, as a prerelease for a prerelease version.

#### Scenario: Check, build, and prove before publishing
Verification-ID: scn.releaseartifacts.305c8a1780ac

- **WHEN** the release workflow is read
- **THEN** it runs for `languages-v*` tags on `[self-hosted, stele-mac]` with only `contents: write`, disables every cache, and runs the tag check, the build, and conformance over the asset before `gh release create` uploads the asset and its `.sha256` file
