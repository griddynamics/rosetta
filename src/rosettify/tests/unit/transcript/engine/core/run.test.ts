/** runEngine: scope, order, warnings, thread end, sinks. FR-TRNS-0030, 0036, 0037, 0039, 0051. */
import { describe, it, expect } from "vitest";
import { render, OmissionTally } from "../../../../../src/commands/transcript/engine/render.js";
import { mainThreadOf, type Sink } from "../../../../../src/commands/transcript/engine/run.js";
import { fakeDialect, fakeTable, makeFakeSession, type FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { mainOnly, runFake, thread } from "./helpers.js";

describe("warnings go through one sink (FR-TRNS-0037)", () => {
  it("AC1: 2 records of an unlisted top-level type give one unknown_type with count 2 and the first ref", async () => {
    const r = await runFake(mainOnly([{ type: "meta" }, { type: "mystery" }, { type: "meta" }, { type: "mystery" }]));
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatchObject({ code: "unknown_type", first_ref: "main:2", count: 2 });
    expect(r.warnings[0]?.message).toContain("mystery");
  });
  it("AC2: 5 records of an unlisted subtype at a second path give one warning for that value with count 5", async () => {
    const calls: FakeRec[] = Array.from({ length: 5 }, () => ({ type: "call", sub: "weird" }));
    const r = await runFake(mainOnly([{ type: "call", sub: "shell" }, ...calls]));
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatchObject({ code: "unknown_type", count: 5, first_ref: "main:2" });
    expect(r.warnings[0]?.message).toContain("item.type");
  });
  it("AC1: two facts of one record with the same unknown value count the record once; known values never warn", async () => {
    const r = await runFake(mainOnly([{ type: "prompt", text: "x" }, { type: "mystery" }]));
    expect(r.warnings.map((w) => w.count)).toEqual([1]);
  });
  it("AC3: a bad line is skipped and reported once per file through the same sink as the unknown types", async () => {
    const r = await runFake(mainOnly([{ type: "meta" }, "{not json", { type: "mystery" }, "{also not"]));
    expect(r.warnings.map((w) => [w.code, w.count]).sort()).toEqual([["malformed_line", 2], ["unknown_type", 1]]);
    expect(r.warnings.find((w) => w.code === "malformed_line")?.first_ref).toBe("2");
    expect(r.files[0]?.lines).toBe(4);
  });
  it("unlinked threads give one warning listing them, attached under main (FR-TRNS-0050.AC2)", async () => {
    const r = await runFake([
      { id: "main", records: [{ type: "meta" }] },
      { id: "g1", records: [{ type: "meta" }] },
      { id: "g2", records: [{ type: "meta" }] },
    ]);
    const w = r.warnings.filter((x) => x.code === "unlinked_thread");
    expect(w).toHaveLength(1);
    expect(w[0]?.threads).toEqual([thread(r, "g1").alias, thread(r, "g2").alias]);
    expect(thread(r, "g1")).toMatchObject({ parent: "main", spawnRef: null, unlinked: true });
  });
});

describe("stage chain (FR-TRNS-0030)", () => {
  it("files report bytes and lines; the session start and end come from timestamps", async () => {
    const r = await runFake(mainOnly([{ type: "meta", ts: "2026-01-01T00:00:00Z", cwd: "/w" }, { type: "meta", ts: "2026-01-01T00:00:30Z" }]));
    expect(r.files).toHaveLength(1);
    expect(r.files[0]).toMatchObject({ lines: 2 });
    expect(r.files[0]?.bytes).toBeGreaterThan(10);
    expect(r.state).toMatchObject({ cwd: "/w", start: "2026-01-01T00:00:00Z", end: "2026-01-01T00:00:30Z", wallS: 30 });
  });
  it("processing order: main, then threads by start; every thread analyzed once; endSession facts forwarded", async () => {
    const seen: string[] = [];
    const sink: Sink = { onThreadEnd: (t) => seen.push(t.nativeId) };
    const r = await runFake(
      [
        { id: "main", records: [{ type: "meta" }] },
        { id: "late", start: "2026-01-02T00:00:00Z", parent: "main", records: [{ type: "meta" }] },
        { id: "early", start: "2026-01-01T00:00:00Z", parent: "main", records: [{ type: "meta" }] },
      ],
      { sinks: [sink] },
    );
    expect(seen).toEqual(["main", "early", "late"]);
    expect(r.state.threads.map((t) => t.nativeId)).toEqual(["main", "early", "late"]);
    expect(r.state.session?.models).toEqual(["main", "early", "late"]);
  });
  it("thread scope limits which threads are read", async () => {
    const r = await runFake(
      [
        { id: "main", records: [{ type: "meta" }] },
        { id: "a", parent: "main", records: [{ type: "mystery" }] },
        { id: "b", parent: "main", records: [{ type: "meta" }] },
      ],
      { scope: ["main", "b"] },
    );
    expect(r.state.threads.map((t) => t.nativeId)).toEqual(["main", "b"]);
    expect(r.warnings).toEqual([]);
    expect(r.files[1]?.lines).toBe(0);
  });
  it("inline threads: records with a thread field create threads that end with their file", async () => {
    const r = await runFake(mainOnly([
      { type: "meta" },
      { type: "call", th: "inl", id: "c", tool: "Read" },
      { type: "result", th: "inl", id: "c" },
      { type: "call", id: "p", tool: "Task" },
      { type: "result", id: "p", spawn: "inl" },
    ]));
    expect(r.state.threads.map((t) => t.nativeId).sort()).toEqual(["inl", "main"]);
    expect(thread(r, "inl")).toMatchObject({ toolCalls: 1, parent: "main" });
    expect(thread(r, "inl").spawnRef).toEqual({ thread: "main", pos: "4" });
  });
  it("a sink can stop the run; the rest is not read", async () => {
    let n = 0;
    const sink: Sink = { onEntry: () => (++n === 2 ? "stop" : undefined) };
    const r = await runFake(mainOnly([{ type: "meta" }, { type: "meta" }, { type: "mystery" }, { type: "meta" }]), { sinks: [sink] });
    expect(r.stopped).toBe(true);
    expect(n).toBe(2);
    expect(r.warnings).toEqual([]);
    expect(thread(r, "main").lastPos).toBe("2");
  });
  it("sinks see every fact with an alias view", async () => {
    const aliases: string[] = [];
    const sink: Sink = { onEntry: (_e, f, v) => void aliases.push(`${f.type}:${v.alias("main")}`) };
    await runFake(mainOnly([{ type: "meta" }, { type: "prompt", text: "p" }]), { sinks: [sink] });
    expect(aliases).toEqual(["meta:main", "prompt:main"]);
  });
  it("mainThreadOf: the owner of the main file, else the first thread, else main", () => {
    const fs = makeFakeSession([{ id: "m", records: [] }, { id: "x", records: [] }]);
    try {
      expect(mainThreadOf(fs.session)).toBe("m");
      expect(mainThreadOf({ files: [{ index: 0, path: "p", bytes: 0, kind: "main" }], threads: [{ nativeId: "q", files: [0] }], heads: [] })).toBe("q");
      expect(mainThreadOf({ files: [], threads: [{ nativeId: "z", files: [] }], heads: [] })).toBe("z");
      expect(mainThreadOf({ files: [], threads: [], heads: [] })).toBe("main");
    } finally {
      fs.cleanup();
    }
  });
});

describe("analysis reads facts, rendering reads records (FR-TRNS-0039)", () => {
  it("AC3: an excluded field that carries the call id still pairs the call and its result", async () => {
    const table = fakeTable();
    table.exclude.truncated = ["id"];
    const records: FakeRec[] = [{ type: "call", id: "c1", tool: "Bash" }, { type: "result", id: "c1", failed: "format" }];
    const r = await runFake(mainOnly(records), { dialect: fakeDialect(table) });
    expect(thread(r, "main").turns).toEqual([]);
    expect(thread(r, "main").failedCalls.count).toBe(1);
    const out = render(records[0], {
      level: "truncated", table, params: { large_words: 100, large_chars: 1000, truncate_words: 100, exclude_add: [], exclude_remove: [] },
      ref: "main:1", type: "call", omissions: new OmissionTally(),
    });
    expect(out).toEqual({ type: "call", tool: "Bash" });
  });
});
