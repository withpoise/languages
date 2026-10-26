import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeOne, declarationList } from "./helpers.ts";

// @verifies scn.kotlinadapter.d6288d93f497.unit
test("names members after their containers", async () => {
  const file = await analyzeOne(
    "app/src/main/kotlin/shop/Cart.kt",
    [
      "package shop",
      "",
      "class Cart(val id: String, private val owner: String, count: Int) {",
      "    // @implements req.cart.1 Add one",
      "    fun add(item: Item) {}",
      "",
      "    // @implements req.cart.2 Add many",
      "    fun add(items: List<Item>) {}",
      "",
      "    internal var total: Int = 0",
      "",
      "    constructor() : this(\"\", \"\", 0)",
      "",
      "    init { }",
      "",
      "    companion object {",
      "        fun empty(): Cart = Cart()",
      "    }",
      "",
      "    private class Ledger {",
      "        fun post() {}",
      "    }",
      "}",
      "",
      "enum class Size { SMALL, LARGE; fun label() = name }",
      "",
      "object Prices",
      "",
      "typealias Items = List<Item>",
    ].join("\n"),
  );
  assert.deepEqual(declarationList(file), [
    "class Cart true",
    "property Cart.id true",
    "property Cart.owner false",
    "method Cart.add true",
    "method Cart.add true",
    "property Cart.total false",
    "class Cart.Companion true",
    "method Cart.Companion.empty true",
    "class Cart.Ledger false",
    "method Cart.Ledger.post false",
    "enum Size true",
    "method Size.label true",
    "class Prices true",
    "type Items true",
  ]);
  const adds = file.annotations.map((annotation) => annotation.binding);
  assert.deepEqual(adds, [{ declaration: 3 }, { declaration: 4 }]);
  assert.deepEqual(
    file.declarations.slice(3, 5).map((declaration) => declaration.line),
    [5, 8],
  );
});

// @verifies scn.kotlinadapter.0149be398c8f.unit
test("starts declarations at their annotations and skips bodies", async () => {
  const file = await analyzeOne(
    "app/src/main/kotlin/shop/CartScreen.kt",
    [
      "// @implements req.cart.3 Show the cart",
      "@Composable",
      "fun CartScreen(cart: Cart) {",
      "    fun format() = \"\"",
      "    val label = format()",
      "}",
      "",
      "fun String.shout(): String = uppercase()",
      "const val LIMIT = 3",
      "var count = 0",
      "val (a, b) = pair",
    ].join("\n"),
  );
  assert.deepEqual(declarationList(file), ["function CartScreen true", "function shout true", "constant LIMIT true", "variable count true"]);
  assert.deepEqual(
    file.declarations.map((declaration) => [declaration.line, declaration.endLine]),
    [[2, 6], [8, 8], [9, 9], [10, 10]],
  );
  assert.deepEqual(file.annotations.map((annotation) => annotation.binding), [{ declaration: 0 }]);
});

test("ends a property at an accessor on its own line", async () => {
  const file = await analyzeOne(
    "app/src/main/kotlin/shop/Item.kt",
    ["val Item.subtotal: Long", "    get() = price * quantity", "", "class Box {", "    var size: Int = 0", "        private set", "}"].join("\n"),
  );
  assert.deepEqual(
    file.declarations.map((declaration) => `${declaration.name} ${String(declaration.line)}-${String(declaration.endLine)}`),
    ["subtotal 1-2", "Box 4-7", "Box.size 5-6"],
  );
});

test("reports the top level of a script, and nothing of its statements", async () => {
  const file = await analyzeOne(
    "build.gradle.kts",
    ['plugins {\n    id("com.android.application")\n}', "", "fun versionCode() = 3", "val generate by tasks.registering {}"].join("\n"),
  );
  assert.deepEqual(declarationList(file), ["function versionCode true", "constant generate true"]);
});

test("reports interfaces, objects, and data objects", async () => {
  const file = await analyzeOne(
    "app/src/main/kotlin/shop/State.kt",
    [
      "sealed interface CartUiState {",
      "    data object Loading : CartUiState",
      "    data class Ready(val total: Long) : CartUiState",
      "}",
      "fun interface Pricing { fun price(): Long }",
      "internal object Defaults { val pageSize = 20 }",
      "@JvmInline value class Cents(val value: Long)",
    ].join("\n"),
  );
  assert.deepEqual(declarationList(file), [
    "interface CartUiState true",
    "class CartUiState.Loading true",
    "class CartUiState.Ready true",
    "property CartUiState.Ready.total true",
    "interface Pricing true",
    "method Pricing.price true",
    "class Defaults false",
    "property Defaults.pageSize false",
    "class Cents true",
    "property Cents.value true",
  ]);
});
