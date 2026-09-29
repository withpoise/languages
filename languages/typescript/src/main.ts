// The stele-typescript language adapter: one protocol request on standard
// input, one response on standard output.
import { readFileSync } from "node:fs";
import { analyze, describe } from "./analyze.ts";
import { parseRequest, protocolVersion, RequestError } from "./protocol.ts";

/**
 * Answers one request: its response and exit code, or the refusal.
 *
 * @implements req.typescriptadapter.f5f52063323f Speak the protocol
 */
function answer(input: string): { code: number; output: object } {
  try {
    const request = parseRequest(input);
    return { code: 0, output: request.operation === "describe" ? describe() : analyze(request) };
  } catch (error) {
    if (error instanceof RequestError) {
      return { code: 2, output: { protocolVersions: [protocolVersion], error: { code: error.code, message: error.message } } };
    }
    throw error;
  }
}

const { code, output } = answer(readFileSync(0, "utf8"));
process.stdout.write(`${JSON.stringify(output)}\n`);
process.exitCode = code;
