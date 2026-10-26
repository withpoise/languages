// One protocol exchange: the request text in, the response bytes and exit
// code out.
import { analyze, describe } from "./analyze.ts";
import { parseRequest, protocolVersion, RequestError } from "./protocol.ts";

/**
 * Answers one request: the bytes to write and the exit code, or the refusal.
 *
 * @implements req.kotlinadapter.ab78968758a0 Speak the protocol and answer deterministically
 */
export async function answer(input: string): Promise<{ code: number; output: string }> {
  let output: object;
  let code = 0;
  try {
    const request = parseRequest(input);
    output = request.operation === "describe" ? describe() : await analyze(request);
  } catch (error) {
    if (!(error instanceof RequestError)) {
      throw error;
    }
    code = 2;
    output = { protocolVersions: [protocolVersion], error: { code: error.code, message: error.message } };
  }
  return { code, output: `${JSON.stringify(output)}\n` };
}

