import assert from "node:assert/strict";
import { test } from "node:test";
import { includedProjects } from "../src/dependencies.ts";
import { analyzed, analyzeProject, writeProject } from "./helpers.ts";

function dependencyList(file: ReturnType<typeof analyzed>): string[] {
  return file.dependencies.map((dependency) => `${dependency.specifier} -> ${String(dependency.resolved)}`);
}

// @verifies scn.kotlinadapter.9f9877aa0ce3.unit
test("resolves imports to package folders across modules", async () => {
  const root = writeProject({
    "settings.gradle.kts": 'rootProject.name = "Coloc"\ninclude(":app")\ninclude(\n    ":core:data",\n)\n',
    "core/data/src/main/kotlin/com/coloc/data/Repo.kt": "package com.coloc.data\n\nclass Repo\n",
    "app/src/main/kotlin/com/coloc/shop/Cart.kt": "package com.coloc.shop\n\nclass Cart\n",
    "app/src/main/kotlin/com/coloc/shop/CartScreen.kt": [
      "package com.coloc.shop",
      "",
      "import com.coloc.data.Repo",
      "import com.coloc.data.*",
      "import com.coloc.shop.Cart.Companion.empty",
      "import com.coloc.sdk.Client",
      "import kotlinx.coroutines.flow.Flow",
      "import androidx.compose.runtime.Composable",
      "import org.junit.Test as JTest",
      "",
      "fun CartScreen() {}",
    ].join("\n"),
  });
  const response = await analyzeProject(root, ["app/src/main/kotlin/com/coloc/shop/CartScreen.kt"]);
  assert.deepEqual(dependencyList(analyzed(response.files[0])), [
    "com.coloc.data.Repo -> core/data/src/main/kotlin/com/coloc/data",
    "com.coloc.data.* -> core/data/src/main/kotlin/com/coloc/data",
    "com.coloc.shop.Cart.Companion.empty -> app/src/main/kotlin/com/coloc/shop",
    "com.coloc.sdk.Client -> null",
    "kotlinx.coroutines.flow.Flow -> null",
    "androidx.compose.runtime.Composable -> null",
    "org.junit.Test -> null",
  ]);
  assert.deepEqual(response.inputs, ["settings.gradle.kts"]);
});

test("searches main before a test's own source set, and the file's own module first", async () => {
  const root = writeProject({
    "settings.gradle": "include ':app', ':lib'\n",
    "app/src/main/kotlin/com/coloc/shop/Cart.kt": "package com.coloc.shop\n",
    "app/src/test/kotlin/com/coloc/shop/CartTest.kt": "package com.coloc.shop\n\nimport com.coloc.shop.Cart\nimport com.coloc.testing.FakeRepo\n",
    "app/src/test/kotlin/com/coloc/testing/FakeRepo.kt": "package com.coloc.testing\n",
    "lib/src/main/java/com/coloc/shop/Legacy.kt": "package com.coloc.shop\n",
  });
  const response = await analyzeProject(root, ["app/src/test/kotlin/com/coloc/shop/CartTest.kt"]);
  assert.deepEqual(dependencyList(analyzed(response.files[0])), [
    "com.coloc.shop -> app/src/main/kotlin/com/coloc/shop",
    "com.coloc.shop.Cart -> app/src/main/kotlin/com/coloc/shop",
    "com.coloc.testing.FakeRepo -> app/src/test/kotlin/com/coloc/testing",
  ]);
  assert.deepEqual(response.inputs, ["settings.gradle"]);
});

// @verifies scn.kotlinadapter.910bd0a82b64.unit
test("resolves a test's package to the code it tests", async () => {
  const root = writeProject({
    "app/src/main/kotlin/com/coloc/shop/Cart.kt": "package com.coloc.shop\n\nclass Cart\n",
    "app/src/test/kotlin/com/coloc/shop/CartTest.kt": "package com.coloc.shop\n\nclass CartTest\n",
    "shared/src/commonMain/kotlin/com/coloc/price/Price.kt": "package com.coloc.price\n",
    "shared/src/commonTest/kotlin/com/coloc/price/PriceTest.kt": "package com.coloc.price\n",
  });
  const response = await analyzeProject(root, [
    "app/src/main/kotlin/com/coloc/shop/Cart.kt",
    "app/src/test/kotlin/com/coloc/shop/CartTest.kt",
    "shared/src/commonTest/kotlin/com/coloc/price/PriceTest.kt",
  ]);
  const [code, testFile, common] = response.files.map(analyzed);
  assert.deepEqual(dependencyList(code!), []);
  assert.deepEqual(dependencyList(testFile!), ["com.coloc.shop -> app/src/main/kotlin/com/coloc/shop"]);
  assert.deepEqual(dependencyList(common!), ["com.coloc.price -> shared/src/commonMain/kotlin/com/coloc/price"]);
  assert.deepEqual(response.inputs, []);
});

// @verifies scn.kotlinadapter.33dbbfd1e723.unit
test("reads nothing without an import or a test package", async () => {
  const root = writeProject({
    "settings.gradle.kts": 'include(":app")\n',
    "app/src/main/kotlin/com/coloc/shop/Cart.kt": "package com.coloc.shop\n\nclass Cart\n",
  });
  const response = await analyzeProject(root, ["app/src/main/kotlin/com/coloc/shop/Cart.kt"]);
  assert.deepEqual(dependencyList(analyzed(response.files[0])), []);
  assert.deepEqual(response.inputs, []);
});

test("reads include literals and never leaves the root", () => {
  assert.deepEqual(
    includedProjects(
      [
        'include(":app", ":core:data")',
        "include ':feature:cart'",
        'includeBuild("build-logic")',
        'include("../outside")',
        'rootProject.name = "include"',
      ].join("\n"),
    ),
    ["app", "core/data", "feature/cart"],
  );
});
