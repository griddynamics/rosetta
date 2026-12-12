/** Engine additions of the dig/lookup session: onRecord, byte windows, area matching. FR-TRNS-0091, 0092, 0043. */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { AreaMatcher } from "../../../../../src/commands/transcript/engine/area-match.js";
import { areaScope } from "../../../../../src/commands/transcript/engine/area-scope.js";
import { parseArea } from "../../../../../src/commands/transcript/engine/area.js";
import type { RawEntry } from "../../../../../src/commands/transcript/dialects/types.js";
import { readJsonl } from "../../../../../src/commands/transcript/session/jsonl.js";
import { WarningSink } from "../../../../../src/commands/transcript/engine/warnings.js";
import type { AreaItem, PhysKey, SessionFile } from "../../../../../src/commands/transcript/types.js";
import { fakeDialect } from "../../../../fixtures/transcript/fake-dialect.js";
import { runState } from "../state/helpers.js";

const items = (text: string): AreaItem[] => parseArea(text) as AreaItem[];
const key = (n: number): PhysKey => [0, n, 0];

describe("Sink.onRecord", () => {
  it("fires once per entry: zero facts once, two facts once, with the owner thread", async () => {
    const base = fakeDialect();
    const dialect = {
      ...base,
      facts: (e: RawEntry, st: Parameters<typeof base.facts>[1]) => {
        const t = (e.record as { type: string }).type;
        if (t === "meta") return [];
        const one = base.facts(e, st);
        return t === "msg" ? [...one, ...one] : one;
      },
    };
    const seen: Array<[string, number, string]> = [];
    const onEntry: string[] = [];
    await runState([{ id: "t1", records: [{ type: "meta" }, { type: "msg", dir: "sent" }, { type: "prompt", text: "hi" }] }], {
      dialect, profile: "search",
      sinks: [{ onEntry: (e) => void onEntry.push(e.pos), onRecord: (e, facts, _v, owner) => void seen.push([e.pos, facts.length, owner]) }],
    });
    expect(seen).toEqual([["1", 0, "t1"], ["2", 2, "t1"], ["3", 1, "t1"]]);
    expect(onEntry).toEqual(["2", "2", "3"]);
  });
});

describe("byte windows on the JSONL reader", () => {
  it("reads from start to end, numbers lines from startLine and leaves the file's line count alone", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-win-"));
    try {
      const file = path.join(dir, "a.jsonl");
      const lines = ['{"a":1}', '{"a":2}', '{"a":3}', '{"a":4}'];
      fs.writeFileSync(file, lines.join("\n") + "\n");
      const f: SessionFile = { index: 0, path: file, bytes: 0, thread: "t", kind: "main", window: { start: 8, end: 24, startLine: 2 } };
      const got: RawEntry[] = [];
      for await (const e of readJsonl(f, new WarningSink())) got.push(e);
      expect(got.map((e) => [e.line, e.offset, (e.record as { a: number }).a])).toEqual([[2, 8, 2], [3, 16, 3]]);
      expect(f.lines).toBeUndefined();
      const whole: SessionFile = { index: 0, path: file, bytes: 0, thread: "t", kind: "main" };
      for await (const e of readJsonl(whole, new WarningSink())) void e;
      expect(whole.lines).toBe(4);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("AreaMatcher", () => {
  it("a same-family range holds the positions between its ends; first matching item wins", () => {
    const m = new AreaMatcher(items("main:2-3,main"));
    expect([1, 2, 3, 4].map((n) => m.firstMatch("main", String(n), key(n)))).toEqual([1, 0, 0, 1]);
    expect(m.firstMatch("s0000000a", "1", key(1))).toBe(-1);
  });
  it("a mixed-form range holds the entries between its end entries; ends that never appear are missing", () => {
    const m = new AreaMatcher(items("main:f1l1-3"));
    const order: Array<[string, PhysKey]> = [["f1l1", [0, 1, 0]], ["0", [0, 2, 0]], ["1", [0, 3, 0]], ["3", [0, 5, 0]], ["4", [0, 6, 0]]];
    expect(order.map(([p, k]) => m.firstMatch("main", p, k))).toEqual([0, 0, 0, 0, -1]);
    expect(m.missing()).toEqual([]);
    expect(m.reversed()).toBeNull();
    const open = new AreaMatcher(items("main:f1l1-9"));
    open.firstMatch("main", "f1l1", [0, 1, 0]);
    expect(open.missing()).toEqual(["main:9"]);
  });
  it("D6: end entries in reverse physical order are invalid_area, after the read", () => {
    const m = new AreaMatcher(items("main:5-f1l2"));
    m.firstMatch("main", "f1l2", [0, 2, 0]);
    m.firstMatch("main", "5", [0, 9, 0]);
    expect(m.reversed()?.code).toBe("invalid_area");
  });
  it("lists single positions and range ends that have no entry", () => {
    const m = new AreaMatcher(items("main:7,main:1-2"));
    m.firstMatch("main", "1", key(1));
    expect(m.missing()).toEqual(["main:7", "main:2"]);
  });
});

describe("areaScope", () => {
  const info = (nativeId: string, start: string, parent?: string) => ({ nativeId, files: [0], start, ...(parent ? { parent } : {}) });
  const session = { files: [{ index: 0, path: "x", bytes: 0, kind: "main" as const, thread: "m" }], heads: [], threads: [info("m", "2026-01-01T00:00:00Z"), info("a", "2026-01-01T00:01:00Z"), info("b", "2026-01-01T00:02:00Z")] };
  it("reads the area threads and every thread before the last of them; main alone for a main area; all when no area", () => {
    const sc = (a: string) => areaScope(session, items(a)) as Exclude<ReturnType<typeof areaScope>, { code: string }>;
    expect([...sc("main").scope!]).toEqual(["m"]);
    const b = sc("main").aliasOf("b");
    expect([...sc(b).scope!]).toEqual(["m", "a", "b"]);
    expect([...sc(sc("main").aliasOf("a")).scope!]).toEqual(["m", "a"]);
    expect(sc("").scope).toBeUndefined();
  });
});
