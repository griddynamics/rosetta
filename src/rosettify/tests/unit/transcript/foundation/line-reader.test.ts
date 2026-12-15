/**
 * Unit tests for session/line-reader.ts. NFR-TRNS-0001, NFR-TRNS-0002, FR-TRNS-0037, FR-TRNS-0091.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { readLines, type Line } from "../../../../src/commands/transcript/session/line-reader.js";
import { syntheticId, SYNTHETIC_ID_PATTERN } from "../../../fixtures/transcript/ids.js";
import { replay } from "../../../../src/commands/transcript/dialects/copilot-vscode-replay.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { readJsonl } from "../../../../src/commands/transcript/session/jsonl.js";

const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-review-"));
  cleanups.push(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
const bytes = (r: unknown): number => Buffer.byteLength(JSON.stringify(r));
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-linereader-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function write(content: string | Buffer, name = "f.jsonl"): string {
  const p = path.join(dir, name);
  fs.writeFileSync(p, content);
  return p;
}
async function collect(p: string, opts?: Parameters<typeof readLines>[1]): Promise<Line[]> {
  const out: Line[] = [];
  for await (const l of readLines(p, opts)) out.push(l);
  return out;
}

describe("readLines", () => {
  it("splits lines with byte offsets and 1-based numbers; trailing newline adds no line", async () => {
    const p = write("ab\ncde\nf\n");
    const lines = await collect(p);
    expect(lines.map((l) => [l.text, l.line, l.offset, l.complete, l.last])).toEqual([
      ["ab", 1, 0, true, false],
      ["cde", 2, 3, true, false],
      ["f", 3, 7, true, true],
    ]);
  });

  it("yields nothing for an empty file", async () => {
    expect(await collect(write(""))).toEqual([]);
  });

  it("keeps empty lines", async () => {
    const lines = await collect(write("a\n\nb\n"));
    expect(lines.map((l) => l.text)).toEqual(["a", "", "b"]);
    expect(lines[2].offset).toBe(3);
  });

  it("strips a trailing CR and counts it in the offsets", async () => {
    const lines = await collect(write("ab\r\ncd\r\nef\r\n"));
    expect(lines.map((l) => l.text)).toEqual(["ab", "cd", "ef"]);
    expect(lines.map((l) => l.offset)).toEqual([0, 4, 8]);
  });

  it("FR-TRNS-0037: last line without newline is complete:false and last:true", async () => {
    const lines = await collect(write('{"a":1}\n{"b":'));
    expect(lines).toHaveLength(2);
    expect(lines[0].complete).toBe(true);
    expect(lines[1]).toMatchObject({ text: '{"b":', complete: false, last: true, offset: 8 });
  });

  it("does not strip CR from an incomplete last line", async () => {
    const lines = await collect(write("a\nb\r"));
    expect(lines[1]).toMatchObject({ text: "b\r", complete: false });
  });

  it("decodes multibyte characters that straddle chunk boundaries", async () => {
    const euro = "€"; // 3 bytes; 65536 is not a multiple of 3, so the 64 KB boundary splits a character
    const long = euro.repeat(50_000);
    const emoji = "\u{1F600}".repeat(30_000); // 4 bytes each
    const p = write(`${long}\n${emoji}\nend\n`);
    const lines = await collect(p);
    expect(lines.map((l) => l.text)).toEqual([long, emoji, "end"]);
    expect(lines[1].offset).toBe(Buffer.byteLength(long) + 1);
    expect(lines[2].offset).toBe(Buffer.byteLength(long) + 1 + Buffer.byteLength(emoji) + 1);
  });

  it("reads a line larger than one chunk without a newline inside it", async () => {
    const big = "x".repeat(300_000);
    const lines = await collect(write(`${big}\nsmall`));
    expect(lines[0].text.length).toBe(300_000);
    expect(lines[1]).toMatchObject({ text: "small", complete: false, offset: 300_001 });
  });

  it("a CRLF pair split across chunks is stripped", async () => {
    const first = "y".repeat(65_535); // CR is byte 65_536, i.e. the last byte of chunk 1; LF opens chunk 2
    const lines = await collect(write(`${first}\r\nnext\r\n`));
    expect(lines.map((l) => l.text)).toEqual([first, "next"]);
  });

  it("start reads from a byte offset; startLine seeds the number", async () => {
    const p = write("ab\ncde\nf\n");
    const lines = await collect(p, { start: 3, startLine: 2 });
    expect(lines.map((l) => [l.text, l.line, l.offset])).toEqual([
      ["cde", 2, 3],
      ["f", 3, 7],
    ]);
    const dflt = await collect(p, { start: 7 });
    expect(dflt.map((l) => [l.text, l.line, l.offset, l.last])).toEqual([["f", 1, 7, true]]);
  });

  it("FR-TRNS-0091: end caps the read at a byte offset (exclusive)", async () => {
    const p = write("ab\ncde\nf\n");
    const lines = await collect(p, { start: 0, end: 7 });
    expect(lines.map((l) => l.text)).toEqual(["ab", "cde"]);
    expect(lines[1].last).toBe(true);
    expect(lines[1].complete).toBe(true);
  });

  it("FR-TRNS-0091: end inside a line yields it as incomplete; appended data after end is never read", async () => {
    const p = write("ab\ncde\nf\n");
    const lines = await collect(p, { end: 5 });
    expect(lines.map((l) => [l.text, l.complete])).toEqual([
      ["ab", true],
      ["cd", false],
    ]);
    const grown = write("ab\ncde\n");
    const len = fs.statSync(grown).size;
    fs.appendFileSync(grown, "later\n");
    const capped = await collect(grown, { end: len });
    expect(capped.map((l) => l.text)).toEqual(["ab", "cde"]);
  });

  it("end <= start yields nothing", async () => {
    const p = write("ab\ncd\n");
    expect(await collect(p, { start: 3, end: 3 })).toEqual([]);
    expect(await collect(p, { start: 4, end: 2 })).toEqual([]);
  });

  it("start at end of file yields nothing", async () => {
    const p = write("ab\n");
    expect(await collect(p, { start: 3 })).toEqual([]);
  });

  it("NFR-TRNS-0001: leaves the file and its directory untouched", async () => {
    const p = write("a\nb\n");
    const before = fs.statSync(p);
    const names = fs.readdirSync(dir);
    await collect(p);
    const after = fs.statSync(p);
    expect(after.mtimeMs).toBe(before.mtimeMs);
    expect(after.size).toBe(before.size);
    expect(fs.readdirSync(dir)).toEqual(names);
  });

  it("rejects when the file does not exist", async () => {
    await expect(collect(path.join(dir, "missing.jsonl"))).rejects.toThrow();
  });

  it("stops early when the consumer breaks out", async () => {
    const p = write("a\nb\nc\n");
    const seen: string[] = [];
    for await (const l of readLines(p)) {
      seen.push(l.text);
      break;
    }
    expect(seen).toEqual(["a"]);
  });
});

describe("synthetic ids", () => {
  it("are deterministic and match the fixture pattern", () => {
    expect(syntheticId(0)).toBe("00000000-0000-4000-8000-000000000000");
    expect(syntheticId(255)).toBe("00000000-0000-4000-8000-0000000000ff");
    expect(SYNTHETIC_ID_PATTERN.test(syntheticId(12345))).toBe(true);
    expect(() => syntheticId(-1)).toThrow(RangeError);
  });
});

describe("line cap (FR-TRNS-0037, NFR-TRNS-0002)", () => {
  const cap = 100;
  it("readLines yields a line over the cap empty with its byte length, and keeps the line numbers and offsets after it", async () => {
    const f = path.join(tmp(), "a.jsonl");
    fs.writeFileSync(f, `{"a":1}\n${"x".repeat(250)}\n{"b":2}\n${"y".repeat(150)}`);
    const out = [];
    for await (const l of readLines(f, { maxLineBytes: cap })) out.push(l);
    expect(out.map((l) => [l.line, l.offset, l.text === "" ? "" : "text", l.oversize, l.complete])).toEqual([
      [1, 0, "text", undefined, true], [2, 8, "", 250, true], [3, 259, "text", undefined, true], [4, 267, "", 150, false],
    ]);
    expect(out[3]!.last).toBe(true);
  });
  it("a line exactly at the cap is kept", async () => {
    const f = path.join(tmp(), "b.jsonl");
    fs.writeFileSync(f, "z".repeat(cap) + "\n");
    const out = [];
    for await (const l of readLines(f, { maxLineBytes: cap })) out.push(l);
    expect(out[0]!.text).toHaveLength(cap);
  });
  it("readJsonl skips an oversize line with a malformed_line warning and goes on", async () => {
    const f = path.join(tmp(), "c.jsonl");
    fs.writeFileSync(f, `{"a":1}\n${"x".repeat(250)}\n{"b":2}\n`);
    const w = new WarningSink();
    const got = [];
    for await (const e of readJsonl({ index: 0, path: f, bytes: 0, thread: "t", kind: "main" } as never, w, { maxLineBytes: cap })) got.push(e.record);
    expect(got).toEqual([{ a: 1 }, { b: 2 }]);
    const m = w.list();
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ code: "malformed_line", first_ref: "2" });
    expect(m[0]!.message).toContain("250 bytes");
  });
  it("the VS Code replay skips an oversize line as malformed", async () => {
    const f = path.join(tmp(), "d.jsonl");
    fs.writeFileSync(f, `${JSON.stringify({ kind: 0, v: { requests: [] } })}\n${"x".repeat(300)}\n`);
    const w = new WarningSink();
    const r = await replay(f, w, undefined, cap);
    expect(r.state).toBeDefined();
    expect(w.list()[0]).toMatchObject({ code: "malformed_line", first_ref: "2" });
  });
});
