/** dig on synthetic Claude sessions: two passes, area, level, budget, next, copies, persisted output. FR-TRNS-0030, 0040, 0043, 0051, 0090, 0091, 0092, 0022. */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { Thread, aliasOf, dig, digWithHook, mainWithCalls, session, textBlock, toolUse, usage } from "./helpers.js";
import { MAX_PERSISTED_BYTES } from "../../../../../src/commands/transcript/session/sidecars/persisted.js";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../../src/commands/transcript/output-types.js";

const refs = (r: { entries: Array<{ ref: string }> }): string[] => r.entries.map((e) => e.ref);

describe("0092 area", () => {
  it("AC1: threads, ranges and whole threads come back in item order, each entry once", async () => {
    const kid = new Thread(true, "aa11").plain("kid task").tick(1).assistant("k1", [textBlock("hello")], usage(1, 0, 0, 1)).tick(1).assistant("k2", [textBlock("bye")], usage(1, 0, 0, 1));
    const s = session({ main: mainWithCalls(3), subs: [{ agentId: "aa11", thread: kid }] });
    const a = aliasOf("aa11");
    const r = await dig({ agent: "claude", path: s.main, area: `main:2-4,${a}:2,${a}` });
    expect(r.ok).toBe(true);
    expect(refs(r.result!)).toEqual(["main:2", "main:3", "main:4", `${a}:2`, `${a}:1`, `${a}:3`]);
    const overlap = await dig({ agent: "claude", path: s.main, area: "main:3-4,main:2-3" });
    expect(refs(overlap.result!)).toEqual(["main:3", "main:4", "main:2"]);
  });
  it("AC2: an alias the session lacks is invalid_area naming it", async () => {
    const s = session({ main: mainWithCalls(1) });
    const r = await dig({ agent: "claude", path: s.main, area: "main:1,s0badbad0" });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("invalid_area");
    expect(r.error).toContain("s0badbad0");
  });
  it("AC3: a position beyond the file is listed under missing", async () => {
    const s = session({ main: mainWithCalls(1) });
    const r = await dig({ agent: "claude", path: s.main, area: "main:99999" });
    expect(r.result?.entries).toEqual([]);
    expect(r.result?.missing).toEqual(["main:99999"]);
  });
  it("AC4: start after end is invalid_area", async () => {
    const s = session({ main: mainWithCalls(1) });
    const r = await dig({ agent: "claude", path: s.main, area: "main:40-10" });
    expect(r.error).toContain("invalid_area");
  });
  it("a range returns entries of its own alias only and reads inside a main area need no subagent file (AC6 shape)", async () => {
    const kid = new Thread(true, "aa11").plain("kid task");
    const s = session({ main: mainWithCalls(2), subs: [{ agentId: "aa11", thread: kid }] });
    const r = await dig({ agent: "claude", path: s.main, area: "main:1-9" });
    expect(refs(r.result!).every((x) => x.startsWith("main:"))).toBe(true);
    expect(r.result?.entries.length).toBe(5);
  });
});

describe("0090 level and 0030 refs", () => {
  const big = Array.from({ length: 400 }, (_, i) => `w${i}`).join(" ");
  it("AC1: level defaults to truncated; full keeps the whole value", async () => {
    const s = session({ main: mainWithCalls(1, () => big, true) });
    const t = await dig({ agent: "claude", path: s.main, area: "main:3" });
    const f = await dig({ agent: "claude", path: s.main, area: "main:3", level: "full" });
    const textOf = (r: typeof t): unknown => JSON.stringify(r.result!.entries[0]!.record);
    expect(textOf(t)).toContain("$truncated");
    expect(textOf(f)).not.toContain("$truncated");
    expect(textOf(f)).toContain("w399");
  });
  it("0030.AC2: level overview is invalid_level", async () => {
    const s = session({ main: mainWithCalls(1) });
    const r = await dig({ agent: "claude", path: s.main, area: "main:1", level: "overview" });
    expect(r.error).toContain("invalid_level");
  });
  it("0030.AC1: an entry extract names has the same ref and type in dig; pair, tool and role sit beside the record", async () => {
    const s = session({ main: mainWithCalls(1) });
    const ex = (await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: s.main } as never) as unknown as { result: ExtractResult }).result;
    const call = ex.turns!["main"]![0]!.calls![0]! as { ref: string };
    const r = await dig({ agent: "claude", path: s.main, area: call.ref });
    expect(r.error).toBeNull();
    const e = r.result!.entries[0]!;
    expect(e.ref).toBe(call.ref);
    expect(e.type).toBe("assistant");
    expect(e.tool).toBe("Bash");
    expect(e.role).toBe("tool_call");
    expect(e.pair).toBe("main:3");
    expect((await dig({ agent: "claude", path: s.main, area: "main:3" })).result!.entries[0]).toMatchObject({ role: "tool_result", pair: "main:2" });
  });
  it("0040.AC1: refs are the same with a sidecar switch on", async () => {
    const kid = new Thread(true, "aa11").plain("kid task").tick(1).assistant("k1", [textBlock("x")], usage(1, 0, 0, 1));
    const s = session({ main: mainWithCalls(1), subs: [{ agentId: "aa11", thread: kid, meta: { agentType: "t" } }] });
    const a = aliasOf("aa11");
    const off = await dig({ agent: "claude", path: s.main, area: `main,${a}` });
    const on = await dig({ agent: "claude", path: s.main, area: `main,${a}`, include_subagent_meta: true });
    expect(refs(on.result!)).toEqual(refs(off.result!));
  });
});

describe("0091 budget and next", () => {
  const chunk = (i: number): string => Array.from({ length: 150 }, (_, k) => `v${i}x${k}`).join(" ");
  it("AC1: stops between entries under budget_bytes and next continues at the first entry left out", async () => {
    const s = session({ main: mainWithCalls(30, chunk, true) });
    const all: string[] = [];
    let area = "main:1-61";
    let calls = 0;
    for (;;) {
      const r = (await dig({ agent: "claude", path: s.main, area, budget_bytes: 6000, level: "full" })).result!;
      expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThanOrEqual(6000);
      all.push(...refs(r));
      calls += 1;
      if (r.next === undefined) break;
      expect(refs(r).length).toBeGreaterThan(0);
      area = r.next;
    }
    expect(calls).toBeGreaterThan(3);
    expect(all).toEqual(Array.from({ length: 61 }, (_, i) => `main:${i + 1}`));
  });
  it("AC2 (FR-TRNS-0100): one entry over budget at level full is paged, never cut; part calls reach every word, then next moves on", async () => {
    const s = session({ main: mainWithCalls(2, () => Array.from({ length: 3000 }, (_, k) => `z${k}`).join(" "), true) });
    const base = { agent: "claude", path: s.main, budget_bytes: 2000, level: "full" };
    let r = (await dig({ ...base, area: "main:3,main:5" })).result!;
    expect(refs(r)).toEqual(["main:3"]);
    expect(r.entries[0]!.part).toEqual({ n: 1, of: expect.any(Number) });
    const of = r.entries[0]!.part!.of;
    expect(of).toBeGreaterThan(5);
    expect(r.next).toBe("main:3,main:5");
    expect(r.next_part).toBe(2);
    let text = "";
    const take = (x: typeof r): void => {
      expect(JSON.stringify(x).length).toBeLessThanOrEqual(2000);
      for (const [k, v] of Object.entries(x.entries[0]!.record)) if (/\[chars \d+-\d+ of \d+\]$/.test(k)) text += v as string;
    };
    take(r);
    for (let part = 2; part <= of; part++) {
      r = (await dig({ ...base, area: "main:3,main:5", part })).result!;
      expect(r.entries[0]!.part).toEqual({ n: part, of });
      take(r);
    }
    // the last part moves on to the following entry
    expect(r.next).toBe("main:5");
    expect(r.next_part).toBeUndefined();
    expect(text).toContain("z0 z1 z2");
    expect(text).toContain("z2999");
    expect(text.split(" ")).toHaveLength(3000);
    expect(JSON.stringify(r)).not.toContain("$truncated");
  });
  it("FR-TRNS-0091: a large truncate_words at level truncated pages the first entry too", async () => {
    const s = session({ main: mainWithCalls(2, () => Array.from({ length: 8000 }, (_, k) => `w${k}`).join(" "), true) });
    const r = (await dig({ agent: "claude", path: s.main, area: "main:3", truncate_words: 100000, large_chars: 1000000 })).result!;
    expect(JSON.stringify(r).length).toBeLessThanOrEqual(28000);
    expect(r.entries[0]!.part?.n).toBe(1);
  });
  it("FR-TRNS-0091: a part past the last one shows the last part with a warning", async () => {
    const s = session({ main: mainWithCalls(2, () => Array.from({ length: 3000 }, (_, k) => `z${k}`).join(" "), true) });
    const r = (await dig({ agent: "claude", path: s.main, area: "main:3", budget_bytes: 2000, level: "full", part: 999 })).result!;
    expect(r.entries[0]!.part!.n).toBe(r.entries[0]!.part!.of);
    expect(r.warnings.some((w) => /past the \d+ parts/.test(w.message))).toBe(true);
    expect(r.next).toBeUndefined();
  });
  it("FR-TRNS-0100: a budget above the output ceiling is lowered to it with a budget_clamped warning", async () => {
    const s = session({ main: mainWithCalls(2, chunk, true) });
    const r = (await dig({ agent: "claude", path: s.main, area: "main", budget_bytes: 90_000 })).result!;
    expect(r.warnings.find((w) => w.code === "budget_clamped")?.message).toMatch(/90000 lowered to the output ceiling 28000/);
  });
  it("next of a whole-thread item names the thread's last position and keeps later items", async () => {
    const s = session({ main: mainWithCalls(10, chunk, true) });
    const r = (await dig({ agent: "claude", path: s.main, area: "main,main:1", budget_bytes: 3000, level: "full" })).result!;
    expect(r.next).toMatch(/^main:\d+-21,main:1$/);
  });
});

describe("0043 growing file, D11", () => {
  it("AC1: lines appended between the passes are not returned; earlier refs keep their record", async () => {
    const s = session({ main: mainWithCalls(2) });
    const before = (await dig({ agent: "claude", path: s.main, area: "main:1-9" })).result!;
    const hooked = await digWithHook({ agent: "claude", path: s.main, area: "main" }, {
      afterPass1: () => fs.appendFileSync(s.main, JSON.stringify({ type: "user", uuid: "x", message: { role: "user", content: "late" } }) + "\n"),
    });
    expect(refs(hooked.result!)).toEqual(["main:1", "main:2", "main:3", "main:4", "main:5"]);
    const after = (await dig({ agent: "claude", path: s.main, area: "main:1-9" })).result!;
    expect(refs(after)).toEqual([...refs(before), "main:6"]);
    expect(after.entries.slice(0, 5)).toEqual(before.entries);
  });
});

describe("0051 copied history", () => {
  function forks() {
    const prefix = new Thread(true, "aa11").plain("shared task").tick(1).assistant("p1", [toolUse("tp", "Bash", {})], usage(100, 10, 10, 5)).tick(1).result("tp", "ok");
    const first = new Thread(true, "aa11");
    first.lines.push(...prefix.lines);
    first.tick(5).assistant("o1", [textBlock("own one")], usage(3, 0, 0, 4));
    const second = new Thread(true, "ab22");
    second.lines.push(...prefix.lines);
    second.tick(60).plain("own two");
    return { main: new Thread().prompt("go"), subs: [{ agentId: "aa11", thread: first }, { agentId: "ab22", thread: second }] };
  }
  it("AC3: a copied record is returned by its own ref marked copied with the owning ref", async () => {
    const s = session(forks());
    const b = aliasOf("ab22");
    const a = aliasOf("aa11");
    const r = (await dig({ agent: "claude", path: s.main, area: b })).result!;
    expect(r.entries.map((e) => [e.ref, e.copied])).toEqual([
      [`${b}:1`, `${a}:1`], [`${b}:2`, `${a}:2`], [`${b}:3`, `${a}:3`], [`${b}:4`, undefined],
    ]);
    const own = (await dig({ agent: "claude", path: s.main, area: a })).result!;
    expect(own.entries.every((e) => e.copied === undefined)).toBe(true);
    // a key decision (the shared uuid) is not marked heuristic
    expect(r.entries.every((e) => e.copied_heuristic === undefined)).toBe(true);
  });
});

describe("0022.AC2/AC3 persisted output", () => {
  function withPersisted(outside = false) {
    const t = new Thread().prompt("go").tick(1).assistant("m1", [toolUse("t1", "Bash", {})], usage(1, 0, 0, 1)).tick(1);
    return t;
  }
  function build(kind: "inside" | "outside" | "missing") {
    const s0 = session({ main: new Thread().prompt("go"), toolResults: { "out.txt": "persisted body one two three" } });
    const file = kind === "inside" ? path.join(s0.dir, s0.sessionId, "tool-results", "out.txt")
      : kind === "outside" ? path.join(s0.dir, "elsewhere.txt") : path.join(s0.dir, s0.sessionId, "tool-results", "nope.txt");
    if (kind === "outside") fs.writeFileSync(file, "outside body");
    const main = withPersisted().result("t1", "preview", { toolUseResult: { persistedOutputPath: file, persistedOutputSize: 99 } });
    fs.writeFileSync(s0.main, main.text());
    return s0;
  }
  it("AC2: with include_tool_results the persisted output is an added field next to the preview", async () => {
    const s = build("inside");
    const on = (await dig({ agent: "claude", path: s.main, area: "main:3", include_tool_results: true, level: "full" })).result!;
    expect(on.entries[0]!.persisted_output).toMatchObject({ read: true, text: "persisted body one two three" });
    expect(JSON.stringify(on.entries[0]!.record)).toContain("preview");
    const off = (await dig({ agent: "claude", path: s.main, area: "main:3" })).result!;
    expect(off.entries[0]!.persisted_output).toBeUndefined();
  });
  it("follows the level rules: truncated cuts a long persisted text", async () => {
    const s = build("inside");
    fs.writeFileSync(path.join(s.dir, s.sessionId, "tool-results", "out.txt"), Array.from({ length: 500 }, (_, i) => `q${i}`).join(" "));
    const r = (await dig({ agent: "claude", path: s.main, area: "main:3", include_tool_results: true })).result!;
    expect(JSON.stringify(r.entries[0]!.persisted_output)).toContain("$truncated");
  });
  it("AC3: a path outside the session folder is reported and not read", async () => {
    const s = build("outside");
    const r = (await dig({ agent: "claude", path: s.main, area: "main:3", include_tool_results: true })).result!;
    expect(r.entries[0]!.persisted_output).toEqual({ path: path.join(s.dir, "elsewhere.txt"), read: false });
    expect(r.warnings).toEqual([]);
  });
  it("F10: a symlink inside tool-results that points outside is reported and not read", async () => {
    const s = build("inside");
    const outside = path.join(s.dir, "secret-outside.txt");
    fs.writeFileSync(outside, "outside body");
    const link = path.join(s.dir, s.sessionId, "tool-results", "link.txt");
    fs.symlinkSync(outside, link);
    fs.writeFileSync(s.main, withPersisted().result("t1", "preview", { toolUseResult: { persistedOutputPath: link, persistedOutputSize: 9 } }).text());
    const r = (await dig({ agent: "claude", path: s.main, area: "main:3", include_tool_results: true, level: "full" })).result!;
    expect(r.entries[0]!.persisted_output).toEqual({ path: link, read: false });
    expect(JSON.stringify(r)).not.toContain("outside body");
  });
  it("F10: a relative persisted path is a pointer, not read", async () => {
    const s = build("inside");
    fs.writeFileSync(s.main, withPersisted().result("t1", "preview", { toolUseResult: { persistedOutputPath: "out.txt", persistedOutputSize: 9 } }).text());
    const r = (await dig({ agent: "claude", path: s.main, area: "main:3", include_tool_results: true, level: "full" })).result!;
    expect(r.entries[0]!.persisted_output).toEqual({ path: "out.txt", read: false });
  });
  it("F10: a file over the size cap is described with a warning, not read", async () => {
    const s = build("inside");
    const big = path.join(s.dir, s.sessionId, "tool-results", "out.txt");
    fs.writeFileSync(big, "alpha beta\n".repeat(Math.ceil((MAX_PERSISTED_BYTES + 1) / 11)));
    const r = (await dig({ agent: "claude", path: s.main, area: "main:3", include_tool_results: true, level: "full" })).result!;
    const po = r.entries[0]!.persisted_output as { read: boolean; text: { $descriptor: { kind: string; words: number; chars: number; lines: number } } };
    expect(po.read).toBe(false);
    const n = Math.ceil((MAX_PERSISTED_BYTES + 1) / 11);
    expect(po.text.$descriptor).toMatchObject({ kind: "text", words: 2 * n, chars: 11 * n, lines: n + 1 });
    expect(JSON.stringify(r)).not.toContain("alpha beta");
    expect(r.warnings.filter((w) => w.code === "anomaly" && w.message.includes("size cap"))).toHaveLength(1);
  });
  it("an unreadable file gives one sidecar_unreadable warning and the rest of the result", async () => {
    const s = build("missing");
    const r = (await dig({ agent: "claude", path: s.main, area: "main:2-3", include_tool_results: true })).result!;
    expect(r.entries.length).toBe(2);
    expect(r.entries[1]!.persisted_output?.read).toBe(false);
    expect(r.warnings.filter((w) => w.code === "sidecar_unreadable")).toHaveLength(1);
  });
});

describe("unknown record types (0039.AC2)", () => {
  it("renders the fields of a type absent from the table and warns once", async () => {
    const t = new Thread().prompt("go").add({ type: "mystery-kind", uuid: "q1", note: "kept field" }).add({ type: "mystery-kind", uuid: "q2" });
    const s = session({ main: t });
    const r = (await dig({ agent: "claude", path: s.main, area: "main:2-3" })).result!;
    expect(r.entries[0]!.record["note"]).toBe("kept field");
    expect(r.warnings.filter((w) => w.code === "unknown_type")).toHaveLength(1);
  });
});

describe("0034.AC1 a truncated child is not cut again with its container", () => {
  it("keeps content:{$truncated} next to small siblings in a tool_result block", async () => {
    const big = Array.from({ length: 400 }, (_, i) => `w${i}`).join(" ");
    const s = session({ main: mainWithCalls(1, () => big) });
    const r = (await dig({ agent: "claude", path: s.main, area: "main:3" })).result!;
    const text = JSON.stringify(r.entries[0]!.record);
    expect(text).toContain("$truncated");
    expect(text).toContain("w99");
    expect(text).not.toContain("w100 ");
    expect(text).not.toContain("$more");
  });
});
