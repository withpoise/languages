## Why

Stele core understands TypeScript with a line-based lexer. Backfilling a real TypeScript monorepo showed what it misses (jensvansteen/stele#65): class fields, default exports, object-literal router entries, overloads, decorators, `it.each` and `test.step`, regular expressions and markup that derail comment detection, JavaScript files, and any import graph for scoped staleness (#55) and spec coverage (#62). Core now defines the language-adapter protocol (jensvansteen/stele#64), so a parser-based adapter can replace the lexer without changing core.

## What Changes

- Add `languages/typescript`, the `stele-typescript` adapter: TypeScript and JavaScript (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`) parsed with the pinned TypeScript 5.9 compiler, answering protocol version 1 as the TypeScript notes of the protocol reference define it: declarations, tests with title paths, annotations from comments only, and dependencies resolved through relative paths, `tsconfig.json` `paths` and `baseUrl`, and workspace packages.
- Bundle it with the parser into one CommonJS file that runs on Node 24 anywhere, so it can later be embedded into Stele releases.
- List it in `conformance/adapters.json` with its own JSX cases in `cases/typescript/`, and pass every protocol and TypeScript case of the pinned Stele.
- Add `scripts/compare-builtin.mts`, which compares the adapter with the scanner built into core on a real repository, as #2 asks before core switches over.

## Capabilities

### New Capabilities

- `typescript-adapter`: How TypeScript and JavaScript code is understood.

### Modified Capabilities

None.

## Impact

- New package `@stele/language-typescript` (private) with the exact dependency `typescript@5.9.3`, and `esbuild` for the bundle.
- No change to core: Stele keeps its built-in scanner until a core change wires adapters in.
