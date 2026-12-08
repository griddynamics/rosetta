/**
 * Streaming, byte-offset line reader for session JSONL files.
 * NFR-TRNS-0001 (flag "r" only), NFR-TRNS-0002 (bounded memory: one 64 KB chunk plus the current
 * line plus one pending line), FR-TRNS-0037 (incomplete last line), FR-TRNS-0091 (`end` cap).
 */
import * as fs from "node:fs";

export interface Line {
  /** Decoded UTF-8 text without the line terminator (`\n` or `\r\n`). */
  text: string;
  /** 1-based line number; counted from `startLine` (default 1) at the first line read. */
  line: number;
  /** Byte offset of the first byte of the line in the file. */
  offset: number;
  /** True for the final line yielded by this read. */
  last: boolean;
  /** False when the line is not terminated by `\n` (file or `end` cut it off). */
  complete: boolean;
}

export interface ReadLinesOptions {
  /** Byte offset where reading starts; must be the start of a line. Default 0. */
  start?: number;
  /** Byte offset (exclusive) where reading stops. Default: end of file. */
  end?: number;
  /** Line number assigned to the first line read. Default 1. */
  startLine?: number;
}

const CHUNK_SIZE = 64 * 1024;
const LF = 0x0a;
const CR = 0x0d;

interface RawLine {
  text: string;
  line: number;
  offset: number;
  complete: boolean;
}

function decode(parts: Buffer[], complete: boolean, line: number, offset: number): RawLine {
  const buf = parts.length === 1 ? parts[0] : Buffer.concat(parts);
  let len = buf.length;
  if (complete && len > 0 && buf[len - 1] === CR) len -= 1;
  return { text: buf.toString("utf8", 0, len), line, offset, complete };
}

export async function* readLines(path: string, opts: ReadLinesOptions = {}): AsyncGenerator<Line> {
  const start = opts.start ?? 0;
  const end = opts.end;
  if (end !== undefined && end <= start) return;
  const stream = fs.createReadStream(path, {
    flags: "r",
    start,
    ...(end !== undefined ? { end: end - 1 } : {}),
    highWaterMark: CHUNK_SIZE,
  });

  let parts: Buffer[] = [];
  let lineStart = start;
  let lineNo = opts.startLine ?? 1;
  let pending: RawLine | undefined;

  try {
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      let from = 0;
      for (;;) {
        const nl = chunk.indexOf(LF, from);
        if (nl === -1) {
          if (from < chunk.length) parts.push(from === 0 ? chunk : chunk.subarray(from));
          break;
        }
        parts.push(chunk.subarray(from, nl));
        const lineBytes = parts.reduce((n, b) => n + b.length, 0);
        const raw = decode(parts, true, lineNo, lineStart);
        parts = [];
        if (pending) yield { ...pending, last: false };
        pending = raw;
        lineNo += 1;
        lineStart += lineBytes + 1;
        from = nl + 1;
      }
    }
    if (parts.length > 0) {
      const raw = decode(parts, false, lineNo, lineStart);
      parts = [];
      if (pending) yield { ...pending, last: false };
      pending = raw;
    }
    if (pending) yield { ...pending, last: true };
  } finally {
    stream.destroy();
  }
}
