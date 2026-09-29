// conformance/adapters.json: the adapters of this repository and how to
// build and start each one.

export interface AdapterEntry {
  language: string;
  build?: string[];
  command: string[];
}

function commandList(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every((part) => typeof part === "string" && part !== "")) {
    throw new Error(`${where} must be a non-empty list of arguments`);
  }
  return value as string[];
}

/** @implements req.conformanceharness.bb2433b10ded Read the adapters strictly */
export function parseAdapters(value: unknown): AdapterEntry[] {
  if (!Array.isArray(value)) {
    throw new Error("conformance/adapters.json must be a list");
  }
  const seen = new Set<string>();
  return value.map((item: unknown, index): AdapterEntry => {
    const where = `conformance/adapters.json[${String(index)}]`;
    if (typeof item !== "object" || item === null) {
      throw new Error(`${where} must be an object`);
    }
    const { language, build, command, ...rest } = item as Record<string, unknown>;
    if (Object.keys(rest).length > 0) {
      throw new Error(`${where}.${Object.keys(rest)[0] ?? ""} is not a field`);
    }
    if (typeof language !== "string" || !/^[a-z][a-z0-9-]*$/u.test(language) || seen.has(language)) {
      throw new Error(`${where}.language must be a new lowercase language id`);
    }
    seen.add(language);
    const entry: AdapterEntry = { language, command: commandList(command, `${where}.command`) };
    if (build !== undefined) {
      entry.build = commandList(build, `${where}.build`);
    }
    return entry;
  });
}
