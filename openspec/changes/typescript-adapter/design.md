## Context

The protocol reference in core (`docs/reference/language-adapters.md`, TypeScript notes) states every rule this adapter implements; the canonical TypeScript cases in the pinned Stele prove them. This adapter is the first real implementation of protocol version 1, so where it found a gap in the rules, the rules changed in core (functions declared inside functions).

## Goals / Non-Goals

**Goals:** a parser that never mistakes code for comments; everything #65 lists that the protocol version 1 can express; resolution good enough for monorepos; one file that runs wherever Node 24 runs.

**Non-Goals:** `.vue` and `.svelte` script blocks (a follow-up, as #2 says); following `tsconfig` `extends`; pnpm-workspace.yaml workspaces; semantic traits such as routes or components; switching core over.

## Decisions

### 1. The TypeScript 5.9 compiler API as the parser

It parses TypeScript, TSX, JavaScript, and JSX with exact positions and error tolerance, is pure JavaScript, and is the parser the ecosystem already trusts. oxc is faster but ships native binaries per platform, which makes embedding into Stele releases harder, and its JavaScript API is still at 0.x. TypeScript 7's native compiler has no stable JavaScript API yet. The parser sits behind the protocol, so replacing it later changes nothing for core. The version is pinned exactly, so syntax support moves only with a deliberate update.

### 2. Comments from the parse tree

Comments are collected from the trivia around every token of the parsed file, never by scanning text, so string, template, and regular-expression literals can never open a comment. Markup text is content: a comment range that starts inside JSX text is dropped, which also covers `<p>// …` where the token before the text would read it as a trailing comment. A line holds code when anything but comments and whitespace remains on it.

### 3. Positions in the protocol's units

The compiler reports UTF-16 offsets and treats `\r` and U+2028 as line breaks; the adapter keeps its own line table on `\n` and converts columns to UTF-8 bytes, which the multi-byte annotation cases check.

### 4. Resolution reads configuration once and reports it

A resolver per request reads the nearest `tsconfig.json`, the root `package.json`, and each workspace package's `package.json` at most once, when a file has a non-relative specifier, and reports them as `inputs`. `tsconfig.json` is parsed with the compiler's own tolerant reader, so comments and trailing commas work.

### 5. A bundle, not a published package

`scripts/build.mts` bundles the adapter and TypeScript into `dist/stele-language-typescript.cjs` (minified, about 3.4 MB), CommonJS because the compiler's sources use `require`. The conformance tests run that bundle, so what is proven is what ships.

### 6. Compared with the built-in scanner before switching

`scripts/compare-builtin.mts --root <repository> --stele <stele>` takes every anchor `stele index` reports in a TypeScript or JavaScript file and compares the built-in selector with this adapter's binding. On stele-ui (50 anchors), the stele-examples React/TypeScript showcase (19), and Stele itself (38), all 107 agree, after one fix it found: a handler declared inside a React component, which the protocol now covers.

## Risks / Trade-offs

- [TypeScript 5.9 stops learning new syntax] → The parser is pinned and replaceable behind the protocol; a syntax error is a file error, never a silent miss.
- [Start-up time of a 3.4 MB bundle per request] → Core batches all files of a scan into one request.

## Verification plan

Proposed, awaiting approval.

| Scenario | Level | Evidence ID | Placement | Rationale |
|---|---|---|---|---|
| Classify test files by their name | unit | `scn.typescriptadapter.5ff642440adb.unit` | `languages/typescript/tests/analyze.test.ts` | Pure over file names and contents given in the request. |
| Report another language's file as unsupported | unit | `scn.typescriptadapter.c64a0f506c59.unit` | `languages/typescript/tests/analyze.test.ts` | Pure over the request. |
| Name class members and object-literal entries after their container | unit | `scn.typescriptadapter.c4585c7f2a79.unit` | `languages/typescript/tests/analyze.test.ts` | The parser runs in process; no outside tool is involved. |
| Name functions declared inside a function | unit | `scn.typescriptadapter.6821e1eada31.unit` | `languages/typescript/tests/analyze.test.ts` | Parser logic in process, with the binding. |
| Report overloads as one declaration | unit | `scn.typescriptadapter.0b825e2b0eb0.unit` | `languages/typescript/tests/analyze.test.ts` | Parser logic in process. |
| Mark declarations exported through export lists | unit | `scn.typescriptadapter.58ad7e27d946.unit` | `languages/typescript/tests/analyze.test.ts` | Parser logic in process. |
| Name nested tests by their title path | unit | `scn.typescriptadapter.f292926acba4.unit` | `languages/typescript/tests/analyze.test.ts` | Parser logic in process. |
| Mark parameterized and interpolated titles | unit | `scn.typescriptadapter.f8100ab8ba57.unit` | `languages/typescript/tests/analyze.test.ts` | Parser logic in process. |
| Report Playwright steps under their test | unit | `scn.typescriptadapter.8bed2dee8f17.unit` | `languages/typescript/tests/analyze.test.ts` | Parser logic in process; no Playwright is needed to read a test file. |
| Ignore annotations outside comments | unit | `scn.typescriptadapter.31dee6160609.unit` | `languages/typescript/tests/analyze.test.ts` | The derailing forms of #65 are text; the parser decides in process. |
| Bind across a JSDoc block but not across seven blank lines | unit | `scn.typescriptadapter.0b67bd91b334.unit` | `languages/typescript/tests/analyze.test.ts` | The binding rule is pure over lines and comments. |
| Resolve a JavaScript extension to its TypeScript source | unit | `scn.typescriptadapter.9ccd3bfffbcb.unit` | `languages/typescript/tests/analyze.test.ts` | Resolution over a temporary project on disk. |
| Resolve tsconfig paths and workspace packages | unit | `scn.typescriptadapter.dcca5ed78b40.unit` | `languages/typescript/tests/analyze.test.ts` | Resolution and inputs over a temporary project on disk. |
| Pass the canonical and the adapter's own cases | integration | `scn.typescriptadapter.e7466785914e.integration` | `languages/typescript/tests/conformance.test.ts` | The risk is the contract with the real pinned Stele: its cases, its strict validation, and the determinism run over the built bundle. |
| Report a syntax error and analyze the other files | unit | `scn.typescriptadapter.d0fd2209d9fd.unit` | `languages/typescript/tests/analyze.test.ts` | Parser diagnostics in process. |
