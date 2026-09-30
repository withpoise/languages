// A deterministic gzip-compressed tar archive of regular files, and its reader.
import { gunzipSync, gzipSync } from "node:zlib";

export interface ArchiveFile {
  /** The member's name, such as package/manifest.json. */
  name: string;
  content: Buffer;
  executable: boolean;
}

/** 1985-10-26T08:15:00Z, the fixed time npm also uses; some tools reject time 0. */
export const fixedTime = 499162500;
const block = 512;

function octal(value: number, width: number): string {
  return value.toString(8).padStart(width - 1, "0") + "\0";
}

function header(file: ArchiveFile): Buffer {
  const name = Buffer.from(file.name, "utf8");
  if (name.length > 100 || file.name.startsWith("/") || file.name.split("/").includes("..")) {
    throw new Error(`release: cannot archive ${file.name}: the name must be relative and at most 100 bytes`);
  }
  const buffer = Buffer.alloc(block);
  name.copy(buffer, 0);
  buffer.write(octal(file.executable ? 0o755 : 0o644, 8), 100, "ascii");
  buffer.write(octal(0, 8), 108, "ascii");
  buffer.write(octal(0, 8), 116, "ascii");
  buffer.write(octal(file.content.length, 12), 124, "ascii");
  buffer.write(octal(fixedTime, 12), 136, "ascii");
  buffer.write("        ", 148, "ascii");
  buffer.write("0", 156, "ascii");
  buffer.write("ustar\0", 257, "ascii");
  buffer.write("00", 263, "ascii");
  let sum = 0;
  for (const byte of buffer) {
    sum += byte;
  }
  buffer.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, "ascii");
  return buffer;
}

/**
 * Writes regular files in byte order of their names, with a fixed time,
 * owner 0, group 0, and mode 0644 or 0755, compressed with a gzip header
 * without a timestamp and a fixed operating system.
 *
 * @implements req.releaseartifacts.b422e7af9d5f Write the asset deterministically
 */
export function writeArchive(files: ArchiveFile[]): Buffer {
  const sorted = [...files].sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)));
  const parts: Buffer[] = [];
  for (const [index, file] of sorted.entries()) {
    if (index > 0 && sorted[index - 1]?.name === file.name) {
      throw new Error(`release: ${file.name} is archived twice`);
    }
    parts.push(header(file), file.content, Buffer.alloc((block - (file.content.length % block)) % block));
  }
  parts.push(Buffer.alloc(2 * block));
  const compressed = gzipSync(Buffer.concat(parts), { level: 9 });
  compressed.writeUInt32LE(0, 4);
  compressed[9] = 3;
  return compressed;
}

export interface ArchiveMember extends ArchiveFile {
  mode: number;
  mtime: number;
  uid: number;
  gid: number;
  type: string;
}

function field(buffer: Buffer, start: number, length: number): string {
  const text = buffer.subarray(start, start + length).toString("utf8");
  const end = text.indexOf("\0");
  return (end === -1 ? text : text.slice(0, end)).trim();
}

/** Reads every member of a gzip-compressed ustar archive, in archive order. */
export function readArchive(archive: Buffer): ArchiveMember[] {
  const data = gunzipSync(archive);
  const members: ArchiveMember[] = [];
  for (let offset = 0; offset + block <= data.length; ) {
    const head = data.subarray(offset, offset + block);
    if (head.every((byte) => byte === 0)) {
      break;
    }
    const prefix = field(head, 345, 155);
    const name = (prefix === "" ? "" : `${prefix}/`) + field(head, 0, 100);
    const size = Number.parseInt(field(head, 124, 12), 8);
    const mode = Number.parseInt(field(head, 100, 8), 8);
    const content = Buffer.from(data.subarray(offset + block, offset + block + size));
    members.push({
      name,
      content,
      executable: (mode & 0o111) !== 0,
      mode,
      mtime: Number.parseInt(field(head, 136, 12), 8),
      uid: Number.parseInt(field(head, 108, 8), 8),
      gid: Number.parseInt(field(head, 116, 8), 8),
      type: String.fromCharCode(head[156] ?? 0),
    });
    offset += block + Math.ceil(size / block) * block;
  }
  return members;
}
