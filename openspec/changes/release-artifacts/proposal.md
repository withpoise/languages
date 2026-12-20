## Why

Stele core will embed the first-party language adapters (TypeScript and Go) instead of its built-in scanners, the way it embeds the review renderer from a pinned private release of stele-ui. Core needs one artifact per version of this repository that it can pin by digest: every adapter built, described, and proven, with a manifest core can check file by file. Nothing in this repository produces such an artifact yet.

## What Changes

- The release version lives in one place, the root `package.json`. A release is cut by pushing an annotated tag `languages-v<version>` that points to a commit on `main`; any other tag, a lightweight tag, or a commit off `main` is refused before anything is built.
- A build script produces one reproducible asset, `stele-languages-<version>.tgz`: the TypeScript bundle, the Go adapter for darwin and linux on arm64 and amd64, the license notices they need, and `package/manifest.json`, which names each adapter, its languages, and its extensions from the adapter's own `describe` answer and lists every file with its SHA-256. A `.sha256` file names the asset's digest.
- The conformance runner can run every adapter of an unpacked asset, so a release proves what it ships.
- A release workflow on GitHub-hosted macOS 26 checks the tag, builds, runs conformance over the asset, and publishes the asset and its checksum as a GitHub release, a prerelease for a prerelease version.
- README and AGENTS.md say how to cut a release.

## Capabilities

### New Capabilities

- `release-artifacts`: Building, proving, and publishing the adapters as one pinned release asset.

### Modified Capabilities

None.

## Impact

- New workspace package `release/` (`@stele/languages-release`, private, no dependencies) with the build, the tag check, and their tests; `stele.config.json` runs its tests with Node.
- `conformance/run.ts` gains `--asset <tgz>`.
- New workflow `.github/workflows/release.yml`, with `contents: write` and `GITHUB_TOKEN` only for publishing; it reads `STELE_RELEASE_TOKEN` to install the pinned Stele, like CI.
- Root `package.json` gains `version` and a `release:build` script. No change to core.
