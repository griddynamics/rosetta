/** Time breakdown. FR-TRNS-0077 (statement clauses, AC1-AC4). */
import { describe, it, expect } from "vitest";
import { unionLength } from "../../../../../src/commands/transcript/engine/diag/time.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { diagTable, iso, main, runDiag } from "./helpers.js";

const at = (s: number, r: FakeRec): FakeRec => ({ ...r, ts: iso(s) });
const prompt = (s: number, extra: Partial<FakeRec> = {}): FakeRec => at(s, { type: "prompt", text: "p", ...extra });
const use = (s: number, key: string, extra: Partial<FakeRec> = {}): FakeRec => at(s, { type: "usage", key, model: "m", ...extra });
const call = (s: number, id: string, tool = "Read"): FakeRec => at(s, { type: "call", id, tool, kind: "other" });
const result = (s: number, id: string): FakeRec => at(s, { type: "result", id });
const answer = (s: number): FakeRec => at(s, { type: "fact", x: { assistantText: { words: 1, chars: 1, lines: 1, kind: "text" } } });

describe("0077 time breakdown", () => {
  it("AC1: a final answer followed 600 s later by the next prompt adds 600 s to wait_user and leaves it out of active", async () => {
    const r = await runDiag([prompt(0), use(2, "a"), answer(5), prompt(605), use(607, "b")]);
    const t = main(r);
    expect(t.time).toEqual({ model_s: 4, tool_s: 0, wait_subagents_s: 0, wait_user_s: 600, unexplained_s: 3, active_s: 7 });
    expect(t.turns[0]!.time).toEqual({ model_s: 2, tool_s: 0, wait_subagents_s: 0, wait_user_s: 600, unexplained_s: 3, active_s: 5 });
    expect(t.turns[1]!.time).toMatchObject({ model_s: 2, wait_user_s: 0, active_s: 2 });
    expect(r.state.diag?.waitUserS).toBe(600);
  });
  it("AC1: the wait before a prompt starts at the last record before it, a record doing no work included", async () => {
    const r = await runDiag([prompt(0), use(2, "a"), answer(5), at(300, { type: "meta", model: "m" }), prompt(605), use(607, "b")]);
    expect(main(r).time).toMatchObject({ wait_user_s: 305, active_s: 302 });
    expect(main(r).turns[0]!.time).toMatchObject({ wait_user_s: 305 });
    expect(r.state.diag?.waitUserS).toBe(305);
  });
  it("session lifecycle records (table list, prefix or hook event) do not end the wait: it starts at the last other record", async () => {
    const table = diagTable(undefined, { lifecycle: ["session.", "hook:sessionEnd"] });
    const r = await runDiag([
      prompt(0), use(2, "a"), answer(5), at(50, { type: "meta", hook: { event: "preCompact" } }),
      at(60, { type: "session.compaction_start" }), at(90, { type: "session.compaction_complete" }), prompt(600), use(601, "b"),
    ], { table });
    // 50 -> 600 is the wait (the compaction records are lifecycle); 5 -> 50 stays active
    expect(main(r).time).toMatchObject({ wait_user_s: 550, active_s: 51 });
    const tail = await runDiag([prompt(0), use(2, "a"), answer(5), at(900, { type: "meta", hook: { event: "sessionEnd" } })], { table });
    expect(main(tail).time).toMatchObject({ wait_user_s: 895, active_s: 5 });
  });
  it("with waitFromTurnEnd (Codex) the wait runs from the previous turn's last end record to the next prompt; a later end moves it", async () => {
    const table = diagTable(undefined, { waitFromTurnEnd: true, lifecycle: ["settings"] });
    const r = await runDiag([
      prompt(0), use(2, "a"), call(3, "x"), at(10, { type: "turn_end", status: "aborted" }), use(20, "late"),
      at(30, { type: "turn_end" }), at(500, { type: "settings" }), prompt(530), use(531, "b"), at(532, { type: "turn_end" }),
      at(10_532, { type: "settings" }),
    ], { table });
    // 30 -> 530 (wait before turn 2), the call left open at the aborted end is no tool time; 532 -> 10532 idle after the last end
    expect(main(r).time).toMatchObject({ wait_user_s: 10_500, tool_s: 7 });
    expect(main(r).turns[0]!.time).toMatchObject({ wait_user_s: 500 });
  });
  it("AC2: a wait_agent call lasting 120 s adds 120 s to wait_subagents and nothing to tool", async () => {
    const r = await runDiag([prompt(0), call(1, "w", "wait_agent"), result(121, "w"), use(123, "a")]);
    expect(main(r).time).toMatchObject({ wait_subagents_s: 120, tool_s: 0, model_s: 3 });
  });
  it("tool time is call to result for calls without a waiting role; sleep and status count as tool", async () => {
    const r = await runDiag([prompt(0), call(1, "a"), result(11, "a"), call(12, "s", "list_agents"), result(15, "s"), use(16, "k")]);
    expect(main(r).time).toMatchObject({ tool_s: 13, wait_subagents_s: 0, model_s: 3 });
  });
  it("model time runs from the input entry before a call to the call's first response entry", async () => {
    const r = await runDiag([prompt(0), use(4, "a"), call(4, "x"), result(10, "x"), use(13, "b"), answer(13)]);
    expect(main(r).time).toMatchObject({ model_s: 7, tool_s: 6, unexplained_s: 0 });
  });
  it("ask_user calls count as wait_user (and in the session union)", async () => {
    const r = await runDiag([prompt(0), call(1, "q", "AskQuestion"), result(61, "q"), use(63, "a")]);
    expect(main(r).time).toMatchObject({ wait_user_s: 60, model_s: 3, active_s: 3 });
    expect(r.state.diag?.waitUserS).toBe(60);
  });
  it("overlaps count once: parallel tools run 1-6 s, not 1-4 plus 1-6; a pending model call outranks a waiting call", async () => {
    const r = await runDiag([prompt(0), use(1, "a"), call(1, "A"), call(1, "B"), result(4, "B"), result(6, "A"), use(8, "b")]);
    expect(main(r).time).toMatchObject({ model_s: 3, tool_s: 5, unexplained_s: 0 });
    const w = await runDiag([prompt(0), call(1, "w", "wait_agent"), at(5, { type: "inject", label: "reminder" }), use(10, "a"), result(100, "w")]);
    expect(main(w).time).toMatchObject({ model_s: 6, wait_subagents_s: 94, unexplained_s: 0 });
  });
  it("a call and its result with the same timestamp leave nothing open (later time is not tool time)", async () => {
    const r = await runDiag([prompt(0), call(1, "a"), result(1, "a"), prompt(601), use(602, "b")]);
    expect(main(r).time).toMatchObject({ tool_s: 0, wait_user_s: 600, model_s: 2 });
  });
  it("a gap that ends at a subagent or task notification is wait_subagents; another injected input is not", async () => {
    const r = await runDiag([prompt(0), use(10, "a"), at(200, { type: "inject", label: "task-notification" }), use(201, "b")]);
    expect(main(r).time).toMatchObject({ wait_subagents_s: 190, model_s: 11 });
    const n = await runDiag([prompt(0), use(10, "a"), at(200, { type: "inject", label: "reminder" }), use(201, "b")]);
    expect(main(n).time).toMatchObject({ wait_subagents_s: 0, unexplained_s: 190 });
    const short = await runDiag([prompt(0), use(10, "a"), at(30, { type: "inject", label: "task-notification" })]);
    expect(main(short).time?.wait_subagents_s).toBe(0);
  });
  it("nothing counts as wait_user before the first turn; unexplained is the rest", async () => {
    const r = await runDiag([at(0, { type: "meta", model: "m" }), prompt(600), use(601, "a")]);
    expect(main(r).time).toMatchObject({ wait_user_s: 0, model_s: 1, unexplained_s: 600 });
  });
  it("a candidate start that is not a turn is no user wait; a demoted notification is a subagent wait; without origins every candidate is a turn", async () => {
    const withOrigin = await runDiag([
      prompt(0, { origin: "human" }), use(5, "a"),
      prompt(300, { fallback: true }), use(301, "b"),
      prompt(600, { fallback: true, origin: "task-notification" }), use(601, "c"),
    ]);
    expect(main(withOrigin).turns).toHaveLength(1);
    expect(main(withOrigin).time).toMatchObject({ wait_user_s: 0, wait_subagents_s: 299 });
    const without = await runDiag([prompt(0), use(5, "a"), prompt(300, { fallback: true }), use(301, "b")]);
    expect(main(without).turns).toHaveLength(2);
    expect(main(without).time).toMatchObject({ wait_user_s: 295 });
  });
  it("recorded durations are shown beside the derived ones, per thread and per turn", async () => {
    const dur = (x: Record<string, number>): Partial<FakeRec> => ({ x: { durations: x } });
    const r = await runDiag([
      prompt(0), use(3, "a", dur({ thinking_ms: 1000, ttft_ms: 400 })), prompt(10), use(12, "b", dur({ thinking_ms: 500, api_total_ms: 900 })),
    ]);
    const t = main(r);
    expect(t.time?.recorded).toEqual({ thinking_ms: 1500, ttft_ms: 400, api_total_ms: 900 });
    expect(t.turns[0]!.time?.recorded).toEqual({ thinking_ms: 1000, ttft_ms: 400 });
    expect(t.turns[1]!.time?.recorded).toEqual({ thinking_ms: 500, api_total_ms: 900 });
  });
  it("AC3: a 90 s gap followed by a call with thinking 80000 ms is labelled with the next entry's role, reasoning tokens and thinking duration", async () => {
    const r = await runDiag([prompt(0), result(10, "z"), use(100, "a", { reasoning: 800, x: { durations: { thinking_ms: 80000 } } })]);
    expect(main(r).gaps[0]).toMatchObject({ s: 90, nextRole: "model_call", nextReasoningTokens: 800, nextThinkingMs: 80000 });
  });
  it("gap labels: a tool call after the gap names its role; reasoning of deferred usage is found by the model call key", async () => {
    const r = await runDiag([
      prompt(0), result(10, "z"),
      at(100, { type: "call", id: "c", tool: "Read", kind: "read", mc: "k" }), use(101, "k", { deferred: true, reasoning: 42 }),
    ]);
    expect(main(r).gaps[0]).toMatchObject({ nextRole: "tool_call", nextReasoningTokens: 42 });
    const n = await runDiag([prompt(0), result(10, "z"), at(100, { type: "inject", label: "reminder" })]);
    expect(main(n).gaps[0]!.nextRole).toBe("injected");
    expect(main(n).gaps[0]!.nextThinkingMs).toBeUndefined();
  });
  it("approximate times are ignored; area keeps only slices with both ends inside it", async () => {
    const r = await runDiag([prompt(0), { type: "usage", key: "a", ts: iso(5000), approx: true }, use(3, "b")]);
    expect(main(r).time).toMatchObject({ model_s: 3, unexplained_s: 0 });
    const a = await runDiag([prompt(0), use(2, "a"), prompt(100), use(105, "b")], { area: "main:3-4" });
    expect(main(a).time).toMatchObject({ model_s: 5, wait_user_s: 0 });
  });
  it("AC4: a format that does not record time (cursor-like) reports the breakdown not recorded", async () => {
    const r = await runDiag([prompt(0), use(2, "a")], { table: diagTable(["tool_output_chars"]) });
    expect(main(r).time).toBeUndefined();
    expect(main(r).turns[0]!.time).toBeUndefined();
    expect(r.state.diag?.waitUserS).toBeUndefined();
    expect(r.state.diag?.notRecorded).toContain("time_breakdown");
  });
  it("stats: wait_user_s is the main thread's; a subagent's wait is wait_parent_s on its row (0118.AC1, AC2)", async () => {
    const r = await runDiag([
      { id: "main", records: [prompt(0), use(2, "a"), prompt(100), use(102, "b")] },
      { id: "kid", parent: "main", records: [prompt(0), use(1, "k"), prompt(50), use(51, "j")] },
    ]);
    const c = r.state.stats!.counts;
    // main waits 2-100; the kid's wait 1-50 is a wait for its parent, not the user
    expect(c.waitUserS).toBe(98);
    expect(c.wallS).toBe(102);
    expect(c.activeS).toBe(4);
    const kid = r.state.threads.find((t) => !t.isMain)!;
    expect(kid.time).toMatchObject({ wait_parent_s: 49 });
    expect(kid.time).not.toHaveProperty("wait_user_s");
    expect(kid.turns[0]?.time).toHaveProperty("wait_parent_s");
    expect(r.state.threads.find((t) => t.isMain)!.time).toMatchObject({ wait_user_s: 98 });
  });
  it("unionLength merges overlapping and touching ranges", () => {
    expect(unionLength([0, 10, 5, 20, 20, 25, 40, 41])).toBe(26);
    expect(unionLength([])).toBe(0);
  });
});
