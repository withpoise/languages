import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../src/analyze.ts";
import { analyzed, analyzeOne, analyzeText, declarationList, testList, writeProject } from "./helpers.ts";

const testClass = "package shop\n\nclass Subject {\n    @Test\n    fun works() {}\n}\n";

// @verifies scn.kotlinadapter.22aaec84bacb.unit
test("classifies test files by their source sets", async () => {
  const paths = [
    "app/src/main/kotlin/shop/Cart.kt",
    "app/src/test/kotlin/shop/CartTest.kt",
    "app/src/androidTest/java/shop/CheckoutTest.kt",
    "app/src/testDebug/kotlin/shop/DebugTest.kt",
    "app/src/testFixtures/kotlin/shop/FakeCart.kt",
    "shared/src/commonTest/kotlin/shop/PriceTest.kt",
    "tools/test/Seed.kt",
  ];
  const response = await analyzeText(Object.fromEntries(paths.map((file) => [file, testClass])));
  const summary = response.files.map((result) => {
    const file = analyzed(result);
    return `${file.path} ${file.role} ${String(file.tests.length)} ${String(file.declarations.length)}`;
  });
  assert.deepEqual(summary, [
    "app/src/androidTest/java/shop/CheckoutTest.kt test 2 2",
    "app/src/main/kotlin/shop/Cart.kt code 0 2",
    "app/src/test/kotlin/shop/CartTest.kt test 2 2",
    "app/src/testDebug/kotlin/shop/DebugTest.kt test 2 2",
    "app/src/testFixtures/kotlin/shop/FakeCart.kt code 0 2",
    "shared/src/commonTest/kotlin/shop/PriceTest.kt test 2 2",
    "tools/test/Seed.kt code 0 2",
  ]);
});

test("reports a file of another language as unsupported", async () => {
  const [file] = (await analyzeText({ "app/src/main/java/shop/Cart.java": "class Cart {}\n" })).files;
  assert.deepEqual(file, {
    path: "app/src/main/java/shop/Cart.java",
    error: { code: "unsupported", message: "the extension .java belongs to no language of the adapter" },
  });
});

// @verifies scn.kotlinadapter.32c63414a72a.unit
test("ignores annotations in strings, raw strings, and templates", async () => {
  const file = await analyzeOne(
    "app/src/main/kotlin/shop/Literals.kt",
    [
      'val plain = "// @implements req.fake.1"',
      'val raw = """',
      "    /* @implements req.fake.2 */",
      '"""',
      'val template = "${"// @implements req.fake.3"} /* @implements req.fake.4 */"',
      "/**",
      " * Totals the cart.",
      " * @implements req.cart.1 Total",
      " */",
      "fun total() = 0",
    ].join("\n"),
  );
  assert.deepEqual(
    file.annotations.map((annotation) => `${annotation.text} ${JSON.stringify(annotation.binding)}`),
    ['req.cart.1 Total {"declaration":3}'],
  );
  assert.equal(file.declarations[3]?.name, "total");
});

// @verifies scn.kotlinadapter.804e1653ead0.unit
test("binds across comments but not across seven blank lines", async () => {
  const file = await analyzeOne(
    "app/src/main/kotlin/shop/Binding.kt",
    [
      "// @implements req.cart.1",
      "/** Adds an item. */",
      "/* reviewed */",
      "fun add() {}",
      "",
      "// @implements req.cart.2",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "fun remove() {}",
    ].join("\n"),
  );
  assert.deepEqual(
    file.annotations.map((annotation) => annotation.binding),
    [{ declaration: 0 }, null],
  );
});

// @verifies scn.kotlinadapter.a32ecc9225fe.unit
test("keeps byte columns in nested block comments and CRLF files", async () => {
  const file = await analyzeOne(
    "app/src/main/kotlin/shop/Crlf.kt",
    ["package shop", "", "/* café /* inner */ @implements req.cart.1 */", "fun add() {}", ""].join("\r\n"),
  );
  assert.deepEqual(file.annotations, [
    { tag: "implements", text: "req.cart.1", line: 3, column: 22, binding: { declaration: 0 } },
  ]);
  assert.deepEqual(declarationList(file), ["function add true"]);
});

// @verifies scn.kotlinadapter.9edd54fa04e1.unit
test("analyzes unsaved content instead of the file on disk", async () => {
  const root = writeProject({ "app/src/main/kotlin/shop/Cart.kt": "fun add() {}\n" });
  const response = (await analyze({
    root,
    tags: [],
    files: [{ path: "app/src/main/kotlin/shop/Cart.kt", content: "fun remove() {}\n" }],
  })) as { files: Parameters<typeof analyzed>[0][] };
  assert.deepEqual(declarationList(analyzed(response.files[0])), ["function remove true"]);
});

// @verifies scn.kotlinadapter.38fa0bf7ae68.unit
test("reports a syntax error and analyzes the other files", async () => {
  const root = writeProject({
    "app/src/main/kotlin/shop/Broken.kt": "package shop\n\nfun total() {\n",
    "app/src/main/kotlin/shop/Cart.kt": "package shop\n\nobject Prices { val base = 1 }\n",
  });
  const response = (await analyze({
    root,
    tags: [],
    files: ["Broken", "Cart", "Missing"].map((name) => ({ path: `app/src/main/kotlin/shop/${name}.kt` })),
  })) as { files: Parameters<typeof analyzed>[0][] };
  const [broken, cart, missing] = response.files;
  assert.ok(broken !== undefined && "error" in broken);
  assert.equal(broken.error.code, "syntax");
  assert.equal(broken.error.line, 3);
  assert.deepEqual(declarationList(analyzed(cart)), ["class Prices true", "property Prices.base true"]);
  assert.ok(missing !== undefined && "error" in missing);
  assert.equal(missing.error.code, "unreadable");
});

test("reads a test file's tests only from its own source set", async () => {
  const file = await analyzeOne("app/src/androidTest/kotlin/shop/LaunchTest.kt", testClass.replace("Subject", "LaunchTest"));
  assert.deepEqual(testList(file), ["suite shop.LaunchTest", "test shop.LaunchTest|works"]);
});

// @verifies scn.kotlinfunctiontypes.4f8bd345b7d9.unit
test("analyzes composed function types without changing declarations or bindings", async () => {
  const types = [
    "() -> Unit",
    "@Composable () -> Unit",
    "(@Composable () -> Unit)",
    "(@Composable () -> Unit)?",
    "((@Composable () -> Unit))?",
    "(suspend () -> Unit)?",
    "(@Composable suspend () -> Unit)?",
    "(@Composable String.() -> Unit)?",
    "(@Composable suspend String.(Int) -> Unit)?",
    "(@A(1) () -> Unit)?",
    "(@A() () -> Unit)?",
    "(@A @B () -> Unit)?",
    "(@A (@B () -> Unit) -> (@C () -> Unit))?",
    "(@A (callback: (@B () -> Unit)?) -> Unit)?",
    "(((@A () -> Unit)?) -> (@B () -> Unit)?)?",
    "List<(@Composable () -> Unit)?>",
  ];
  for (const type of types) {
    const source = [
      "// @implements req.example.callback",
      `typealias Callback = ${type}`,
      "// @implements req.example.callback",
      `fun accept(callback: ${type}) {}`,
      "// @implements req.example.callback",
      `val callback: ${type} = TODO()`,
      "// @implements req.example.callback",
      `fun produce(): ${type} = TODO()`,
    ].join("\n");
    const file = await analyzeOne("Types.kt", source);
    assert.deepEqual(declarationList(file), ["type Callback true", "function accept true", "constant callback true", "function produce true"], type);
    assert.deepEqual(file.declarations.map(({ line, endLine }) => [line, endLine]), [[2, 2], [4, 4], [6, 6], [8, 8]], type);
    assert.deepEqual(file.annotations.map(({ binding }) => binding), [0, 1, 2, 3].map((declaration) => ({ declaration })), type);
  }
  const defaults = await analyzeOne("Defaults.kt", [
    "fun nullable(callback: (@Composable () -> Unit)? = null) {}",
    "fun lambda(callback: @Composable () -> Unit = {}) {}",
    "fun receiver(callback: (@Composable String.() -> Unit)? = {}) {}",
    "fun suspended(callback: (@Composable suspend () -> Unit)? = null) {}",
    "fun nested(callback: ((@Composable () -> Unit) -> Unit)? = { _ -> }) {}",
    "@A() fun annotated(callback: (@Composable () -> Unit)? = null) {}",
  ].join("\n"));
  assert.deepEqual(defaults.declarations.map(({ name }) => name), ["nullable", "lambda", "receiver", "suspended", "nested", "annotated"]);
});

// @verifies scn.kotlinfunctiontypes.8a2edbf511ab.unit
test("analyzes the nullable Compose callback repro as unsaved content", async () => {
  const file = await analyzeOne("nullable-compose.kt", [
    "package example",
    "import androidx.compose.runtime.Composable",
    "fun content(leading: (@Composable () -> Unit)? = null) {}",
    "",
  ].join("\n"), []);
  assert.deepEqual(declarationList(file), ["function content true"]);
  assert.deepEqual(file.declarations.map(({ line, endLine }) => [line, endLine]), [[3, 3]]);
  assert.deepEqual(file.dependencies, [{ kind: "static", specifier: "androidx.compose.runtime.Composable", line: 2, resolved: null }]);
});

// @verifies scn.kotlinfunctiontypes.dc437e75ccad.unit
test("rejects malformed function types and still analyzes other files", async () => {
  for (const type of ["((Int) Unit)?", "(@Composable () ->)?", "(@Composable () -> Unit", "(@A(1) () ->)?"]) {
    const response = await analyzeText({ "Broken.kt": `fun broken(callback: ${type}) {}`, "Valid.kt": "fun valid() {}" });
    assert.ok(response.files[0] !== undefined && "error" in response.files[0], type);
    assert.equal(response.files[0].error.code, "syntax", type);
    assert.deepEqual(declarationList(analyzed(response.files[1])), ["function valid true"]);
  }
});
