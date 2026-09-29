## 1. Adapter

- [x] 1.1 Read requests strictly and answer describe, analyze, and refusals (`src/protocol.ts`, `src/main.ts`).
- [x] 1.2 Classify files and parse them with TypeScript 5.9; report syntax errors per file (`src/analyze.ts`).
- [x] 1.3 Report declarations, including class members, object-literal entries, nested functions, overloads, and exports (`src/declarations.ts`).
- [x] 1.4 Report suites, tests, and steps with title paths, templates, and unknown titles (`src/tests.ts`).
- [x] 1.5 Collect comments from the parse tree, find annotations, and bind them (`src/comments.ts`, `src/lines.ts`).
- [x] 1.6 Resolve dependencies through relative paths, `tsconfig.json`, and workspaces, and report the inputs read (`src/dependencies.ts`).

## 2. Build and conformance

- [x] 2.1 Bundle the adapter with TypeScript into one CommonJS file.
- [x] 2.2 List the adapter in `conformance/adapters.json`, add its JSX cases under `cases/typescript/`, and pass every case of the pinned Stele.
- [x] 2.3 Compare with the built-in scanner on stele-ui, the stele-examples showcase, and Stele itself.

## 3. Traceability

- [x] 3.1 Anchor every requirement and planned evidence entry; check with `pnpm stele verify --stage proposal --change typescript-adapter`, which reports the unapproved plan until the maintainer approves it.
