// Lines and byte columns as the protocol defines them: lines end at "\n", and
// a column is a 1-based byte offset in the UTF-8 encoding of its line.

export class LineMap {
  readonly text: string;
  readonly starts: number[];

  constructor(text: string) {
    this.text = text;
    this.starts = [0];
    for (let index = text.indexOf("\n"); index !== -1; index = text.indexOf("\n", index + 1)) {
      this.starts.push(index + 1);
    }
  }

  /** The 1-based line of a UTF-16 offset. */
  line(offset: number): number {
    let low = 0;
    let high = this.starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((this.starts[middle] ?? 0) <= offset) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return low + 1;
  }

  /** The 1-based byte column of a UTF-16 offset. */
  column(offset: number): number {
    const start = this.starts[this.line(offset) - 1] ?? 0;
    return Buffer.byteLength(this.text.slice(start, offset), "utf8") + 1;
  }

  /** The text of a 1-based line, without its "\n". */
  lineText(line: number): string {
    const start = this.starts[line - 1] ?? this.text.length;
    const next = this.starts[line];
    return this.text.slice(start, next === undefined ? this.text.length : next - 1);
  }

  get count(): number {
    return this.starts.length;
  }
}
