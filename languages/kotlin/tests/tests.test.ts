import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeOne, testList } from "./helpers.ts";

// @verifies scn.kotlinadapter.9490f244a9de.unit
test("reports test classes and the methods JUnit runs", async () => {
  const file = await analyzeOne(
    "app/src/test/kotlin/com/coloc/shop/CartTest.kt",
    [
      "package com.coloc.shop",
      "",
      "class CartTest {",
      "    // @verifies scn.cart.1.unit",
      "    @Test fun addsItem() {}",
      "    @org.junit.Test fun removesItem() {}",
      "    @ParameterizedTest fun addsCount(count: Int) {}",
      "    fun helper() {}",
      "    @Test private fun hidden() {}",
      "    @Test fun `pays by card`() {}",
      "    companion object {",
      "        @Test fun shared() {}",
      "    }",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(testList(file), [
    "suite com.coloc.shop.CartTest",
    "test com.coloc.shop.CartTest|addsItem",
    "test com.coloc.shop.CartTest|removesItem",
    "test com.coloc.shop.CartTest|addsCount",
    "test com.coloc.shop.CartTest|pays by card",
  ]);
  assert.deepEqual(file.annotations.map((annotation) => annotation.binding), [{ test: 1 }]);
});

// @verifies scn.kotlinadapter.7029bfaf2501.unit
test("titles nested test classes by their binary names", async () => {
  const nested = await analyzeOne(
    "app/src/test/kotlin/com/coloc/shop/CheckoutTest.kt",
    [
      "package com.coloc.shop",
      "",
      "class CheckoutTest {",
      "    @Test",
      "    fun pays() {}",
      "",
      "    inner class Refunds {",
      "        @Test",
      "        fun refundsCard() {}",
      "    }",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(testList(nested), [
    "suite com.coloc.shop.CheckoutTest",
    "test com.coloc.shop.CheckoutTest|pays",
    "suite com.coloc.shop.CheckoutTest$Refunds",
    "test com.coloc.shop.CheckoutTest$Refunds|refundsCard",
  ]);
  assert.deepEqual(
    nested.tests.map((entry) => [entry.line, entry.endLine]),
    [[3, 11], [4, 5], [7, 10], [8, 9]],
  );
  const plain = await analyzeOne("app/src/test/kotlin/SmokeTest.kt", "class SmokeTest {\n    @Test fun starts() {}\n}\n");
  assert.deepEqual(testList(plain), ["suite SmokeTest", "test SmokeTest|starts"]);
});

test("reports no tests in objects, interfaces, or top-level functions", async () => {
  const file = await analyzeOne(
    "app/src/test/kotlin/shop/Shared.kt",
    ["object Fixtures {\n    @Test fun a() {}\n}", "interface Contract {\n    @Test fun b() {}\n}", "@Test fun c() {}"].join("\n"),
  );
  assert.deepEqual(testList(file), []);
});
