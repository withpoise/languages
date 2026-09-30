# stele-languages

Language adapters for [Stele](https://github.com/jensvansteen/stele): how code is understood. An adapter tells Stele, for a set of files, which declaration each `@implements` names, which test each `@verifies` selects and by which title path, which declarations could carry an anchor, and which files a file depends on. It speaks the versioned **language-adapter protocol** that Stele core defines, and proves it with the conformance cases core ships.

| Adapter | Languages | Status |
|---|---|---|
| [`languages/typescript`](languages/typescript) | TypeScript, JavaScript | parser-based, passes the canonical cases |
| [`languages/go`](languages/go) | Go | the reference adapter, moved out of core: `go/parser`-based, standard library only, passes the canonical cases |
| `languages/ruby` | Ruby | planned |
| `languages/swift` | Swift | planned |

## Conformance

Every adapter must pass core's canonical cases for its languages, byte-deterministically, plus its own cases in `cases/<language>/`:

```bash
pnpm install
pnpm stele:install -- --checkout ../stele   # a Stele checkout at the pinned commit
pnpm conformance
```

`stele-artifact.json` pins the Stele that defines the protocol: a commit now, a private release once one carries the protocol. The installer builds or downloads exactly that artifact into `.stele/` and refuses anything else. `pnpm conformance:self-test` checks the harness and the pinned Stele with an adapter that handles no language.

## Releases

Adapters that need no extra runtime (TypeScript, Go) are pinned and embedded into Stele releases, the way the review renderer is. Adapters that need a language runtime (Ruby, Swift) are distributed separately and named in a project's `stele.config.json`.

A release is one private GitHub release asset, `stele-languages-<version>.tgz`, that Stele core pins by its SHA-256 and embeds. It holds only regular files below `package/`:

| File | What it is |
|---|---|
| `manifest.json` | `schemaVersion` 1, `package` `@stele/languages`, the `version`, the `buildRevision` commit, `conformedTo` (the pinned `stele-spec` version whose cases the release ran), the `protocolVersions` every adapter supports, and per adapter its `name`, `version`, and `languages` (each `id` with its `extensions`) exactly as its own `describe` answers, its `runtime` if it needs one (`{"node": …}` from the TypeScript package's `engines`), and its `files`, each with its `path`, `platform` (`darwin-arm64`, `darwin-amd64`, `linux-arm64`, `linux-amd64`, or `any`), whether it is the `executable` entry point, and its `sha256` |
| `typescript/stele-language-typescript.cjs` | The TypeScript adapter for any platform, run with Node 24, and its bundled license notices in `.LEGAL.txt` |
| `go/stele-language-go-<goos>-<goarch>` | The Go adapter for `darwin` and `linux` on `amd64` and `arm64`, without cgo, and Go's license in `go/LICENSE.golang` |
| `LICENSE` | This repository's license |

The build is reproducible: the same commit, Node, lockfile, and Go produce the same bytes. A consumer picks the file to run by `platform`, `executable`, and `runtime`, never by its name. `pnpm release:build --out <directory>` writes the asset and its `.sha256` file, and `node conformance/run.ts --asset <tgz>` runs every adapter of an asset against the pinned Stele.

To cut a release:

1. In a pull request, set `version` in the root `package.json` to the new version, such as `0.1.0-rc.1`, and merge it into `main`.
2. Tag the merged commit on `main` with an annotated tag named after the version, and push the tag:

   ```bash
   git switch main && git pull --ff-only
   git tag -a languages-v0.1.0-rc.1 -m "stele-languages 0.1.0-rc.1"
   git push origin languages-v0.1.0-rc.1
   ```

3. The release workflow checks the tag, builds the asset, runs conformance over it, and publishes the asset and its `.sha256` file on the maintainer's Mac; a version with a prerelease part, such as `-rc.1`, becomes a prerelease. A tag that is lightweight, off `main`, or names another version is refused and publishes nothing. To retry, fix the cause and re-run the workflow; to replace a tag, delete the tag and any release it made first.
4. Pin the new release in core: its tag, asset name, `assetSha256`, and manifest.

## License

MIT
