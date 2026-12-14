import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { analyze, describe } from "../src/analyze.ts";
import { analyzeOne, analyzeText, writeProject } from "./helpers.ts";

test("describes TypeScript and JavaScript with their extensions", () => {
  assert.deepEqual(describe(), {
    protocolVersion: 1,
    adapter: { name: "stele-typescript", version: "0.1.0" },
    protocolVersions: [1],
    languages: [
      { id: "javascript", extensions: [".cjs", ".js", ".jsx", ".mjs"] },
      { id: "typescript", extensions: [".cts", ".mts", ".ts", ".tsx"] },
    ],
  });
});

// @verifies scn.typescriptadapter.5ff642440adb.unit
test("classifies test files by their name", () => {
  const response = analyzeText({
    "src/cart.ts": "export const cart = 1;\n",
    "src/cart.test.ts": 'test("adds", () => {});\n',
    "e2e/checkout.spec.mjs": 'test("pays", () => {});\n',
    "src/testing.ts": 'test("helper", () => {});\n',
  });
  const roles = response.files.map((file) => ("role" in file ? `${file.path} ${file.role}` : file.path));
  assert.deepEqual(roles, ["e2e/checkout.spec.mjs test", "src/cart.test.ts test", "src/cart.ts code", "src/testing.ts code"]);
  const code = response.files[3];
  assert.ok(code !== undefined && "tests" in code && code.tests.length === 0);
});

// @verifies scn.typescriptadapter.c64a0f506c59.unit
test("reports a file of another language as unsupported", () => {
  const [file] = analyzeText({ "src/cart.py": "cart = 1\n" }).files;
  assert.deepEqual(file, {
    path: "src/cart.py",
    error: { code: "unsupported", message: "the extension .py belongs to no language of the adapter" },
  });
});

// @verifies scn.typescriptadapter.c4585c7f2a79.unit
test("names class members and object-literal entries after their container", () => {
  const file = analyzeOne(
    "src/cart.ts",
    [
      "export class Cart {",
      "  handle = () => 1;",
      "  #secret = 2;",
      "  total() { return 1; }",
      "}",
      "export const appRouter = router({",
      "  getOrder: procedure.query(() => 1),",
      "  save() {},",
      "});",
    ].join("\n"),
  );
  assert.deepEqual(
    file.declarations.map((declaration) => `${declaration.kind} ${declaration.name} ${String(declaration.exported)}`),
    [
      "class Cart true",
      "method Cart.handle true",
      "field Cart.#secret false",
      "method Cart.total true",
      "constant appRouter true",
      "property appRouter.getOrder true",
      "method appRouter.save true",
    ],
  );
});

// @verifies scn.typescriptadapter.6821e1eada31.unit
test("names functions declared inside a function after their enclosing declarations", () => {
  const file = analyzeOne(
    "src/App.tsx",
    [
      "export function App() {",
      "  const [count, setCount] = useState(0);",
      "  // @implements req.app.1a2b3c4d5e6f",
      "  async function runValidation() {",
      "    const retry = () => runValidation();",
      "  }",
      "  useEffect(() => {",
      "    function load() {}",
      "  });",
      "  return <p>{count}</p>;",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(
    file.declarations.map((declaration) => `${declaration.name} ${String(declaration.exported)} ${String(declaration.line)}`),
    ["App true 1", "App.runValidation false 4", "App.runValidation.retry false 5", "App.load false 8"],
  );
  assert.deepEqual(file.annotations[0]?.binding, { declaration: 1 });
});

// @verifies scn.typescriptadapter.0b825e2b0eb0.unit
test("reports overloads as one declaration from the first signature", () => {
  const file = analyzeOne(
    "src/parse.ts",
    [
      "/** @implements req.parse.1a2b3c4d5e6f */",
      "export function parse(value: string): number;",
      "export function parse(value: number): number;",
      "export function parse(value: string | number): number {",
      "  return Number(value);",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(file.declarations, [{ kind: "function", name: "parse", exported: true, line: 2, endLine: 6 }]);
  assert.deepEqual(file.annotations[0]?.binding, { declaration: 0 });
});

// @verifies scn.typescriptadapter.58ad7e27d946.unit
test("marks declarations exported through export lists and export default", () => {
  const file = analyzeOne(
    "src/cart.ts",
    ["const internal = 1;", "function checkout() {}", "export { internal as publicInternal };", "export default checkout;"].join(
      "\n",
    ),
  );
  assert.deepEqual(
    file.declarations.map((declaration) => [declaration.name, declaration.exported]),
    [
      ["internal", true],
      ["checkout", true],
    ],
  );
});

// @verifies scn.typescriptadapter.f292926acba4.unit
test("names nested tests by their title path", () => {
  const file = analyzeOne(
    "tests/cart.test.ts",
    [
      'describe("cart", () => {',
      '  describe.skip("totals", () => {',
      '    test.only("sums prices", () => {});',
      "  });",
      "});",
    ].join("\n"),
  );
  assert.deepEqual(file.tests, [
    { kind: "suite", titlePath: [{ title: "cart" }], line: 1, endLine: 5 },
    { kind: "suite", titlePath: [{ title: "cart" }, { title: "totals" }], line: 2, endLine: 4 },
    { kind: "test", titlePath: [{ title: "cart" }, { title: "totals" }, { title: "sums prices" }], line: 3, endLine: 3 },
  ]);
});

// @verifies scn.typescriptadapter.f8100ab8ba57.unit
test("marks parameterized titles as templates and interpolated titles as unknown", () => {
  const file = analyzeOne(
    "tests/cart.test.ts",
    [
      'const TITLE = "reads a constant";',
      'test.each([1])("adds %i", () => {});',
      "test(`uses ${TITLE}`, () => {});",
      "test(TITLE, () => {});",
    ].join("\n"),
  );
  assert.deepEqual(
    file.tests.map((entry) => entry.titlePath),
    [[{ title: "adds %i", template: true }], [{ title: null }], [{ title: "reads a constant" }]],
  );
});

// @verifies scn.typescriptadapter.8bed2dee8f17.unit
test("reports Playwright steps under their test", () => {
  const file = analyzeOne(
    "e2e/checkout.spec.ts",
    [
      'test.describe("checkout", () => {',
      '  test("pays", async () => {',
      "    // @verifies scn.checkout.1a2b3c4d5e6f.e2e",
      '    await test.step("opens the cart", async () => {});',
      "  });",
      "});",
    ].join("\n"),
  );
  assert.deepEqual(file.tests[2], {
    kind: "step",
    titlePath: [{ title: "checkout" }, { title: "pays" }, { title: "opens the cart" }],
    line: 4,
    endLine: 4,
  });
  assert.deepEqual(file.annotations[0]?.binding, { test: 2 });
});

// @verifies scn.typescriptadapter.31dee6160609.unit
test("ignores annotations in strings, templates, regular expressions, and markup", () => {
  const file = analyzeOne(
    "src/view.tsx",
    [
      "const a = '// @implements req.view.1a2b3c4d5e6f';",
      "const b = `",
      "/* @implements req.view.2b3c4d5e6f7a */",
      "`;",
      'const pattern = /"/; // @implements req.view.3c4d5e6f7a8b Kept',
      "export const View = () => <p>// @implements req.view.4d5e6f7a8b9c</p>;",
    ].join("\n"),
  );
  assert.deepEqual(
    file.annotations.map((annotation) => annotation.text),
    ["req.view.3c4d5e6f7a8b Kept"],
  );
  assert.deepEqual(file.annotations[0]?.binding, { declaration: 3 });
});

// @verifies scn.typescriptadapter.0b67bd91b334.unit
test("binds an annotation across a JSDoc block but not across seven blank lines", () => {
  const file = analyzeOne(
    "src/order.ts",
    [
      "// @implements req.order.1a2b3c4d5e6f",
      "/**",
      " * Places an order.",
      " */",
      "export function place() {}",
      "// @implements req.order.2b3c4d5e6f7a",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "export function later() {}",
    ].join("\n"),
  );
  assert.deepEqual(
    file.annotations.map((annotation) => annotation.binding),
    [{ declaration: 0 }, null],
  );
});

// @verifies scn.typescriptadapter.d0fd2209d9fd.unit
test("reports a syntax error as a file error and analyzes the other files", () => {
  const response = analyzeText({ "src/broken.ts": "export function (\n", "src/ok.ts": "export const ok = 1;\n" });
  const [broken, ok] = response.files;
  assert.ok(broken !== undefined && "error" in broken && broken.error.code === "syntax" && broken.error.line === 1);
  assert.ok(ok !== undefined && "declarations" in ok && ok.declarations.length === 1);
});

// @verifies scn.typescriptadapter.9ccd3bfffbcb.unit
test("resolves a JavaScript extension to its TypeScript source", () => {
  const root = writeProject({
    "src/lib/format.ts": "export const format = 1;\n",
    "src/lib/index.ts": "export {};\n",
    "src/main.ts": 'import { format } from "./lib/format.js";\nimport * as lib from "./lib";\nconst missing = require("./missing");\n',
  });
  const response = analyze({ root, tags: [], files: [{ path: "src/main.ts" }] }) as {
    files: { dependencies: { specifier: string; resolved: string | null }[] }[];
    inputs: string[];
  };
  assert.deepEqual(
    response.files[0]?.dependencies.map((dependency) => [dependency.specifier, dependency.resolved]),
    [
      ["./lib/format.js", "src/lib/format.ts"],
      ["./lib", "src/lib/index.ts"],
      ["./missing", null],
    ],
  );
  assert.deepEqual(response.inputs, []);
});

// @verifies scn.typescriptadapter.dcca5ed78b40.unit
test("resolves tsconfig paths and workspace packages and lists what it read", () => {
  const root = writeProject({
    "package.json": '{ "workspaces": ["packages/*"] }\n',
    "tsconfig.json": '{\n  // comments are allowed\n  "compilerOptions": { "baseUrl": ".", "paths": { "@app/*": ["src/*"] } }\n}\n',
    "packages/ui/package.json": '{ "name": "@shop/ui" }\n',
    "packages/ui/src/button.ts": "export const Button = 1;\n",
    "src/cart.ts": "export type Item = string;\n",
    "src/main.ts": [
      'import type { Item } from "@app/cart";',
      'import { Button } from "@shop/ui";',
      'import { Icon } from "@shop/ui/src/button";',
      'import React from "react";',
    ].join("\n"),
  });
  const response = analyze({ root, tags: [], files: [{ path: "src/main.ts" }] }) as {
    files: { dependencies: { specifier: string; kind: string; resolved: string | null }[] }[];
    inputs: string[];
  };
  assert.deepEqual(
    response.files[0]?.dependencies.map((dependency) => [dependency.specifier, dependency.kind, dependency.resolved]),
    [
      ["@app/cart", "type", "src/cart.ts"],
      ["@shop/ui", "static", "packages/ui"],
      ["@shop/ui/src/button", "static", "packages/ui/src/button.ts"],
      ["react", "static", null],
    ],
  );
  assert.deepEqual(response.inputs, ["package.json", "packages/ui/package.json", "tsconfig.json"]);
});

// @verifies scn.typescriptadapter.174a00000001.unit
test("resolves package imports with exact and specific patterns in TypeScript and JavaScript", () => {
  const root = writeProject({
    "package.json": JSON.stringify({ imports: {
      "#/*": "./src/*", "#/format": "./exact.ts", "#/*.js": "./specific/*.ts",
      "#/lib/*": "./preferred/*.ts", "#repeat/*": "./copies/*/*.ts", "#dir": "./src/lib", "#source": "./src/format.js",
    } }),
    "src/format.ts": "export const format = 1;", "exact.ts": "export {};",
    "specific/format.ts": "export {};", "copies/a/a.ts": "export {};", "src/lib/index.ts": "export {};",
    "preferred/format.ts": "export {};", "src/other.ts": "export {};", "copies/$&/$&.ts": "export {};",
  });
  for (const file of ["main.ts", "main.js"]) {
    const response = analyze({ root, tags: [], files: [{ path: file, content: [
      'import "#/format";', 'export * from "#/format.js";', 'require("#repeat/a");',
      'import("#dir");', 'import "#source";', 'import "#/missing";',
      'import "#/lib/format";', 'import "#/other";', 'import "#repeat/$&";',
    ].join("\n") }] }) as { files: { dependencies: { resolved: string | null }[] }[]; inputs: string[] };
    assert.deepEqual(response.files[0]?.dependencies.map((entry) => entry.resolved),
      ["exact.ts", "specific/format.ts", "copies/a/a.ts", "src/lib/index.ts", "src/format.ts", null,
        "preferred/format.ts", "src/other.ts", "copies/$&/$&.ts"]);
    assert.deepEqual(response.inputs, ["package.json"]);
  }
});

// @verifies scn.typescriptadapter.174a00000002.unit
test("uses nearest package scope and preserves configured resolution precedence", () => {
  const root = writeProject({
    "package.json": '{"imports":{"#value":"./outer.ts"}}', "outer.ts": "export {};",
    "apps/a/package.json": '{"imports":{"#value":"./local.ts"}}', "apps/a/local.ts": "export {};",
    "apps/b/package.json": '{}', "apps/c/package.json": '{ invalid',
    "apps/d/package.json": '{"imports":{"#value":"./local.ts"}}', "apps/d/local.ts": "export {};",
    "apps/d/tsconfig.json": '{"compilerOptions":{"paths":{"#value":["./configured.ts"]}}}',
    "apps/d/configured.ts": "export {};",
    "apps/e/package.json": '{"imports":{"#value":"./local.ts"}}', "apps/e/local.ts": "export {};",
    "apps/e/tsconfig.json": '{"compilerOptions":{"baseUrl":"."}}', "apps/e/#value.ts": "export {};",
  });
  const paths = ["apps/a/main.ts", "apps/b/main.ts", "apps/c/main.ts", "apps/d/main.ts", "apps/e/main.ts"];
  const request = { root, tags: [], files: paths.map((path) => ({ path, content: 'import "#value";' })) };
  const response = analyze(request) as { files: { dependencies: { resolved: string | null }[] }[]; inputs: string[] };
  assert.deepEqual(response.files.map((file) => file.dependencies[0]?.resolved),
    ["apps/a/local.ts", null, null, "apps/d/configured.ts", "apps/e/#value.ts"]);
  assert.ok(response.inputs.includes("apps/a/package.json"));
  assert.ok(response.inputs.includes("apps/b/package.json"));
  assert.ok(response.inputs.includes("apps/c/package.json"));
  assert.equal(JSON.stringify(analyze({ ...request, files: [...request.files].reverse() })), JSON.stringify(response));
});

// @verifies scn.typescriptadapter.174a00000003.unit
test("selects conditional and array targets before looking for files", () => {
  const imports = {
    "#ordered": { default: "./first.ts", import: "./second.ts" },
    "#nested": { browser: "./second.ts", node: { custom: "./second.ts", import: "./first.ts" } },
    "#continue": { import: { custom: "./second.ts" }, default: "./first.ts" },
    "#array": [42, null, { custom: "./second.ts" }, "./first.ts"],
    "#missing": ["./absent.ts", "./first.ts"],
    "#condition-missing": { import: "./absent.ts", default: "./first.ts" },
    "#blocked": null, "#blocked*": "./first.ts",
    "#condition-blocked": { import: null, default: "./first.ts" },
    "#unknown": { browser: "./first.ts" }, "#empty": [],
    "#external": ["some-package", "./first.ts"], "#chain": ["#ordered", "./first.ts"],
    "#numeric": { "0": "./first.ts", default: "./first.ts" },
    "#numeric-array": [{ "0": "./first.ts" }, "./first.ts"],
    "#large-key": { "4294967295": "./second.ts", default: "./first.ts" },
    "#invalid": [false, 12], "#undefined": [{ browser: "./first.ts" }],
  };
  const root = writeProject({ "package.json": JSON.stringify({ imports }),
    "first.ts": "export {};", "second.ts": "export {};" });
  const response = analyze({ root, tags: [], files: [{ path: "main.ts",
    content: Object.keys(imports).filter((key) => !key.includes("*")).map((key) => `import "${key}";`).join("\n"),
  }] }) as { files: { dependencies: { resolved: string | null }[] }[] };
  assert.deepEqual(response.files[0]?.dependencies.map((entry) => entry.resolved),
    ["first.ts", "first.ts", "first.ts", "first.ts", null, null, null, null, null, null, null, null, null, null, "first.ts", null, null]);
});

// @verifies scn.typescriptadapter.174a00000004.unit
test("rejects unsafe imports targets and malformed maps without widening the adapter request", () => {
  for (const imports of [null, [], "./target.ts", {
    "#escape": "./../target.ts", "#root": "/target.ts", "#parent": "../target.ts",
    "#encoded": "./%2e%2e/target.ts", "#separator": "./src%2ftarget.ts",
    "#backslash": "./src\\target.ts", "#modules": "./node_modules/target.ts",
    "#capture/*": "./src/*", "#joined/*": "./src/prefix*", "#multi**": "./target.ts", "#": "./target.ts",
  }]) {
    const root = writeProject({ "package.json": JSON.stringify({ imports }), "target.ts": "export {};",
      "src/prefix../target.ts": "export {};", "src/prefixnode_modules/target.ts": "export {};",
    });
    const specifiers = ["#escape", "#root", "#parent", "#encoded", "#separator", "#backslash", "#modules",
      "#capture/../../target", "#capture/%2e%2e/target", "#multiX", "#", "#capture/", "#capture/*",
      "#joined/../target", "#joined/node_modules/target"];
    const response = analyze({ root, tags: [], files: [{ path: "main.ts",
      content: specifiers.map((key) => `import "${key}";`).join("\n"),
    }] }) as { files: { dependencies: { resolved: string | null }[] }[] };
    assert.deepEqual(response.files[0]?.dependencies.map((entry) => entry.resolved), specifiers.map(() => null));
  }
});

// @verifies scn.typescriptadapter.174a00000005.unit
test("collects package imports in static, require, dynamic and type syntax and reports the manifest once", () => {
  const root = writeProject({
    "package.json": JSON.stringify({ imports: { "#value": {
      require: "./wrong.ts", types: "./wrong.ts", import: "./value.ts", default: "./wrong.ts",
    } } }),
    "value.ts": "export {};", "wrong.ts": "export {};",
  });
  const response = analyze({ root, tags: [], files: [{ path: "main.ts", content: [
    'import type { Value } from "#value";', 'export type { Value } from "#value";',
    'import value = require("#value");', 'const a = require("#value");',
    'const b = import("#value");', 'type C = import("#value").Value;',
  ].join("\n") }, { path: "package.json" }] }) as {
    files: { path: string; dependencies?: { resolved: string | null; kind: string; line: number }[] }[]; inputs: string[];
  };
  assert.deepEqual(response.files[0]?.dependencies?.map(({ resolved, kind, line }) => [resolved, kind, line]), [
    ["value.ts", "type", 1], ["value.ts", "type", 2], ["value.ts", "static", 3],
    ["value.ts", "static", 4], ["value.ts", "dynamic", 5], ["value.ts", "type", 6],
  ]);
  assert.deepEqual(response.inputs, []);
});

// @verifies scn.typescriptadapter.174a00000004.unit
test("does not follow imports symlinks out of the package or analysis root", () => {
  const outside = writeProject({ "outside.ts": "export {};" });
  const root = writeProject({
    "package.json": '{"imports":{"#outside":"./link.ts"}}',
    "nested/package.json": '{"imports":{"#outside":"./link.ts"}}',
    "outer.ts": "export {};",
  });
  symlinkSync(path.join(outside, "outside.ts"), path.join(root, "link.ts"));
  symlinkSync(path.join(root, "outer.ts"), path.join(root, "nested/link.ts"));
  const response = analyze({ root, tags: [], files: [
    { path: "main.ts", content: 'import "#outside";' },
    { path: "nested/main.ts", content: 'import "#outside";' },
  ] }) as { files: { dependencies: { resolved: string | null }[] }[] };
  assert.deepEqual(response.files.map((file) => file.dependencies[0]?.resolved), [null, null]);
});

// @verifies scn.typescriptadapter.174a00000002.unit
test("does not consult a manifest above the analysis root", () => {
  const outer = writeProject({
    "package.json": '{"imports":{"#value":"./project/value.ts"}}',
    "project/value.ts": "export {};",
  });
  const response = analyze({ root: path.join(outer, "project"), tags: [], files: [
    { path: "main.ts", content: 'import "#value";' },
  ] }) as { files: { dependencies: { resolved: string | null }[] }[]; inputs: string[] };
  assert.equal(response.files[0]?.dependencies[0]?.resolved, null);
  assert.deepEqual(response.inputs, []);
});
