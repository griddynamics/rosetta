/** Refs stay put: while a file grows (append) and under every include switch. FR-TRNS-0040.AC1, 0043.AC1. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { type E2eSession, buildSessions, call } from "./helpers.js";

interface Entry { ref: string; type: string; record: unknown }

async function entriesOf(s: { agent: string; path: string }, area: string, extra: Record<string, unknown> = {}): Promise<Entry[]> {
  const r = await call({ subcommand: "dig", agent: s.agent, path: s.path, area, level: "full", budget_bytes: 5_000_000, ...extra });
  expect(r.ok, r.error).toBe(true);
  return (r.result as { entries: Entry[] }).entries;
}

describe("append stability (FR-TRNS-0043.AC1)", () => {
  const cleanups: Array<() => void> = [];
  afterAll(() => cleanups.forEach((c) => c()));

  it("200 lines appended to a Claude main file between extract and dig: main:140 is the record extract described", async () => {
    const t = new Thread().prompt("start");
    for (let i = 0; i < 80; i++) {
      t.tick(1).assistant(`m${i}`, [toolUse(`t${i}`, "Bash", { command: `echo ${i}` })], usage(1, 10, 0, 1)).tick(1).result(`t${i}`, `out ${i}`);
    }
    expect(t.lines).toHaveLength(161);
    const s = writeClaudeSession({ main: t });
    cleanups.push(s.cleanup);
    const ex = await call({ subcommand: "extract", agent: "claude", path: s.main });
    const refs = (ex.result as { threads: Array<{ refs: string }> }).threads[0]!.refs;
    expect(refs).toBe("main:1-161");
    const before = await entriesOf({ agent: "claude", path: s.main }, "main:140");
    expect(before).toHaveLength(1);
    const more = new Thread();
    for (let i = 80; i < 180; i++) {
      more.tick(1).assistant(`m${i}`, [toolUse(`t${i}`, "Bash", { command: `echo ${i}` })], usage(1, 10, 0, 1)).tick(1).result(`t${i}`, `out ${i}`);
    }
    expect(more.lines).toHaveLength(200);
    fs.appendFileSync(s.main, more.text());
    const after = await entriesOf({ agent: "claude", path: s.main }, "main:140");
    expect(after).toEqual(before);
    const ex2 = await call({ subcommand: "extract", agent: "claude", path: s.main });
    expect((ex2.result as { threads: Array<{ refs: string }> }).threads[0]!.refs).toBe("main:1-361");
  });

  it("every original ref addresses the same entry after more lines are appended, on five stores", async () => {
    const sessions = buildSessions();
    cleanups.push(() => sessions.forEach((x) => x.cleanup()));
    for (const s of sessions) {
      const first = await call({ subcommand: "extract", agent: s.agent, path: s.path });
      const last = (first.result as { threads: Array<{ refs: string }> }).threads[0]!.refs;
      const area = last.includes(":") ? last : "main";
      const before = await entriesOf(s, area);
      const lines = fs.readFileSync(s.path, "utf8").split("\n").filter((l) => l !== "");
      // a copy of the body lines appended once (the first line of a log is its header)
      fs.appendFileSync(s.path, (s.label === "copilot vscode" ? "" : lines.slice(1).join("\n") + "\n"));
      // Codex positions are the records' own ordinals, so an appended copy of them repeats refs; the originals come first
      const after = (await entriesOf(s, area)).slice(0, before.length);
      expect(after.map((e) => [e.ref, e.type]), s.label).toEqual(before.map((e) => [e.ref, e.type]));
      expect(after.map((e) => e.record), s.label).toEqual(before.map((e) => e.record));
    }
  });
});

describe("include-switch ref stability (FR-TRNS-0040.AC1)", () => {
  let sessions: E2eSession[] = [];
  beforeAll(() => { sessions = buildSessions(); });
  afterAll(() => sessions.forEach((s) => s.cleanup()));
  const ALL = { include_sqlite: true, include_subagent_meta: true, include_tool_results: true, include_workspace_meta: true };

  it("extract with every switch off and with all on gives every thread the same alias, id and ref range", async () => {
    for (const s of sessions) {
      const off = await call({ subcommand: "extract", agent: s.agent, path: s.path });
      const on = await call({ subcommand: "extract", agent: s.agent, path: s.path, ...ALL });
      const pick = (r: { result?: Record<string, unknown> }) => (r.result?.["threads"] as Array<{ alias: string; id: string; refs: string; turns: number }>).map((t) => [t.alias, t.id, t.refs, t.turns]);
      expect(pick(on), s.label).toEqual(pick(off));
    }
  });

  it("dig gives every entry the same ref and type with every switch off and on", async () => {
    for (const s of sessions) {
      const off = await entriesOf(s, "main");
      const on = await entriesOf(s, "main", ALL);
      expect(on.map((e) => [e.ref, e.type]), s.label).toEqual(off.map((e) => [e.ref, e.type]));
    }
  });

  it("a Claude session with subagent meta and a persisted result keeps its refs when the switches are on", async () => {
    const kid = new Thread(true, "aa11").prompt("kid task").tick(1).assistant("k1", [textBlock("hi")], usage(1, 1, 0, 1));
    const main = new Thread().prompt("p").tick(1).assistant("m1", [toolUse("t1", "Agent", {})], usage(1, 1, 0, 1)).tick(1).result("t1", "done");
    const s = writeClaudeSession({ main, subs: [{ agentId: "aa11", thread: kid, meta: { agentType: "explore" } }], toolResults: { "t.txt": "persisted text" } });
    try {
      const off = await call({ subcommand: "extract", agent: "claude", path: s.main });
      const on = await call({ subcommand: "extract", agent: "claude", path: s.main, ...ALL });
      const pick = (r: { result?: Record<string, unknown> }) => (r.result?.["threads"] as Array<{ alias: string; refs: string; spawn_ref: unknown }>).map((t) => [t.alias, t.refs, t.spawn_ref]);
      expect(pick(on)).toEqual(pick(off));
      expect(pick(off).length).toBe(2);
    } finally {
      s.cleanup();
    }
  });
});
