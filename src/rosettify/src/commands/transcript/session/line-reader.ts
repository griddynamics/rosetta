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
  /** Set when the line is longer than the cap: its bytes were dropped, `text` is empty and this is its byte length. */
  oversize?: number;
}

export interface ReadLinesOptions {
  /** Byte offset where reading starts; must be the start of a line. Default 0. */
  start?: number;
  /** Byte offset (exclusive) where reading stops. Default: end of file. */
  end?: number;
  /** Line number assigned to the first line read. Default 1. */
  startLine?: number;
  /** Longest line kept, in bytes; a longer line is yielded empty with `oversize` set. Default MAX_LINE_BYTES. */
  maxLineBytes?: number;
}

/** A single line longer than this is skipped, not held in memory (64 MB). */
export const MAX_LINE_BYTES = 64 * 1024 * 1024;

const CHUNK_SIZE = 64 * 1024;
const LF = 0x0a;
const CR = 0x0d;

interface RawLine {
  text: string;
  line: number;
  offset: number;
  complete: boolean;
  oversize?: number;
}

function decode(parts: Buffer[], complete: boolean, line: number, offset: number, dropped?: number): RawLine {
  if (dropped !== undefined) return { text: "", line, offset, complete, oversize: dropped };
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

  const cap = opts.maxLineBytes ?? MAX_LINE_BYTES;
  let parts: Buffer[] = [];
  let curBytes = 0;
  let dropping = false;
  const take = (piece: Buffer): void => {
    curBytes += piece.length;
    if (dropping) return;
    if (curBytes > cap) {
      dropping = true;
      parts = [];
    } else parts.push(piece);
  };
  let lineStart = start;
  let lineNo = opts.startLine ?? 1;
  let pending: RawLine | undefined;

  try {
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      let from = 0;
      for (;;) {
        const nl = chunk.indexOf(LF, from);
        if (nl === -1) {
          if (from < chunk.length) take(from === 0 ? chunk : chunk.subarray(from));
          break;
        }
        take(chunk.subarray(from, nl));
        const lineBytes = curBytes;
        const raw = decode(parts, true, lineNo, lineStart, dropping ? curBytes : undefined);
        parts = [];
        curBytes = 0;
        dropping = false;
        if (pending) yield { ...pending, last: false };
        pending = raw;
        lineNo += 1;
        lineStart += lineBytes + 1;
        from = nl + 1;
      }
    }
    if (parts.length > 0 || dropping) {
      const raw = decode(parts, false, lineNo, lineStart, dropping ? curBytes : undefined);
      parts = [];
      if (pending) yield { ...pending, last: false };
      pending = raw;
    }
    if (pending) yield { ...pending, last: true };
  } finally {
    stream.destroy();
  }
}
