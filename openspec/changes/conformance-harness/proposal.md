## Why

`stele-languages` holds Stele's language adapters, and every adapter has to prove that it implements the language-adapter protocol that core defines (jensvansteen/stele#64). That proof must come from exactly the Stele that defines the protocol, never from core sources copied here, and it must run the same way locally and in CI for every adapter the repository gains.

## What Changes

- Pin the Stele artifact in `stele-artifact.json`: the package version, repository, source commit, and, once one exists, the private release tag, asset, and SHA-256. Install exactly that artifact into an ignored `.stele/` from a local checkout at the pinned commit, a fresh clone of that commit, an already packed tarball, or the release, and refuse anything else.
- Run every adapter listed in `conformance/adapters.json` against the pinned Stele: build it, then `stele language conformance` with its own cases from `cases/<language>/`. A protocol-only adapter checks the harness and the installed Stele before any language adapter exists.
- Run Git without the `GIT_` variables a Git hook exports, as core learned in jensvansteen/stele#53.
- CI on macOS and Linux: package type checks and tests, conformance, and self-verification with the pinned Stele.

## Capabilities

### New Capabilities

- `conformance-harness`: Pinning and installing the Stele artifact, and running every adapter against its conformance cases.

### Modified Capabilities

None.

## Impact

- New repository tooling under `conformance/`, `cases/`, `.github/workflows/ci.yml`; `.stele/` is ignored.
- CI needs a repository secret `STELE_RELEASE_TOKEN` with read-only Contents access to `jensvansteen/stele`, to build the pinned commit or download the pinned release.
