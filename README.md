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

## License

MIT
