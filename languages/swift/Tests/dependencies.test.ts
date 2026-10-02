import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeFiles, type AnalyzedFile, writeProject } from "./helpers.ts";

function analyzed(file: unknown): AnalyzedFile {
  assert.ok(typeof file === "object" && file !== null && "dependencies" in file, JSON.stringify(file));
  return file as AnalyzedFile;
}

// @verifies scn.swiftadapter.1788b35cdf91.e2e
test("resolves module imports to target folders", () => {
  const root = writeProject({
    "Package.swift": [
      "// swift-tools-version:6.0",
      "import PackageDescription",
      "",
      "let targets: [Target] = [",
      '    .target(name: "Cart"),',
      '    .target(name: "Pricing", path: "Modules/Pricing"),',
      '    .testTarget(name: "CartTests", dependencies: ["Cart"]),',
      "]",
      "let package = Package(",
      '    name: "Shop",',
      '    dependencies: [.package(path: "Packages/Core")],',
      "    targets: targets",
      ")",
    ].join("\n"),
    "Sources/Cart/": "",
    "Modules/Pricing/": "",
    "Tests/CartTests/": "",
    "Packages/Core/Package.swift": 'import PackageDescription\nlet package = Package(name: "Core", targets: [.target(name: "Core")])\n',
    "Packages/Core/Sources/Core/": "",
  });
  const { response } = analyzeFiles(root, {
    "Tests/CartTests/CartTests.swift": [
      "import Cart",
      "@testable import Pricing",
      "import struct Cart.Item",
      "import Foundation",
      "#if canImport(Core)",
      "import Core",
      "#endif",
    ].join("\n"),
  });
  const file = analyzed(response.files[0]);
  assert.deepEqual(
    file.dependencies.map((dependency) => [dependency.specifier, dependency.kind, dependency.line, dependency.resolved]),
    [
      ["Cart", "static", 1, "Sources/Cart"],
      ["Pricing", "static", 2, "Modules/Pricing"],
      ["Cart.Item", "static", 3, "Sources/Cart"],
      ["Foundation", "static", 4, null],
      ["Core", "static", 6, "Packages/Core/Sources/Core"],
    ],
  );
  assert.deepEqual(response.inputs, ["Package.swift", "Packages/Core/Package.swift"]);
});

// @verifies scn.swiftadapter.eadfedba5cfd.e2e
test("resolves nothing and reads nothing without a manifest or an import", () => {
  const app = writeProject({ "Pricing/": "" });
  const appResponse = analyzeFiles(app, { "Shop/ContentView.swift": "import SwiftUI\nimport Pricing\n" }).response;
  assert.deepEqual(
    analyzed(appResponse.files[0]).dependencies.map((dependency) => dependency.resolved),
    [null, null],
  );
  assert.deepEqual(appResponse.inputs, []);

  const library = writeProject({ "Package.swift": 'let package = Package(name: "Cart", targets: [.target(name: "Cart")])\n', "Sources/Cart/": "" });
  const libraryResponse = analyzeFiles(library, { "Sources/Cart/Cart.swift": "public struct Cart {}\n" }).response;
  assert.deepEqual(analyzed(libraryResponse.files[0]).dependencies, []);
  assert.deepEqual(libraryResponse.inputs, []);
});

test("uses the nearest manifest and SwiftPM's other source folders", () => {
  const root = writeProject({
    "Package.swift": 'let package = Package(name: "Root", targets: [.target(name: "Root")])\n',
    "Packages/Billing/Package.swift": 'let package = Package(name: "Billing", targets: [.target(name: "Billing"), .target(name: "Missing")])\n',
    "Packages/Billing/src/Billing/": "",
  });
  const { response } = analyzeFiles(root, { "Packages/Billing/src/Billing/Invoice.swift": "import Billing\nimport Missing\nimport Root\n" });
  assert.deepEqual(
    analyzed(response.files[0]).dependencies.map((dependency) => dependency.resolved),
    ["Packages/Billing/src/Billing", null, null],
  );
  assert.deepEqual(response.inputs, ["Packages/Billing/Package.swift"]);
});

test("never lists a requested manifest as an input, and reads its unsaved content", () => {
  const root = writeProject({
    "Package.swift": 'let package = Package(name: "Cart", targets: [.target(name: "Cart")])\n',
    "Sources/Cart/": "",
    "Sources/Pricing/": "",
  });
  const { response } = analyzeFiles(root, {
    "Package.swift": 'let package = Package(name: "Cart", targets: [.target(name: "Pricing")])\n',
    "Sources/Cart/Cart.swift": "import Cart\nimport Pricing\n",
  });
  assert.deepEqual(
    analyzed(response.files[1]).dependencies.map((dependency) => dependency.resolved),
    [null, "Sources/Pricing"],
  );
  assert.deepEqual(response.inputs, []);
});
