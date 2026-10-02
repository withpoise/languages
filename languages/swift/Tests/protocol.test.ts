import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeFiles, exchange, writeProject } from "./helpers.ts";

// @verifies scn.swiftadapter.e47ea3df184e.e2e
test("describes Swift with its extension", () => {
  const result = exchange('{"protocolVersion":1,"operation":"describe"}');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    protocolVersion: 1,
    adapter: { name: "stele-swift", version: "0.1.0" },
    protocolVersions: [1],
    languages: [{ id: "swift", extensions: [".swift"] }],
  });
});

// @verifies scn.swiftadapter.533437eedc96.e2e
test("refuses another protocol version before its fields", () => {
  const result = exchange('{"protocolVersion": 2, "operation": "analyze", "fieldOfAFutureVersion": true}');
  assert.equal(result.status, 2);
  const response = JSON.parse(result.stdout) as { protocolVersions: number[]; error: { code: string } };
  assert.deepEqual(response.protocolVersions, [1]);
  assert.equal(response.error.code, "unsupported-version");
});

test("refuses unknown fields, duplicated fields, unsorted tags, and paths outside the root", () => {
  const requests = [
    '{"protocolVersion":1,"operation":"describe","extra":1}',
    '{"protocolVersion":1,"protocolVersion":1,"operation":"describe"}',
    '{"protocolVersion":1.0,"operation":"describe"}',
    '{"protocolVersion":1,"operation":"analyze","root":"/r","tags":["verifies","implements"],"files":[{"path":"a.swift"}]}',
    '{"protocolVersion":1,"operation":"analyze","root":"/r","tags":[],"files":[{"path":"a/../../b.swift"}]}',
    '{"protocolVersion":1,"operation":"analyze","root":"/r","tags":[],"files":[{"path":"a.swift"},{"path":"a.swift"}]}',
    '{"protocolVersion":1,"operation":"analyze","root":"r","tags":[],"files":[{"path":"a.swift"}]}',
  ];
  for (const request of requests) {
    const result = exchange(request);
    assert.equal(result.status, 2, request);
    assert.equal((JSON.parse(result.stdout) as { error: { code: string } }).error.code, "invalid-request", request);
  }
});

// @verifies scn.swiftadapter.a7d326807fbf.e2e
test("answers the same bytes whatever the order of the files", () => {
  const files = {
    "Sources/Cart/Item.swift": "public struct Item {}\n",
    "Tests/CartTests/CartTests.swift": "import Testing\n@Test func adds() {}\n",
    "Sources/Cart/Cart.swift": "// @implements req.cart.0a1b2c3d4e5f\npublic struct Cart {}\n",
  };
  const root = writeProject({ "Package.swift": "let package = Package(name: \"Cart\", targets: [])\n" });
  const forward = analyzeFiles(root, files).stdout;
  const reversed = analyzeFiles(root, Object.fromEntries(Object.entries(files).reverse())).stdout;
  assert.equal(forward, reversed);
  const response = JSON.parse(forward) as { files: { path: string }[] };
  assert.deepEqual(
    response.files.map((file) => file.path),
    ["Sources/Cart/Cart.swift", "Sources/Cart/Item.swift", "Tests/CartTests/CartTests.swift"],
  );
});
