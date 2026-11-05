import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { firstSyntaxError, parse } from "../src/parser.ts";

const grammar = path.resolve(import.meta.dirname, "..", "grammar");

test("the committed grammar is the one its record names", () => {
  const record = JSON.parse(readFileSync(path.join(grammar, "grammar.json"), "utf8")) as { file: string; sha256: string; commit: string };
  assert.match(record.commit, /^[0-9a-f]{40}$/u);
  const digest = createHash("sha256").update(readFileSync(path.join(grammar, record.file))).digest("hex");
  assert.equal(digest, record.sha256);
});

test("the grammar parses current Kotlin", async () => {
  const sources = [
    "fun f(x: Any) = when (x) { is String if x.isEmpty() -> 1 else -> 2 }",
    'val s = $$"""{"a": "$$x"}"""',
    "@JvmInline value class Id(val v: String)",
    "data object Empty",
    "expect fun now(): Long",
    "val r = 0..<10",
    'class A(@field:Json("x") val a: Int)',
    "enum class Color(val rgb: Int) {\n    RED(1) {\n        override fun f() = 1\n    },\n    GREEN(2) {\n        override fun f() = 2\n    };\n\n    abstract fun f(): Int\n}",
    "object Prices { val base = 1 }",
    "val runnable = object : Runnable { override fun run() {} }",
    "/* outer /* inner */ still */ fun a() {}",
    "#!/usr/bin/env kotlin\nprintln(1)",
  ];
  for (const source of sources) {
    const tree = await parse(source);
    assert.equal(firstSyntaxError(tree.rootNode)?.text, undefined, source);
    tree.delete();
  }
});

test("keeps annotation arguments when followed by a parenthesized expression or function type", async () => {
  for (const source of [
    'fun cast(value: Any) { @Suppress("UNCHECKED_CAST") (value as String) }',
    "typealias Callback = (@A() () -> Unit)?",
    "typealias Callback = (@A(1) () -> Unit)?",
  ]) {
    const tree = await parse(source);
    try {
      assert.equal(firstSyntaxError(tree.rootNode)?.text, undefined, source);
      assert.equal(tree.rootNode.descendantsOfType("constructor_invocation").length, 1, source);
    } finally {
      tree.delete();
    }
  }
});
