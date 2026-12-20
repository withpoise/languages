# stele-languages

Stele's language adapters: how code is understood. Each adapter is an executable that speaks the language-adapter protocol that Stele core defines (`docs/reference/language-adapters.md` in core, shipped as `fixtures/language-adapter/v1/` in the `stele-spec` package).

## Layout

| Path | Owns |
|---|---|
| `languages/<name>/` | One adapter per language, in its own toolchain, producing one executable |
| `conformance/` | The pinned-Stele installer, the harness that runs every adapter against core's cases, and `adapters.json` |
| `cases/<language>/` | Each adapter's own conformance cases, in core's case format, outside every scan root |
| `stele-artifact.json` | The Stele release or commit this repository proves its adapters against |
| `openspec/`, `stele.config.json` | Plans and self-verification |

## Boundaries

- **Contracts, not code, cross the boundary.** Never import or copy Stele core sources. The protocol, its canonical cases, and `stele language conformance` come from the artifact `stele-artifact.json` pins, installed into `.stele/` with `pnpm stele:install`.
- **Adapters report facts; core decides.** An adapter reports declarations, tests, annotations, and dependencies exactly as the protocol defines them. It never parses Verification-IDs, decides statuses, or builds runner selectors.
- **Every adapter passes the canonical cases** of its languages, byte-deterministically, and adds its own cases for what the canonical ones do not cover. Never edit a canonical case here; propose it in core.
- **Keep fixture projects out of scan roots.** Adapter cases live under `cases/`, never under `languages/`, so their example anchors never reach Stele's own verification.

## Working here

- Node 24 and pnpm; each language adds its toolchain (Go 1.24, Swift 6.3 with Xcode 26 on macOS, Ruby 3.3+ with Prism). A Go adapter is a workspace package whose `package.json` runs `go test ./...` as `test` and `go vet ./...` as `typecheck`, and stays free of module requirements.
- Never put a `.go`, `.swift`, `.kt`, or `.kts` fixture file under `languages/`: the pinned Stele scans it for anchors, so a fixture's annotations would dangle and a file that does not parse would fail the scan. Write sources as strings in the tests, or add a case under `cases/<language>/`.
- The Swift adapter (`languages/swift`) is a SwiftPM package on swift-syntax, pinned exactly in `Package.swift` and `Package.resolved`, built into `dist/` so its checkouts never reach a scan root. `stele.config.json` names its built executable, so this repository's own Swift anchors are read by it: every `stele` command here needs `pnpm --filter @stele/language-swift build` first, which `pnpm verify` runs. Its evidence lives in Node tests that run the built executable, because the pinned Stele does not run Swift tests; the Swift unit tests in `Tests/` carry no anchors.
- The Kotlin adapter (`languages/kotlin`) is TypeScript on `web-tree-sitter`, bundled with both WebAssembly files into one `dist/stele-language-kotlin.cjs`. Its grammar is a committed build in `grammar/`, from the commit and patches `grammar/grammar.json` records; change it only with `pnpm --filter @stele/language-kotlin grammar`, which needs network access, and never edit the `.wasm` by hand. Its tests call the analysis in process, so its evidence is `unit` like the TypeScript adapter's. This repository's own `stele.config.json` does not name it, because no Kotlin file lies in a scan root.
- `pnpm stele:install -- --checkout <stele checkout>` during core development, `-- --source` in CI until a release carries the protocol, and `-- --release` afterwards.
- `pnpm test` runs every package's tests; `pnpm conformance` builds every adapter and runs it against the pinned Stele.
- `pnpm verify` runs what CI runs (the pinned Stele, typecheck, tests, conformance, and `stele check --all`); the pre-push hook runs it, so check locally before pushing: CI runs on GitHub-hosted macOS 26, and draft pull requests run nothing.
- Plan each change with OpenSpec under `openspec/changes/<change>` and check it with the pinned Stele (`pnpm stele verify --stage proposal --change <change>`, then `pnpm stele check --change <change>`). Plan approvals (`stele approve`) are the maintainer's; an agent never records one.
- Git commands in scripts and tests run without inherited `GIT_` variables (jensvansteen/stele#53).
- The release version is the root `package.json` `version`; a release is an annotated tag `languages-v<version>` on `main`, pushed by the maintainer, which `.github/workflows/release.yml` checks, builds, proves, and publishes (README, "Releases"). An agent never creates tags or releases. Keep the asset reproducible: no timestamps, host paths, or unordered listings in anything `release/build.ts` writes.
