/**
 * JSONL entry reader shared by the line-per-record dialects: parses lines, skips and counts bad
 * ones, and records the file's line count. FR-TRNS-0037 (malformed_line once per file, incomplete
 * last line skipped and counted there), FR-TRNS-0060 (lines per file).
 */
import { malformedLineMessage, oversizeLineMessage } from "../errors.js";
import type { RawEntry } from "../dialects/types.js";
import type { SessionFile, Warnings } from "../types.js";
import { MAX_LINE_BYTES, readLines } from "./line-reader.js";

export interface JsonlOptions {
  /** Position of a record; default is the 1-based line number. */
  pos?: (line: number, record: unknown) => string;
  /** Ref text of a line for warnings; default is the line number. */
  ref?: (line: number) => string;
  /** Thread of every record of the file. Default: `f.thread`. */
  thread?: string;
  /** Line cap in bytes; default MAX_LINE_BYTES. */
  maxLineBytes?: number;
}

export async function* readJsonl(f: SessionFile, w: Warnings, opts: JsonlOptions = {}): AsyncGenerator<RawEntry> {
  const thread = opts.thread ?? f.thread;
  let lines = 0;
  const cap = opts.maxLineBytes ?? MAX_LINE_BYTES;
  for await (const l of readLines(f.path, {
    maxLineBytes: cap,
    ...(f.window?.start !== undefined ? { start: f.window.start } : {}),
    ...(f.window?.end !== undefined ? { end: f.window.end } : {}),
    ...(f.window?.startLine !== undefined ? { startLine: f.window.startLine } : {}),
  })) {
    lines = l.line;
    if (l.oversize !== undefined) {
      w.add({ code: "malformed_line", message: oversizeLineMessage(l.line, l.oversize, cap), key: String(f.index), first_ref: opts.ref?.(l.line) ?? String(l.line), count: 1 });
      continue;
    }
    if (l.text.trim() === "") continue;
    let record: unknown;
    try {
      record = JSON.parse(l.text);
    } catch {
      w.add({
        code: "malformed_line",
        message: malformedLineMessage(l.line),
        key: String(f.index),
        first_ref: opts.ref?.(l.line) ?? String(l.line),
        count: 1,
      });
      continue;
    }
    yield {
      file: f.index,
      line: l.line,
      offset: l.offset,
      pos: opts.pos?.(l.line, record) ?? String(l.line),
      phys: [f.index, l.line, 0],
      record,
      ...(thread !== undefined ? { thread } : {}),
    };
  }
  // a window read sees only part of the file: its line count is not the file's (FR-TRNS-0060)
  if (f.window === undefined) f.lines = lines;
}
