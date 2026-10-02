import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeFiles, analyzeOne, analyzeText, declarationLines, testLines, writeProject } from "./helpers.ts";

// @verifies scn.swiftadapter.b64cda26c2fd.e2e
test("classifies test files by their folders and names", () => {
  const source = "import Testing\n@Test func adds() {}\n";
  const response = analyzeText({
    "Sources/Cart/Cart.swift": source,
    "Sources/Cart/CartTesting.swift": source,
    "Tests/CartTests/Totals.swift": source,
    "ShopUITests/Launch.swift": source,
    "Shop/CheckoutTests.swift": source,
  });
  const summary = response.files.map((file) => {
    assert.ok(!("error" in file), JSON.stringify(file));
    return `${file.path} ${file.role} ${String(file.tests.length)} ${file.declarations.map((declaration) => declaration.name).join(",")}`;
  });
  assert.deepEqual(summary, [
    "Shop/CheckoutTests.swift test 1 adds",
    "ShopUITests/Launch.swift test 1 adds",
    "Sources/Cart/Cart.swift code 0 adds",
    "Sources/Cart/CartTesting.swift code 0 adds",
    "Tests/CartTests/Totals.swift test 1 adds",
  ]);
});

test("reports a file of another language as unsupported", () => {
  const [file] = analyzeText({ "Sources/Cart/cart.m": "int x;\n" }).files;
  assert.deepEqual(file, {
    path: "Sources/Cart/cart.m",
    error: { code: "unsupported", message: "the extension .m belongs to no language of the adapter" },
  });
});

// @verifies scn.swiftadapter.dab51fa84500.e2e
test("names members after their type and extension", () => {
  const file = analyzeOne(
    "Sources/Cart/Cart.swift",
    [
      "public struct Cart {",
      "    // @implements req.cart.0a1b2c3d4e5f Add one item",
      "    public func add(_ item: Item) {}",
      "    // @implements req.cart.1a2b3c4d5e6f Add several items",
      "    public func add(_ items: [Item]) {}",
      "    private var items: [Item] = []",
      "    init() {}",
      "}",
      "extension Cart {",
      "    var total: Int { items.count }",
      "}",
      "actor Ledger {",
      "    enum Entry {",
      "        case debit",
      "    }",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(declarationLines(file), [
    "type Cart true 1",
    "method Cart.add true 3",
    "method Cart.add true 5",
    "property Cart.items false 6",
    "method Cart.init false 7",
    "namespace Cart false 9",
    "property Cart.total false 10",
    "class Ledger false 12",
    "enum Ledger.Entry false 13",
  ]);
  assert.deepEqual(
    file.annotations.map((annotation) => annotation.binding),
    [{ declaration: 1 }, { declaration: 2 }],
  );
});

test("exports through public extensions and protocols, never through internal types", () => {
  const file = analyzeOne(
    "Sources/Cart/Access.swift",
    [
      "public extension Cart {",
      "    func clear() {}",
      "}",
      "public protocol Pricing {",
      "    func price() -> Int",
      "}",
      "struct Hidden {",
      "    public func visible() {}",
      "}",
      "open class Base {",
      "    open func run() {}",
      "    package func pack() {}",
      "    public private(set) var count = 0",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(declarationLines(file), [
    "namespace Cart true 1",
    "method Cart.clear true 2",
    "interface Pricing true 4",
    "method Pricing.price true 5",
    "type Hidden false 7",
    "method Hidden.visible false 8",
    "class Base true 10",
    "method Base.run true 11",
    "method Base.pack false 12",
    "property Base.count true 13",
  ]);
});

// @verifies scn.swiftadapter.f871f0ca2923.e2e
test("reports SwiftUI views and property-wrapper members from their attributes", () => {
  const file = analyzeOne(
    "Shop/CartView.swift",
    [
      "import SwiftUI",
      "",
      "// @implements req.shop.0a1b2c3d4e5f Show the cart",
      "@MainActor",
      "struct CartView: View {",
      "    @State",
      "    private var count = 0",
      "    var body: some View {",
      '        Text("\\(count)")',
      "    }",
      "}",
      "",
      "#Preview {",
      "    CartView()",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(declarationLines(file), ["type CartView false 4", "property CartView.count false 6", "property CartView.body false 8"]);
  assert.deepEqual(file.annotations[0]?.binding, { declaration: 0 });
});

// @verifies scn.swiftadapter.0be271d5917d.e2e
test("reports declarations of every conditional-compilation branch", () => {
  const file = analyzeOne(
    "Sources/Cart/Totals.swift",
    ["#if DEBUG", "func debugTotal() {}", "#else", "func releaseTotal() {}", "#endif"].join("\n"),
  );
  assert.deepEqual(declarationLines(file), ["function debugTotal false 2", "function releaseTotal false 4"]);
});

test("reports top-level constants and variables, one per bound name, and skips tuples and local declarations", () => {
  const file = analyzeOne(
    "Sources/Cart/Values.swift",
    [
      "let limit = 3, floor = 1",
      "var current = 0",
      "let (a, b) = (1, 2)",
      "typealias Price = Int",
      "func total() -> Int {",
      "    func helper() -> Int { 1 }",
      "    return helper()",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(declarationLines(file), [
    "constant floor false 1",
    "constant limit false 1",
    "variable current false 2",
    "type Price false 4",
    "function total false 5",
  ]);
});

// @verifies scn.swiftadapter.2fe4a7087ece.e2e
test("reports Swift Testing suites, nested suites, and global tests", () => {
  const file = analyzeOne(
    "Tests/CartTests/Totals.swift",
    [
      "import Testing",
      "",
      '@Suite("Totals") struct TotalsTests {',
      "    // @verifies scn.cart.0a1b2c3d4e5f.unit",
      '    @Test("sums prices") func sumsPrices() {}',
      "    @Test(arguments: [1, 2]) func adds(count: Int) {}",
      "    struct Discounts {",
      "        @Test func appliesCoupon() {}",
      "    }",
      "}",
      "",
      "@Test func emptyCart() {}",
    ].join("\n"),
  );
  assert.deepEqual(testLines(file), [
    "suite TotalsTests",
    "test TotalsTests / sumsPrices()",
    "test TotalsTests / adds(count:)",
    "suite TotalsTests / Discounts",
    "test TotalsTests / Discounts / appliesCoupon()",
    "test emptyCart()",
  ]);
  assert.ok(file.tests.every((entry) => entry.titlePath.every((title) => title.template === undefined)));
  assert.deepEqual(file.annotations[0]?.binding, { test: 1 });
});

// @verifies scn.swiftadapter.d6732da48881.e2e
test("reports tests that an extension adds to a suite", () => {
  const file = analyzeOne(
    "Tests/CartTests/Rounding.swift",
    [
      "import Testing",
      "extension TotalsTests {",
      "    @Test func roundsDown() {}",
      "}",
      "extension Shop.Checkout {",
      "    @Test func pays() {}",
      "    @Test func refunds(_ amount: Int, to account: String) {}",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(testLines(file), [
    "suite TotalsTests",
    "test TotalsTests / roundsDown()",
    "suite Shop / Checkout",
    "test Shop / Checkout / pays()",
    "test Shop / Checkout / refunds(_:to:)",
  ]);
});

// @verifies scn.swiftadapter.5bf98103b618.e2e
test("reports only the methods XCTest runs", () => {
  const file = analyzeOne(
    "Tests/CartTests/CartTests.swift",
    [
      "import XCTest",
      "final class CartTests: XCTestCase {",
      "    func testAddsItem() {}",
      "    func testPays() async throws {}",
      "    func helper() {}",
      "    func testWith(_ count: Int) {}",
      "    static func testShared() {}",
      "    private func testHidden() {}",
      "}",
      "class Basket {",
      "    func testNothing() {}",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(testLines(file), ["suite CartTests", "test CartTests / testAddsItem", "test CartTests / testPays"]);
});

// @verifies scn.swiftadapter.96d350bd9620.e2e
test("recognizes a subclass of a suite declared in the same file", () => {
  const file = analyzeOne(
    "Tests/CheckoutTests/PaymentTests.swift",
    [
      "import XCTest",
      "class CheckoutCase: XCTestCase {}",
      "final class PaymentTests: CheckoutCase {",
      "    func testRefunds() {}",
      "}",
      "extension PaymentTests {",
      "    func testVoids() {}",
      "}",
      "final class ReceiptTests: SharedCase {",
      "    func testPrints() {}",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(testLines(file), [
    "suite CheckoutCase",
    "suite PaymentTests",
    "test PaymentTests / testRefunds",
    "suite PaymentTests",
    "test PaymentTests / testVoids",
  ]);
});

// @verifies scn.swiftadapter.db6e8940e79e.e2e
test("ignores annotations in strings and regular expressions", () => {
  const file = analyzeOne(
    "Sources/Cart/Strings.swift",
    [
      'let plain = "// @implements req.cart.000000000001"',
      'let multi = """',
      "    // @implements req.cart.000000000002",
      '    """',
      'let raw = #"// @implements req.cart.000000000003"#',
      "let pattern = /@implements req/",
      "/// @implements req.cart.0a1b2c3d4e5f Read only from comments",
      "func parse() {}",
    ].join("\n"),
  );
  assert.deepEqual(
    file.annotations.map((annotation) => [annotation.text, annotation.line, annotation.binding]),
    [["req.cart.0a1b2c3d4e5f Read only from comments", 7, { declaration: 4 }]],
  );
  assert.equal(file.declarations[4]?.name, "parse");
});

// @verifies scn.swiftadapter.0d1ba72f4331.e2e
test("binds across comments but not across seven blank lines", () => {
  const file = analyzeOne(
    "Sources/Cart/Binding.swift",
    [
      "// @implements req.cart.0a1b2c3d4e5f",
      "/// Adds an item.",
      "/* A block",
      "   comment. */",
      "func add() {}",
      "// @implements req.cart.1a2b3c4d5e6f",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "func far() {}",
    ].join("\n"),
  );
  assert.deepEqual(
    file.annotations.map((annotation) => annotation.binding),
    [{ declaration: 0 }, null],
  );
});

// @verifies scn.swiftadapter.6f0496b08569.e2e
test("keeps byte columns in block comments and CRLF files", () => {
  const file = analyzeOne("Sources/Cart/Crlf.swift", ["import Cart", "/* café @implements req.cart.1 */", "func add() {}", ""].join("\r\n"));
  assert.deepEqual(file.annotations, [
    { tag: "implements", text: "req.cart.1", line: 2, column: 10, binding: { declaration: 0 } },
  ]);
  assert.deepEqual(declarationLines(file), ["function add false 3"]);
});

// @verifies scn.swiftadapter.ca3b9efbe389.e2e
test("analyzes unsaved content instead of the file on disk", () => {
  const root = writeProject({ "Sources/Cart/Cart.swift": "func add() {}\n" });
  const onDisk = analyzeFiles(root, { "Sources/Cart/Cart.swift": null }).response.files[0];
  assert.ok(onDisk !== undefined && "declarations" in onDisk);
  assert.deepEqual(onDisk.declarations.map((declaration) => declaration.name), ["add"]);
  const unsaved = analyzeFiles(root, { "Sources/Cart/Cart.swift": "func remove() {}\n" }).response.files[0];
  assert.ok(unsaved !== undefined && "declarations" in unsaved);
  assert.deepEqual(unsaved.declarations.map((declaration) => declaration.name), ["remove"]);
});

// @verifies scn.swiftadapter.c9899363d09c.e2e
test("reports a syntax error and analyzes the other files", () => {
  const root = writeProject({
    "Sources/Cart/Broken.swift": "import Cart\n\nfunc total() {\n",
    "Sources/Cart/Cart.swift": "public struct Cart {}\n",
  });
  const { response } = analyzeFiles(root, {
    "Sources/Cart/Broken.swift": null,
    "Sources/Cart/Cart.swift": null,
    "Sources/Cart/Missing.swift": null,
  });
  const [broken, cart, missing] = response.files;
  assert.ok(broken !== undefined && "error" in broken);
  assert.equal(broken.error.code, "syntax");
  assert.equal(broken.error.line, 3);
  assert.ok(cart !== undefined && "declarations" in cart);
  assert.deepEqual(declarationLines(cart), ["type Cart true 1"]);
  assert.ok(missing !== undefined && "error" in missing);
  assert.deepEqual(missing.error, { code: "unreadable", message: "the file does not exist" });
});
