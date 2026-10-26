import assert from "node:assert/strict";
import { test } from "node:test";
import { describe } from "../src/analyze.ts";
import { answer } from "../src/answer.ts";

// @verifies scn.kotlinadapter.c6987c34b12d.unit
test("describes Kotlin with its extensions", async () => {
  assert.deepEqual(describe(), {
    protocolVersion: 1,
    adapter: { name: "stele-kotlin", version: "0.1.0" },
    protocolVersions: [1],
    languages: [{ id: "kotlin", extensions: [".kt", ".kts"] }],
  });
  const { code, output } = await answer('{"protocolVersion":1,"operation":"describe"}');
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(output), describe());
});

// @verifies scn.kotlinadapter.2670c9f7ae87.unit
test("refuses another protocol version before its other fields", async () => {
  const { code, output } = await answer('{"protocolVersion": 2, "operation": "analyze", "fieldOfAFutureVersion": true}');
  assert.equal(code, 2);
  const response = JSON.parse(output) as { protocolVersions: number[]; error: { code: string } };
  assert.deepEqual(response.protocolVersions, [1]);
  assert.equal(response.error.code, "unsupported-version");
});

test("refuses invalid requests before reading any file", async () => {
  for (const request of [
    "[]",
    '{"protocolVersion":1,"operation":"lint"}',
    '{"protocolVersion":1,"operation":"analyze","root":"work","tags":[],"files":[{"path":"a.kt"}]}',
    '{"protocolVersion":1,"operation":"analyze","root":"/work","tags":[],"files":[{"path":"../a.kt"}]}',
    '{"protocolVersion":1,"operation":"analyze","root":"/work","tags":[],"files":[{"path":"a.kt"}],"extra":1}',
  ]) {
    const { code, output } = await answer(request);
    assert.equal(code, 2, request);
    assert.match(JSON.parse(output).error.code as string, /^(invalid-request|unsupported-operation)$/u);
  }
});

// @verifies scn.kotlinadapter.e19b3c6b8db9.unit
test("answers the same bytes whatever the order of the files", async () => {
  const files = [
    { path: "app/src/main/kotlin/shop/Item.kt", content: "package shop\n\ndata class Item(val id: String)\n" },
    { path: "app/src/test/kotlin/shop/CartTest.kt", content: "package shop\n\nclass CartTest {\n    @Test\n    fun adds() {}\n}\n" },
    { path: "app/src/main/kotlin/shop/Cart.kt", content: "package shop\n\n// @implements req.cart.1\nclass Cart\n" },
  ];
  const request = (order: typeof files) => JSON.stringify({ protocolVersion: 1, operation: "analyze", root: "/work", tags: ["implements"], files: order });
  const forward = await answer(request(files));
  const reversed = await answer(request([...files].reverse()));
  assert.equal(forward.code, 0);
  assert.equal(forward.output, reversed.output);
  const paths = (JSON.parse(forward.output) as { files: { path: string }[] }).files.map((file) => file.path);
  assert.deepEqual(paths, ["app/src/main/kotlin/shop/Cart.kt", "app/src/main/kotlin/shop/Item.kt", "app/src/test/kotlin/shop/CartTest.kt"]);
});
