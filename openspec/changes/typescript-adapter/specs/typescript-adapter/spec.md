<!-- stele: spec v1 -->
## ADDED Requirements

### Requirement: Classify TypeScript and JavaScript files
Verification-ID: req.typescriptadapter.e20869538084

The adapter SHALL describe the languages `javascript` (`.cjs`, `.js`, `.jsx`, `.mjs`) and `typescript` (`.cts`, `.mts`, `.ts`, `.tsx`). A file whose name contains `.test.` or `.spec.` SHALL have the role `test`, and any other file the role `code`; tests SHALL be reported only in test files. A file with another extension SHALL be an `unsupported` file error.

#### Scenario: Classify test files by their name
Verification-ID: scn.typescriptadapter.5ff642440adb

- **WHEN** the adapter analyzes `src/cart.ts`, `src/cart.test.ts`, `e2e/checkout.spec.mjs`, and `src/testing.ts`, each calling `test(…)`
- **THEN** only `src/cart.test.ts` and `e2e/checkout.spec.mjs` are test files, and `src/testing.ts` reports no tests

#### Scenario: Report another language's file as unsupported
Verification-ID: scn.typescriptadapter.c64a0f506c59

- **WHEN** the adapter is asked to analyze `src/cart.py`
- **THEN** the file is an `unsupported` file error that names the extension

### Requirement: Report declarations as the protocol's TypeScript notes define them
Verification-ID: req.typescriptadapter.b0c333909baa

The adapter SHALL report top-level functions, classes, interfaces, type aliases, enums, namespaces, and variables; class members and the entries of an object literal that initializes a variable, directly or as a call's first argument, named after their container; functions declared inside a reported function, named after their enclosing declaration and never exported; and overload signatures with their implementation as one declaration from the first signature. A declaration named in a local `export { … }` list or by `export default name` SHALL be exported.

#### Scenario: Name class members and object-literal entries after their container
Verification-ID: scn.typescriptadapter.c4585c7f2a79

- **WHEN** a file exports a class `Cart` with a function-valued field `handle`, a `#secret` field, and a method `total`, and `appRouter = router({ getOrder: …, save() {} })`
- **THEN** the declarations are `Cart.handle` and `Cart.total` as exported methods, `Cart.#secret` as an unexported field, `appRouter.getOrder` as a property, and `appRouter.save` as a method

#### Scenario: Name functions declared inside a function
Verification-ID: scn.typescriptadapter.6821e1eada31

- **WHEN** a component `App` declares `async function runValidation()` with a nested `const retry = () => …`, and a `useEffect` callback that declares `function load()`
- **THEN** `App.runValidation`, `App.runValidation.retry`, and `App.load` are unexported functions, and an annotation above `runValidation` binds to it

#### Scenario: Report overloads as one declaration
Verification-ID: scn.typescriptadapter.0b825e2b0eb0

- **WHEN** a JSDoc annotation precedes two overload signatures and the implementation of `parse`
- **THEN** `parse` is one declaration from the first signature to the implementation's end, and the annotation binds to it

#### Scenario: Mark declarations exported through export lists
Verification-ID: scn.typescriptadapter.58ad7e27d946

- **WHEN** a file declares `internal` and `checkout` without `export`, then `export { internal as publicInternal }` and `export default checkout`
- **THEN** both declarations are exported

### Requirement: Report tests with their title paths
Verification-ID: req.typescriptadapter.6e1ad4a19e1b

In a test file the adapter SHALL report calls of `test` and `it` as tests, `describe` and `test.describe` as suites, and `test.step` as steps, with any chain of modifiers, each with the titles of its enclosing suites, tests, and steps. A title from `.each(…)` or `.for(…)` SHALL be a template, a title from a string, a template literal without substitutions, or a top-level string `const` SHALL be exact, and any other title SHALL be unknown.

#### Scenario: Name nested tests by their title path
Verification-ID: scn.typescriptadapter.f292926acba4

- **WHEN** `test.only("sums prices")` is inside `describe.skip("totals")` inside `describe("cart")`
- **THEN** the test's title path is `cart`, `totals`, `sums prices`, and both suites are reported

#### Scenario: Mark parameterized and interpolated titles
Verification-ID: scn.typescriptadapter.f8100ab8ba57

- **WHEN** a test file has `test.each([1])("adds %i", …)`, ``test(`uses ${TITLE}`, …)``, and `test(TITLE, …)` with `const TITLE = "reads a constant"`
- **THEN** the titles are the template `adds %i`, unknown, and the exact `reads a constant`

#### Scenario: Report Playwright steps under their test
Verification-ID: scn.typescriptadapter.8bed2dee8f17

- **WHEN** an annotation precedes `await test.step("opens the cart", …)` inside `test("pays")` inside `test.describe("checkout")`
- **THEN** the step's title path is `checkout`, `pays`, `opens the cart`, and the annotation binds to the step

### Requirement: Read annotations only from comments
Verification-ID: req.typescriptadapter.6b12db504071

The adapter SHALL report annotations only from comments, never from string, template, or regular-expression literals or from markup text, and SHALL bind each by the protocol's rule.

#### Scenario: Ignore annotations outside comments
Verification-ID: scn.typescriptadapter.31dee6160609

- **WHEN** annotation text appears in a string, a multi-line template, markup text after a tag, and a comment after a regular expression containing a quote
- **THEN** only the comment after the regular expression is an annotation, and it binds to the next declaration

#### Scenario: Bind across a JSDoc block but not across seven blank lines
Verification-ID: scn.typescriptadapter.0b67bd91b334

- **WHEN** one annotation is followed by a JSDoc block and a function, and another by seven blank lines and a function
- **THEN** the first binds to its function and the second binds to nothing

### Requirement: Resolve dependencies inside the root
Verification-ID: req.typescriptadapter.da39e70e0018

The adapter SHALL report every literal module specifier of `import`, `export … from`, `import … = require`, `require`, and `import()`, and SHALL resolve it as the protocol's TypeScript notes define, listing the configuration files it read as inputs.

#### Scenario: Resolve a JavaScript extension to its TypeScript source
Verification-ID: scn.typescriptadapter.9ccd3bfffbcb

- **WHEN** `src/main.ts` imports `./lib/format.js`, `./lib`, and requires `./missing`, with `src/lib/format.ts` and `src/lib/index.ts` on disk
- **THEN** they resolve to `src/lib/format.ts`, `src/lib/index.ts`, and nothing, and no configuration file is an input

#### Scenario: Resolve tsconfig paths and workspace packages
Verification-ID: scn.typescriptadapter.dcca5ed78b40

- **WHEN** `src/main.ts` imports `@app/cart` through `tsconfig.json` paths, the workspace package `@shop/ui` and a file below it, and `react`
- **THEN** they resolve to `src/cart.ts`, `packages/ui`, `packages/ui/src/button.ts`, and nothing, and `package.json`, `packages/ui/package.json`, and `tsconfig.json` are inputs

### Requirement: Pass Stele's conformance cases
Verification-ID: req.typescriptadapter.f5f52063323f

The built adapter SHALL pass every protocol and TypeScript case of the pinned Stele and its own cases in `cases/typescript/`, byte-deterministically. A file that does not parse SHALL be a `syntax` file error with its line, and the other files SHALL still be analyzed.

#### Scenario: Pass the canonical and the adapter's own cases
Verification-ID: scn.typescriptadapter.e7466785914e

- **WHEN** the pinned Stele's conformance command runs the built adapter with `--cases cases/typescript`
- **THEN** every case passes and the command exits with code `0`

#### Scenario: Report a syntax error and analyze the other files
Verification-ID: scn.typescriptadapter.d0fd2209d9fd

- **WHEN** `src/broken.ts` does not parse and `src/ok.ts` does
- **THEN** `src/broken.ts` is a `syntax` error on line 1 and `src/ok.ts` has its declaration
