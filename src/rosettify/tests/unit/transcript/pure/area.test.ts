/** Area grammar. FR-TRNS-0092.AC1-AC5 (parse and compare), AC2 alias check, next. */
import { describe, it, expect } from "vitest";
import { checkAliases, formatItem, nextArea, parseArea, splitArea } from "../../../../src/commands/transcript/engine/area.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import type { AreaItem } from "../../../../src/commands/transcript/types.js";

const ok = (raw: string | string[]): AreaItem[] => {
  const r = parseArea(raw);
  if (r instanceof TranscriptError) throw new Error(r.detail);
  return r;
};
const bad = (raw: string | string[]): TranscriptError => {
  const r = parseArea(raw);
  if (!(r instanceof TranscriptError)) throw new Error("expected an error");
  return r;
};

describe("parseArea", () => {
  it("FR-TRNS-0092.AC1: whole thread, single ref and range items", () => {
    expect(ok("main:100-140,s01e9dd6b:1-30,s4f1c2a9b")).toEqual([
      { alias: "main", from: "100", to: "140" },
      { alias: "s01e9dd6b", from: "1", to: "30" },
      { alias: "s4f1c2a9b" },
    ]);
    expect(ok("main:7")).toEqual([{ alias: "main", from: "7" }]);
  });
  it("accepts commas, spaces and arrays, in any mix", () => {
    const expected = [{ alias: "main" }, { alias: "s01e9dd6b" }, { alias: "main", from: "2" }];
    expect(ok("main, s01e9dd6b  main:2")).toEqual(expected);
    expect(ok(["main", "s01e9dd6b,main:2"])).toEqual(expected);
    expect(splitArea(" , ")).toEqual([]);
    expect(ok("")).toEqual([]);
  });
  it("accepts 16 and 64 hex aliases", () => {
    expect(ok(`s${"a".repeat(16)},s${"b".repeat(64)}`)).toHaveLength(2);
    expect(bad(`s${"a".repeat(12)}`).code).toBe("invalid_area");
  });
  it("FR-TRNS-0092.AC4: a reversed range is invalid_area naming the item", () => {
    const e = bad("main:40-10");
    expect(e.code).toBe("invalid_area");
    expect(e.usage).toBe(true);
    expect(e.detail).toContain("main:40-10");
  });
  it("FR-TRNS-0092.AC5: Codex mixed forms pass the parse (ordered after the read)", () => {
    expect(ok("main:f1l1-3")).toEqual([{ alias: "main", from: "f1l1", to: "3" }]);
    expect(ok("main:3-f1l1")).toHaveLength(1);
  });
  it("accepts VS Code part positions and a bare end including parts", () => {
    expect(ok("main:2.5-2")).toEqual([{ alias: "main", from: "2.5", to: "2" }]);
    expect(bad("main:3.1-2").code).toBe("invalid_area");
  });
  it("malformed items are invalid_area naming the item", () => {
    for (const raw of ["bogus", "main:", "main:x", "main:1-2-3", "main:1-", "main:-1", ":5", "Main", "main:1:2"]) {
      const e = bad(raw);
      expect(e.code, raw).toBe("invalid_area");
      expect(e.detail, raw).toContain(raw);
    }
  });
  it("an error in a later item is reported even when earlier ones are fine", () => {
    expect(bad("main:1-2 s01e9dd6b:9-3").detail).toContain("s01e9dd6b:9-3");
  });
});

describe("checkAliases", () => {
  it("FR-TRNS-0092.AC2: an alias the session lacks is invalid_area naming it", () => {
    const items = ok("main:1-3,s01e9dd6b:4");
    expect(checkAliases(items, new Set(["main", "s01e9dd6b"]))).toBeNull();
    const e = checkAliases(items, new Set(["main"]));
    expect(e?.code).toBe("invalid_area");
    expect(e?.detail).toContain("s01e9dd6b:4");
  });
});

describe("formatItem / nextArea", () => {
  it("round-trips items", () => {
    const raw = "main:100-140,s01e9dd6b:3,s4f1c2a9b";
    expect(ok(raw).map(formatItem).join(",")).toBe(raw);
  });
  it("narrows a range to start at the first entry not returned", () => {
    expect(nextArea(ok("main:1-17"), { thread: "main", pos: "7" })).toBe("main:7-17");
  });
  it("keeps the items after the one holding the entry", () => {
    const items = ok("main:1-10,s01e9dd6b:4,s4f1c2a9b:1-3");
    expect(nextArea(items, { thread: "main", pos: "10" })).toBe("main:10,s01e9dd6b:4,s4f1c2a9b:1-3");
    expect(nextArea(items, { thread: "s01e9dd6b", pos: "4" })).toBe("s01e9dd6b:4,s4f1c2a9b:1-3");
    expect(nextArea(items, { thread: "s4f1c2a9b", pos: "2" })).toBe("s4f1c2a9b:2-3");
  });
  it("a whole-thread item needs the last position", () => {
    const items = ok("s01e9dd6b");
    expect(nextArea(items, { thread: "s01e9dd6b", pos: "5" }, "40")).toBe("s01e9dd6b:5-40");
    expect(nextArea(items, { thread: "s01e9dd6b", pos: "40" }, "40")).toBe("s01e9dd6b:40");
    expect(() => nextArea(items, { thread: "s01e9dd6b", pos: "5" })).toThrow(/lastPos/);
  });
  it("uses the ref alone when no item holds it", () => {
    expect(nextArea(ok("main:1-3"), { thread: "main", pos: "9" })).toBe("main:9");
  });
  it("matches a range whose ends cannot be ordered against the ref", () => {
    expect(nextArea(ok("main:f1l1-3"), { thread: "main", pos: "2" })).toBe("main:2-3");
  });
});
