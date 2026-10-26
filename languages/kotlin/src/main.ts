// The stele-kotlin language adapter: one protocol request on standard input,
// one response on standard output.
import { readFileSync } from "node:fs";
import { answer } from "./answer.ts";

/** @implements req.kotlinadapter.4944ca1f476c Speak the protocol on standard input and output */
function main(): void {
  void answer(readFileSync(0, "utf8")).then(({ code, output }) => {
    process.stdout.write(output);
    process.exitCode = code;
  });
}

main();
