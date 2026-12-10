/** cmdExtract and the delegate on synthetic Claude and Codex sessions. FR-TRNS-0056, 0060, 0061, 0064, 0070, 0072, 0074. */
import { afterEach, describe, it, expect } from "vitest";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../../src/commands/transcript/output-types.js";
import { SESSION_ID, Thread, textBlock, toolUse, usage, writeClaudeSession, type ClaudeSession } from "../../../../fixtures/transcript/claude.js";
import { CodexThread, idOf, writeCodexStore, type CodexStore } from "../../../../fixtures/transcript/codex.js";
import { expandNotRecorded } from "../../../../fixtures/transcript/warnings.js";

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

async function extract(input: Record<string, unknown>): Promise<{ ok: boolean; result?: ExtractResult; error?: string }> {
  const env = await transcriptToolDef.run({ subcommand: "extract", ...input } as never);
  return env as never;
}

function claude(): ClaudeSession {
  const main = new Thread().prompt("go").tick(1)
    .assistant("m1", [toolUse("tm", "Agent", { subagent_type: "reviewer", prompt: "p" })], usage(10, 100, 5, 20)).tick(1)
    .result("tm", "started", { toolUseResult: { agentId: "aa11" } }).tick(1)
    .assistant("m2", [textBlock("done")], usage(5, 50, 0, 10));
  const kid = new Thread(true, "aa11").plain("task").tick(1);
  for (let i = 0; i < 40; i++) kid.assistant(`k${i}`, [textBlock("x")], usage(1, 10, 0, 1)).tick(1);
  const s = writeClaudeSession({ main, subs: [{ agentId: "aa11", thread: kid }] });
  cleanups.push(s.cleanup);
  return s;
}

function codex(): CodexStore {
  const t = new CodexThread(idOf(1), { sessionId: idOf(1) });
  t.meta().tick().started("t1").context("t1", "model-a", "high").tick().user("t1", "hi").tick().call("t1", "c1", "exec_command", { cmd: "ls" })
    .tick().output("t1", "c1", "ok").complete("t1").started("t2").context("t2", "model-b", "high").user("t2", "again").complete("t2");
  const store = writeCodexStore([{ thread: t }]);
  cleanups.push(store.cleanup);
  return store;
}

describe("0056 sections", () => {
  it("AC1: sections stats,facets return only stats, facets and warnings", async () => {
    const s = claude();
    const r = await extract({ agent: "claude", path: s.main, sections: "stats,facets" });
    expect(r.ok).toBe(true);
    expect(Object.keys(r.result!).sort()).toEqual(["facets", "stats", "warnings"]);
  });
  it("accepts a list and keeps warnings even when no other section is asked for", async () => {
    const s = claude();
    const r = await extract({ agent: "claude", path: s.main, sections: ["cut"] });
    expect(Object.keys(r.result!).sort()).toEqual(["cut", "overflowed", "warnings"]);
    const all = await extract({ agent: "claude", path: s.main });
    expect(Object.keys(all.result!)).toEqual(expect.arrayContaining(["session", "stats", "facets", "threads", "turns", "gaps", "aggregates", "diagnostics", "warnings", "cut", "overflowed"]));
  });
  it("selection does not change the analysis: a section is equal with and without it", async () => {
    const s = claude();
    const some = await extract({ agent: "claude", path: s.main, sections: "stats,threads" });
    const all = await extract({ agent: "claude", path: s.main });
    expect(some.result!.stats).toEqual(all.result!.stats);
    expect(some.result!.threads).toEqual(all.result!.threads);
  });
  it("AC2: an unknown section name returns invalid_parameter naming it", async () => {
    const s = claude();
    const r = await extract({ agent: "claude", path: s.main, sections: "stats,summary" });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/^invalid_parameter: .*summary/);
  });
  it("sends the warnings of unrecorded metrics with a narrow selection", async () => {
    const s = codex();
    const r = await extract({ agent: "codex", path: s.paths[0], sections: "stats" });
    expect(r.result!.warnings.map((w) => w.code)).toContain("not_recorded");
  });
});

describe("0060 and 0061 on real dialects", () => {
  it("0060.AC1: a Codex session reports cwd from session_meta and every model of turn_context", async () => {
    const s = codex();
    const r = (await extract({ agent: "codex", path: s.paths[0] })).result!;
    expect(r.session!.cwd).toBe("/work/proj");
    expect([...(r.session!.models ?? [])].sort()).toEqual(["model-a", "model-b"]);
    expect(r.session!.session_id).toBe(idOf(1));
    expect(r.session!.files).toHaveLength(1);
  });
  it("0061.AC1: a Claude subagent with 40 model calls reports 40 calls and its token classes", async () => {
    const s = claude();
    const r = (await extract({ agent: "claude", path: s.main })).result!;
    const kid = r.threads!.find((t) => t.id === "aa11")!;
    expect(kid.model_calls).toBe(40);
    expect(kid.tokens).toEqual([{ model: "claude-test-1", input: 40, cache_read: 400, cache_write: 0, output: 40 }]);
    expect(kid).toMatchObject({ role: "reviewer", parent: "main", spawn_ref: "main:2" });
    expect(r.threads![0]).toMatchObject({ alias: "main", id: SESSION_ID, turns: 1 });
    expect(r.threads![0]).not.toHaveProperty("spawn_ref");
  });
});

describe("0070 Codex", () => {
  it("AC1: hooks are reported not recorded once and no hook count of 0 is emitted", async () => {
    const s = codex();
    const r = (await extract({ agent: "codex", path: s.paths[0] })).result!;
    expect(expandNotRecorded(r.warnings).filter((w) => w.code === "not_recorded" && w.message.startsWith("hooks "))).toHaveLength(1);
    expect(r.stats).not.toHaveProperty("hook_runs");
    expect(r.aggregates!.session).not.toHaveProperty("hooks");
    expect(r.facets).not.toHaveProperty("hook_event");
    expect(r.threads![0]).toHaveProperty("failed_turns");
  });
});

describe("0072 and 0064 on the command", () => {
  it("AC1: area of the subagent returns its turn rows and its thread row only (FR-TRNS-0072)", async () => {
    const s = claude();
    const full = (await extract({ agent: "claude", path: s.main })).result!;
    const kid = full.threads!.find((t) => t.id === "aa11")!.alias;
    const r = (await extract({ agent: "claude", path: s.main, area: kid })).result!;
    expect(Object.keys(r.turns!)).toEqual([kid]);
    expect(r.threads!.map((t) => t.alias)).toEqual([kid]);
    expect(r.stats).toMatchObject({ threads: 1, model_calls: 40 });
  });
  it("an unknown alias in the area is invalid_area, after the read", async () => {
    const s = claude();
    const r = await extract({ agent: "claude", path: s.main, area: "s00000000" });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/^invalid_area: /);
  });
  it("returns an empty cut list and overflowed false (the budget cut is applied later)", async () => {
    const s = claude();
    const r = (await extract({ agent: "claude", path: s.main })).result!;
    expect(r.cut).toEqual([]);
    expect(r.overflowed).toBe(false);
  });
});
