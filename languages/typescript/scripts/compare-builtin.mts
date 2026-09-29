// Compares this adapter with the scanner built into Stele core on a real
// repository, before core switches over (stele-languages#2):
//
//   node scripts/compare-builtin.mts --root <repository> --stele <stele executable>
//
// For every @implements and @verifies anchor that `stele index` reports in a
// TypeScript or JavaScript file, it compares the built-in selector with the
// declaration name or title path this adapter binds the same annotation to,
// and prints a Markdown summary with every difference.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { analyze } from "../src/analyze.ts";
import type { AnalyzedFile, FileResult, Title } from "../src/protocol.ts";

interface IndexAnchor {
  id: string;
  annotation: string;
  kind: string;
  path: string;
  line: number;
  selector: string | null;
}

function option(name: string): string {
  const index = process.argv.indexOf(name);
  const value = index === -1 ? undefined : process.argv[index + 1];
  if (value === undefined) {
    throw new Error(`usage: compare-builtin.mts --root <repository> --stele <stele executable>`);
  }
  return value;
}

const root = path.resolve(option("--root"));
const stele = path.resolve(option("--stele"));
const index = spawnSync(stele, ["index", "--all", "--json", "--root", root], { encoding: "utf8", maxBuffer: 1 << 28 });
if (index.status !== 0) {
  throw new Error(`stele index failed: ${index.stderr}`);
}
const extensions = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const anchors = ((JSON.parse(index.stdout) as { anchors: IndexAnchor[] }).anchors ?? []).filter((anchor) =>
  extensions.includes(path.extname(anchor.path)),
);
const files = [...new Set(anchors.map((anchor) => anchor.path))].sort();
const response = analyze({ root, tags: ["implements", "verifies"], files: files.map((file) => ({ path: file })) }) as {
  files: FileResult[];
};
const analyzed = new Map(
  response.files.filter((file): file is AnalyzedFile => "declarations" in file).map((file) => [file.path, file]),
);

const titleText = (titles: Title[]): string[] => titles.map((title) => title.title ?? "?");

/** The names this adapter's binding can be selected by: a declaration's name and its last segment, or a test's title path and own title. */
function adapterNames(file: AnalyzedFile, anchor: IndexAnchor): { shown: string; accepted: string[] } | null {
  const annotation = file.annotations.find(
    (candidate) => candidate.line === anchor.line && candidate.tag === anchor.annotation && candidate.text.startsWith(anchor.id),
  );
  if (annotation === undefined) {
    return { shown: "(no annotation)", accepted: [] };
  }
  const binding = annotation.binding;
  if (binding === null) {
    return null;
  }
  if ("declaration" in binding) {
    const name = file.declarations[binding.declaration]?.name ?? "";
    return { shown: name, accepted: [name, name.slice(name.lastIndexOf(".") + 1)] };
  }
  const titles = titleText(file.tests[binding.test]?.titlePath ?? []);
  return { shown: titles.join(" › "), accepted: [titles.join(" "), titles.at(-1) ?? ""] };
}

const rows: string[] = [];
const counts = { same: 0, adapterOnly: 0, builtinOnly: 0, different: 0, unanalyzed: 0 };
for (const anchor of anchors) {
  const file = analyzed.get(anchor.path);
  if (file === undefined) {
    counts.unanalyzed++;
    rows.push(`| \`${anchor.path}:${String(anchor.line)}\` | ${anchor.selector ?? "—"} | file error | not analyzed |`);
    continue;
  }
  const names = adapterNames(file, anchor);
  if (names === null && anchor.selector === null) {
    counts.same++;
  } else if (names === null) {
    counts.builtinOnly++;
    rows.push(`| \`${anchor.path}:${String(anchor.line)}\` | ${anchor.selector ?? "—"} | — | only the built-in scanner binds it |`);
  } else if (anchor.selector === null) {
    counts.adapterOnly++;
    rows.push(`| \`${anchor.path}:${String(anchor.line)}\` | — | ${names.shown} | only the adapter binds it |`);
  } else if (names.accepted.includes(anchor.selector)) {
    counts.same++;
  } else {
    counts.different++;
    rows.push(`| \`${anchor.path}:${String(anchor.line)}\` | ${anchor.selector} | ${names.shown} | different |`);
  }
}

console.log(`## ${path.basename(root)}\n`);
console.log(
  `${String(anchors.length)} anchors in ${String(files.length)} files: ${String(counts.same)} agree, ` +
    `${String(counts.adapterOnly)} bound only by the adapter, ${String(counts.builtinOnly)} only by the built-in scanner, ` +
    `${String(counts.different)} different, ${String(counts.unanalyzed)} in files the adapter could not analyze.\n`,
);
if (rows.length > 0) {
  console.log("| Anchor | Built-in selector | Adapter binding | Result |\n|---|---|---|---|");
  console.log(rows.join("\n"));
}
