/** processingOrder (FR-TRNS-0051) and the JSONL reader (FR-TRNS-0037.AC3, 0060 lines). */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { processingOrder } from "../../../../../src/commands/transcript/engine/order.js";
import { WarningSink } from "../../../../../src/commands/transcript/engine/warnings.js";
import { readJsonl } from "../../../../../src/commands/transcript/session/jsonl.js";
import type { SessionFile, ThreadInfo } from "../../../../../src/commands/transcript/types.js";

const th = (nativeId: string, extra: Partial<ThreadInfo> = {}): ThreadInfo => ({ nativeId, files: [], ...extra });
const ids = (l: ThreadInfo[]) => l.map((t) => t.nativeId);

describe("processingOrder (FR-TRNS-0051)", () => {
  it("main first, then by start, then by native id", () => {
    const l = [th("b", { start: "2026-01-01T00:00:05Z" }), th("m"), th("a", { start: "2026-01-01T00:00:05Z" }), th("c", { start: "2026-01-01T00:00:01Z" })];
    expect(ids(processingOrder(l, "m"))).toEqual(["m", "c", "a", "b"]);
  });
  it("threads without a start come after those with one, ordered by id", () => {
    const l = [th("z"), th("y", { start: "2026-01-01T00:00:01Z" }), th("m"), th("x"), th("bad", { start: "nonsense" })];
    expect(ids(processingOrder(l, "m"))).toEqual(["m", "y", "bad", "x", "z"]);
  });
  it("ancestors come before descendants even when the child starts earlier", () => {
    const l = [
      th("m"), th("child", { parent: "parent", start: "2026-01-01T00:00:01Z" }),
      th("grand", { parent: "child", start: "2026-01-01T00:00:00Z" }), th("parent", { start: "2026-01-01T00:00:09Z" }),
    ];
    expect(ids(processingOrder(l, "m"))).toEqual(["m", "parent", "child", "grand"]);
  });
  it("a parent outside the list does not block, and a cycle still terminates", () => {
    expect(ids(processingOrder([th("m"), th("a", { parent: "gone" })], "m"))).toEqual(["m", "a"]);
    expect(ids(processingOrder([th("m"), th("a", { parent: "b" }), th("b", { parent: "a" })], "m")).sort()).toEqual(["a", "b", "m"]);
  });
  it("works without a main in the list", () => {
    expect(ids(processingOrder([th("b"), th("a")], undefined))).toEqual(["a", "b"]);
  });
});

describe("readJsonl (FR-TRNS-0037, FR-TRNS-0060)", () => {
  const withFile = async (text: string, fn: (f: SessionFile, p: string) => Promise<void>) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-jsonl-"));
    const p = path.join(dir, "a.jsonl");
    fs.writeFileSync(p, text);
    try {
      await fn({ index: 3, path: p, bytes: text.length, kind: "main" }, p);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
  it("0037.AC3: a last line cut mid-record is skipped and reported once with the count", async () => {
    await withFile('{"a":1}\n{"a":2}\n{"a":', async (f) => {
      const w = new WarningSink();
      const got: unknown[] = [];
      for await (const e of readJsonl(f, w)) got.push(e.record);
      expect(got).toEqual([{ a: 1 }, { a: 2 }]);
      expect(w.list()).toHaveLength(1);
      expect(w.list()[0]).toMatchObject({ code: "malformed_line", first_ref: "3", count: 1 });
      expect(f.lines).toBe(3);
    });
  });
  it("0037: bad lines count per file, first line wins; blank lines are ignored; positions and keys", async () => {
    await withFile('{"a":1}\nnope\n\n{"a":2}\nalso nope\r\n', async (f) => {
      const w = new WarningSink();
      const es = [];
      for await (const e of readJsonl(f, w, { pos: (n) => `p${n}`, ref: (n) => `r${n}`, thread: "t" })) es.push(e);
      expect(es.map((e) => [e.pos, e.line, e.thread, e.phys])).toEqual([["p1", 1, "t", [3, 1, 0]], ["p4", 4, "t", [3, 4, 0]]]);
      expect(w.list()).toEqual([expect.objectContaining({ code: "malformed_line", first_ref: "r2", count: 2 })]);
      expect(f.lines).toBe(5);
    });
  });
  it("a complete last record without a trailing newline is kept", async () => {
    await withFile('{"a":1}\n{"a":2}', async (f) => {
      const w = new WarningSink();
      let n = 0;
      for await (const _ of readJsonl(f, w)) n += 1;
      expect(n).toBe(2);
      expect(w.list()).toEqual([]);
    });
  });
  it("an empty file has zero lines", async () => {
    await withFile("", async (f) => {
      for await (const _ of readJsonl(f, new WarningSink())) throw new Error("no entries expected");
      expect(f.lines).toBe(0);
    });
  });
});
