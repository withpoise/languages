// The stele-kotlin language adapter: one protocol request on standard input,
// one response on standard output.
import { readFileSync } from "node:fs";
import { answer } from "./answer.ts";

void answer(readFileSync(0, "utf8")).then(({ code, output }) => {
  process.stdout.write(output);
  process.exitCode = code;
});
