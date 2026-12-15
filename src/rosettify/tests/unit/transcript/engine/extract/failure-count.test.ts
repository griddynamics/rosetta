/**
 * One failure-count rule (FR-TRNS-0073, orchestrator addition): the session `failed calls` stat, the thread
 * row and the turn rows count a failing operation once. A failing item that repeats a direct call
 * (`call.dupOf`) shares its operation; an item with no matching call is its own. Per-layer counts stay.
 *
 * Scenario (one thread, one turn):
 *   A  direct call c1 fails, then item i1 (dupOf c1) fails        -> 1 operation
 *   B  direct call c2 succeeds, item i2 (dupOf c2) fails later    -> 1 operation (call output is already closed)
 *   C  item i3 fails, no direct call                              -> 1 operation
 *   D  item i4 (dupOf c4) fails first, then direct call c4 fails  -> 1 operation
 */
import { describe, it, expect } from "vitest";
import type { CollapsedRun, CallItem } from "../../../../../src/commands/transcript/output-types.js";
import { call, overviewOf, prompt, result } from "./helpers.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { failureGaps } from "../../../../../src/commands/transcript/engine/recorded.js";
import { shapeFacets, shapeStats } from "../../../../../src/commands/transcript/engine/overview-stats.js";
import { shapeDiagnostics, FULL_DIAG } from "../../../../../src/commands/transcript/engine/diagnostics-shape.js";
import { DIMENSIONS } from "../../../../../src/commands/transcript/engine/stats.js";
import { cursorTable } from "../../../../../src/commands/transcript/tables/cursor.js";
import { copilotVscodeTable } from "../../../../../src/commands/transcript/tables/copilot.js";
import { claudeTable } from "../../../../../src/commands/transcript/tables/claude.js";
import { diagTable, runDiag } from "../diag-behavior/helpers.js";
import { usage } from "../../../../fixtures/transcript/claude.js";
import { CodexThread, idOf } from "../../../../fixtures/transcript/codex.js";
import { codexRunner, threadOf } from "../../dialects/codex-helpers.js";
import { lookup } from "../dig-lookup/helpers.js";

const counts = {
  threads: 1, turns: 1, prompts: 1, injected: 0, modelCalls: 0, toolCalls: 3, emptyInputCalls: 0, failedCalls: 0, failedTurns: 0, fileReads: 4, fileWrites: 1,
  fileEdits: 0, fileDeletes: 0, distinctFiles: 3, webRequests: 0, mcpCalls: 0, skillsLoaded: 0, hookRuns: 0, subagents: 0, tokens: {},
};
const runX = codexRunner();

const item = (id: string, dupOf?: string, failed = true): FakeRec => ({
  type: "call", id, tool: "CommandExecution", kind: "shell", layer: "item",
  x: { call: { ...(dupOf ? { dupOf } : {}) } as never, result: { callId: id, ...(failed ? { failed: { method: "format" } } : {}) } as never },
});

const records = (): FakeRec[] => [
  prompt(),
  call("c1", "exec"), result("c1", "text-heuristic"), item("i1", "c1"),
  call("c2", "exec"), result("c2"), item("i2", "c2"),
  item("i3"),
  item("i4", "c4"), call("c4", "exec"), result("c4", "text-heuristic"),
];

describe("failed calls: one rule for stat, thread rows and turn rows", () => {
  it("counts each failing operation once everywhere and keeps the per-layer counts", async () => {
    const { ov } = await overviewOf([{ id: "main", records: records() }]);
    const th = ov.threads[0]!;
    expect(ov.stats.failed_calls).toBe(4);
    expect(th.failed_calls?.count).toBe(4);
    expect(th.layers).toEqual({ call: { tool_calls: 3, failed_calls: 2 }, item: { tool_calls: 4, failed_calls: 4 } });
    // listed in order: exec c1 (failed), item i1 (failed, same operation), exec c2, run of items i2-i4, exec c4 (failed, same operation as i4)
    const calls = ov.turns["main"]![0]!.calls;
    expect(calls.map((c) => ("count" in c ? `${c.tool}x${c.count}` : c.tool))).toEqual(["exec", "CommandExecution", "exec", "CommandExecutionx3", "exec"]);
    const run = calls[3] as CollapsedRun;
    expect(run.failed).toBe(3);
    expect(calls.filter((c) => !("count" in c) && (c as CallItem).failed).map((c) => c.tool)).toEqual(["exec", "CommandExecution", "exec"]);
  });
  it("collapses a run of the two layers' failures to operations, not entries", async () => {
    const recs: FakeRec[] = [prompt(), call("c1", "exec"), result("c1", "text-heuristic"), item("i1", "c1"), call("c2", "exec"), result("c2", "text-heuristic"), item("i2", "c2")];
    const { ov } = await overviewOf([{ id: "main", records: recs }], { params: { collapse_min: 4 } });
    const calls = ov.turns["main"]![0]!.calls;
    // exec, CommandExecution, exec, CommandExecution never form one run: each entry stays listed with its layer flag
    expect(calls).toHaveLength(4);
    expect(calls.every((c) => (c as CallItem).failed === true)).toBe(true);
    expect(ov.stats.failed_calls).toBe(2);
    expect(ov.threads[0]!.failed_calls?.count).toBe(2);
  });
  it("counts a collapsed run of same-tool failures once per operation", async () => {
    const recs: FakeRec[] = [prompt(), item("i1", "c1"), item("i2", "c1"), item("i3")];
    // two items repeating one operation c1 (no direct call) and one separate: 2 operations in a run of 3
    const { ov } = await overviewOf([{ id: "main", records: recs }]);
    const run = ov.turns["main"]![0]!.calls[0] as CollapsedRun;
    expect(run).toMatchObject({ tool: "CommandExecution", count: 3, failed: 2 });
    expect(ov.stats.failed_calls).toBe(2);
    expect(ov.threads[0]!.failed_calls?.count).toBe(2);
  });
});

describe("failure fields the format does not record are named with a reason (0109)", () => {
  it("failureGaps: every field for a format with no per-call failure; none for a full one", () => {
    expect(Object.keys(failureGaps(cursorTable, 0, 0)!)).toEqual(["failed_calls", "failure_runs", "failure_signatures", "event_refs.failed_call", "facets.failed_tool"]);
    expect(failureGaps(claudeTable, 0, 0)).toBeUndefined();
  });
  it("failureGaps, failures recorded for some tool kinds: runs never; signatures only when no covered call ran; a failed count above 0 is recorded", () => {
    const none = failureGaps(copilotVscodeTable, 0, 0)!;
    expect(Object.keys(none)).toEqual(["failed_calls", "failure_runs", "failure_signatures", "event_refs.failed_call", "facets.failed_tool"]);
    expect(none.failure_signatures).toMatch(/^not recorded: no mcp tool part in the area; .*\(0 in the area, 0 failed\)$/);
    expect(Object.keys(failureGaps(copilotVscodeTable, 2, 0)!)).toEqual(["failed_calls", "failure_runs"]);
    expect(Object.keys(failureGaps(copilotVscodeTable, 2, 1)!)).toEqual(["failure_runs"]);
  });
  it("stats name the left-out failed_calls and failure_runs; the covered calls come from the calls per tool kind", () => {
    const facets = Object.fromEntries(DIMENSIONS.map((d) => [d, new Map<string, number>()]));
    const st = (failedCalls: number, callsByKind?: Record<string, number>) => ({ counts: { ...counts, failedCalls, ...(callsByKind ? { callsByKind } : {}) }, facets }) as never;
    const vs = shapeStats(st(0, { mcp: 1, read: 2 }), copilotVscodeTable);
    expect(vs).not.toHaveProperty("failed_calls");
    expect(vs).not.toHaveProperty("failure_runs");
    expect(vs.not_recorded?.failed_calls).toContain("(1 in the area, 0 failed)");
    expect(Object.keys(vs.not_recorded!)).toEqual(["failed_calls", "failure_runs"]);
    expect(Object.keys(shapeStats(st(0), cursorTable).not_recorded!)).toEqual(["failed_calls", "failure_runs", "facets.failed_tool"]);
    // no covered call in the area: the failed_tool facet is left out and named
    expect(Object.keys(shapeStats(st(0, { read: 2 }), copilotVscodeTable).not_recorded!)).toEqual(["failed_calls", "failure_runs", "facets.failed_tool"]);
    expect(shapeFacets(st(0, { read: 2 }), copilotVscodeTable, 5, (x) => x)).not.toHaveProperty("failed_tool");
    expect(shapeFacets(st(0, { mcp: 1 }), copilotVscodeTable, 5, (x) => x)).toHaveProperty("failed_tool");
    expect(shapeStats(st(0), claudeTable)).not.toHaveProperty("not_recorded");
  });
  const shape = (d: object) => shapeDiagnostics({
    notRecorded: [], failuresPartial: true,
    signatures: { total: 0, distinct: 0, noText: 0, untracked: 0, items: [], turnItems: [], turnDistinct: 0 },
    eventRefs: { failed_call: { count: 0 }, spawn: { count: 0 } }, ...d,
  } as never, { threads: [] } as never, { alias: (x) => x, inArea: () => true }, FULL_DIAG);
  it("diagnostics, partial format with no covered call: no failure list, no failed_call count of 0; both named in not_recorded", () => {
    const out = shape({ failureGaps: failureGaps(copilotVscodeTable, 0, 0), failureCover: { kinds: ["mcp"], calls: 0, failed: 0 } });
    expect(out).not.toHaveProperty("failure_signatures");
    expect(out).not.toHaveProperty("failure_runs");
    expect(Object.keys(out.event_refs!)).toEqual(["spawn"]);
    expect(Object.keys(out.not_recorded!)).toEqual(["failure_runs", "failure_signatures", "event_refs.failed_call"]);
    expect(out.failures_recorded_for).toEqual({ tool_kinds: ["mcp"], calls: 0, failed: 0 });
  });
  it("diagnostics, partial format with a covered call: an empty signature list means none of those calls failed", () => {
    const out = shape({ failureGaps: failureGaps(copilotVscodeTable, 1, 0), failureCover: { kinds: ["mcp"], calls: 1, failed: 0 } });
    expect(out.failure_signatures).toEqual([]);
    expect(out.event_refs?.failed_call).toEqual({ count: 0 });
    expect(Object.keys(out.not_recorded!)).toEqual(["failure_runs"]);
  });
  it("the collector counts the in-area calls of the covered kinds, call layer only", async () => {
    const table = diagTable([], { failureKinds: ["mcp"] });
    table.capabilities.per_call_failures = "recorded";
    const r = await runDiag([{ type: "prompt", text: "p" }, { type: "call", id: "a", tool: "m1", kind: "mcp" }, { type: "call", id: "b", tool: "Read", kind: "read" }], { table });
    expect(r.state.diag?.failureCover).toEqual({ kinds: ["mcp"], calls: 1, failed: 0 });
    expect(r.state.diag?.failureGaps).toHaveProperty("failure_runs");
    expect(r.state.diag?.failureGaps).not.toHaveProperty("failure_signatures");
  });
});

describe("one failed-call definition (0117)", () => {
  const A = idOf(1);
  const base = () => new CodexThread(A).meta().started("a").context("a").user("a", "go").reason("a");
  const fail = (id: string, out: string) => ({ type: "CommandExecution", id, command: ["sh", "-c", "x"], parsed_cmd: [], status: "failed", exit_code: 1, aggregated_output: out });
  it("an exec call whose item failed counts once in stats, event_refs and lookup, under the item's last output line (0117.AC1)", async () => {
    const t = base().custom("a", "x1", "exec", "await tools.exec_command({cmd:'cat a && ls docs'})")
      .item("a", fail("i1", "line one\nls: docs: No such file or directory\n"))
      .output("a", "x1", [{ type: "input_text", text: "Script completed\nWall time 0.1 seconds\nOutput:\n" }, { type: "input_text", text: "x" }], true)
      .tur("a", "r1", new CodexThread("x").usage(1));
    const r = await runX([{ thread: t }]);
    expect(r.state.stats!.counts.failedCalls).toBe(1);
    expect(r.state.diag?.eventRefs?.failed_call).toMatchObject({ count: 1, first: { pos: "8" } });
    expect(r.state.diag?.signatures?.items[0]).toMatchObject({ signature: "exec: ls: docs: No such file or directory", count: 1 });
    expect(threadOf(r, A).layers?.item.failed_calls).toBe(1);
  });
  it("a script that failed itself keeps its caption line, and its two failed items add nothing (0117.AC2, 0079.AC4)", async () => {
    const t = base().custom("a", "x1", "exec", "run()").item("a", fail("i1", "")).item("a", fail("i2", ""))
      .output("a", "x1", [{ type: "input_text", text: "Script failed\nWall time 0.1 seconds\nOutput:\n" }], true).tur("a", "r1", new CodexThread("x").usage(1));
    const r = await runX([{ thread: t }]);
    expect(r.state.stats!.counts.failedCalls).toBe(1);
    expect(r.state.diag?.eventRefs?.failed_call?.count).toBe(1);
    expect(r.state.diag?.signatures?.items[0]).toMatchObject({ signature: "exec: Script failed", count: 1 });
  });
  it("a direct exec_command and its same-id failed item count once, by method format (0117.AC3)", async () => {
    const t = base().call("a", "c1", "exec_command", { cmd: "false" }).item("a", { ...fail("c1", "boom\n") })
      .output("a", "c1", "Process exited with code 1\nOutput:\nboom").tur("a", "r1", new CodexThread("x").usage(1));
    const r = await runX([{ thread: t }]);
    expect(r.state.stats!.counts.failedCalls).toBe(1);
    expect(threadOf(r, A).failedCalls).toEqual({ count: 1, by_method: { format: 1 } });
    expect(r.state.diag?.eventRefs?.failed_call?.count).toBe(1);
    expect(r.state.diag?.signatures?.items[0]?.signature).toBe("exec_command: Process exited with code #");
  });
  it("a failed item with no output names its exit code (0117.AC1)", async () => {
    const t = base().custom("a", "x1", "exec", "run()").item("a", { ...fail("i1", ""), exit_code: 128 })
      .output("a", "x1", [{ type: "input_text", text: "Script completed\nOutput:\n" }], true).tur("a", "r1", new CodexThread("x").usage(1));
    const r = await runX([{ thread: t }]);
    expect(r.state.diag?.signatures?.items[0]?.signature).toBe("exec: exit code #");
  });
});
