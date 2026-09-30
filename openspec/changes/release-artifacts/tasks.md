## 1. Version and tag

- [x] 1.1 Add `version` to the root `package.json` and the `release/` workspace package, and verify `pnpm typecheck` and `pnpm test` include it.
- [x] 1.2 Decide the tag in `release/tag.ts` and gather Git's facts in `release/check-tag.ts`; verify with the tag unit tests.

## 2. Asset

- [x] 2.1 Write the deterministic ustar and gzip archive in `release/archive.ts`; verify with the archive unit test.
- [x] 2.2 Assemble the manifest from describe answers and digests in `release/manifest.ts`; verify with the manifest unit test.
- [x] 2.3 Build the TypeScript bundle and the four Go executables, describe them, and write the asset and its `.sha256` in `release/build.ts`; verify with the reproducibility and manifest integration tests.

## 3. Proof and publishing

- [x] 3.1 Add `--asset` to `conformance/run.ts`; verify with the conformance-from-asset integration test and a manual `pnpm release:build` plus `node conformance/run.ts --asset`.
- [x] 3.2 Add `.github/workflows/release.yml`; verify with the workflow unit test.
- [x] 3.3 Document how to cut a release in README.md and AGENTS.md.

## 4. Traceability

- [x] 4.1 Anchor every requirement and planned evidence entry, add `release/**/*.test.ts` to the Node runner, and check with `pnpm stele verify --change release-artifacts`, which reports the unapproved plan until the maintainer approves it.
