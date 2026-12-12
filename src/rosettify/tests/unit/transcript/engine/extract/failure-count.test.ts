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
