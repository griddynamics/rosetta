/** Extract: not recorded versus empty (FR-TRNS-0070, 0108, 0109). Content is invented test data. */
import { describe, expect, it } from "vitest";
import { shapeStats } from "../../../../../src/commands/transcript/engine/overview-stats.js";
import { shapeDiagnostics, FULL_DIAG } from "../../../../../src/commands/transcript/engine/diagnostics-shape.js";
import { cursorTable } from "../../../../../src/commands/transcript/tables/cursor.js";
import { copilotVscodeTable } from "../../../../../src/commands/transcript/tables/copilot.js";
import { claudeTable } from "../../../../../src/commands/transcript/tables/claude.js";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage } from "../../../../fixtures/transcript/claude.js";
import { session } from "../dig-lookup/helpers.js";

const run = async (input: Record<string, unknown>): Promise<{ ok: boolean; result?: ExtractResult; error?: string }> =>
  (await transcriptToolDef.run({ subcommand: "extract", ...input } as never)) as never;
function twoThreads() {
  const main = new Thread().prompt("go").tick(1)
    .assistant("m1", [toolUse("tm", "Agent", { subagent_type: "reviewer", prompt: "p" })], usage(10, 100, 5, 20)).tick(1)
    .result("tm", "started", { toolUseResult: { agentId: "aa11" } }).tick(1)
    .assistant("m2", [toolUse("b1", "Bash", { command: "false" }), toolUse("b2", "Bash", { command: "false" })], usage(5, 50, 0, 10)).tick(1)
    .results([{ id: "b1", content: "Exit code 1", error: true }, { id: "b2", content: "Exit code 1", error: true }]).tick(1)
    .assistant("m3", [toolUse("b3", "Bash", { command: "false" })], usage(5, 50, 0, 10)).tick(1)
    .result("b3", "Exit code 1", {}, true);
  const kid = new Thread(true, "aa11").plain("task").tick(1).assistant("k1", [textBlock("x")], usage(1, 10, 0, 1)).tick(1);
  return session({ main, subs: [{ agentId: "aa11", thread: kid }] });
}

describe("FR-TRNS-0070 not recorded versus empty", () => {
  const counts = { threads: 1, turns: 1, prompts: 1, injected: 0, modelCalls: 0, toolCalls: 0, failedCalls: 0, failedTurns: 0, fileReads: 0, fileWrites: 0, fileEdits: 0, fileDeletes: 0, distinctFiles: 0, webRequests: 0, mcpCalls: 0, skillsLoaded: 0, hookRuns: 0, subagents: 0, tokens: {} };
  const st = (failedCalls: number) => ({ counts: { ...counts, failedCalls }, facets: {} }) as never;
  it("a failed count of 0 is left out when the format records failures for some tools only; a count above 0 stays", () => {
    expect(shapeStats(st(0), copilotVscodeTable)).not.toHaveProperty("failed_calls");
    expect(shapeStats(st(2), copilotVscodeTable)).toMatchObject({ failed_calls: 2 });
    expect(shapeStats(st(0), claudeTable)).toMatchObject({ failed_calls: 0 });
    expect(shapeStats(st(0), cursorTable)).not.toHaveProperty("failed_calls");
  });
  const sig = (i: number, tool: string) => ({ signature: `${tool}: e${i}`, count: 1, firstRef: { thread: "t", pos: "1" }, lastRef: { thread: "t", pos: "1" }, threads: ["t"] });
  const diag = (notRecorded: string[], partial: boolean, sigs: number, turns = 0) => ({
    notRecorded, ...(partial ? { failuresPartial: true } : {}),
    signatures: {
      total: sigs + turns, distinct: sigs + turns, noText: 0, untracked: 0, items: Array.from({ length: sigs }, (_, i) => sig(i, "Bash")),
      turnItems: Array.from({ length: turns }, (_, i) => sig(i, "turn")), turnDistinct: turns,
    },
  }) as never;
  const shape = (d: never) => shapeDiagnostics(d, { threads: [] } as never, { alias: (x) => x, inArea: () => true }, FULL_DIAG);
  it("failure_signatures is absent when per-call failures are not recorded, or partial with none found; turn-level errors are only in turn_failure_signatures (0109)", () => {
    expect(shape(diag(["per_call_failures"], false, 0))).not.toHaveProperty("failure_signatures");
    expect(shape(diag([], true, 0))).not.toHaveProperty("failure_signatures");
    expect(shape(diag([], true, 1)).failure_signatures).toHaveLength(1);
    expect(shape(diag([], false, 0)).failure_signatures).toEqual([]);
    expect(shape(diag([], false, 0))).not.toHaveProperty("turn_failure_signatures");
    const cursorLike = shape(diag(["per_call_failures"], false, 0, 2));
    expect(cursorLike).not.toHaveProperty("failure_signatures");
    expect(cursorLike.turn_failure_signatures?.map((s) => s.signature)).toEqual(["turn: e0", "turn: e1"]);
  });
  it("FR-TRNS-0108 repeat_max names the first call, count 1, below the threshold, only when no call repeats (0108)", () => {
    const rep = (items: unknown[]) => ({ repeated: { total: items.length, items }, failureRuns: { total: 0, items: [] }, rewritten: { total: 0, items: [] },
      polling: { total: 0, calls: 0, items: [], byTool: {}, byThread: {} }, firstCall: { thread: "t", tool: "Read", pos: "3" } });
    const none = shape({ ...(diag([], false, 0) as object), repetition: rep([]) } as never);
    expect(none.repeat_max).toEqual({ count: 1, below_threshold: true, tool: "Read", thread: "t", first_ref: "t:3" });
    const some = shape({ ...(diag([], false, 0) as object), repetition: rep([{ tool: "Read", thread: "t", count: 2, refs: [], last: { thread: "t", pos: "4" } }]) } as never);
    expect(some).not.toHaveProperty("repeat_max");
  });
});

describe("FR-TRNS-0070: empty versus not recorded", () => {
  const counts = { threads: 1, turns: 1, prompts: 1, injected: 0, modelCalls: 0, toolCalls: 0, failedCalls: 0, failedTurns: 0, fileReads: 0, fileWrites: 0, fileEdits: 0, fileDeletes: 0, distinctFiles: 0, webRequests: 0, mcpCalls: 0, skillsLoaded: 0, hookRuns: 0, subagents: 0, tokens: {}, failureRuns: 0 };
  const state = { counts, facets: {} } as never;
  it("stats.interventions lists every kind the table records with 0 when none happened, and none it does not", () => {
    expect(shapeStats(state, cursorTable).interventions).toEqual({ interrupt: 0, mid_turn_message: 0, user_question: 0 });
    expect(shapeStats(state, claudeTable).interventions).toMatchObject({ interrupt: 0, rejected_call: 0, mid_turn_message: 0 });
  });
  it("failure_runs is left out when the format records failures for some tools only", () => {
    expect(shapeStats(state, copilotVscodeTable)).not.toHaveProperty("failure_runs");
  });
  it("compactions are absent for a format that records none, an empty map for one that does", async () => {
    expect(cursorTable.capabilities.compactions).toBe("not_recorded");
    expect(claudeTable.capabilities.compactions).toBe("recorded");
    const s = twoThreads();
    const r = (await run({ agent: "claude", path: s.main, sections: "diagnostics" })).result!;
    expect(r.diagnostics!.compaction_counts ?? r.diagnostics!.compactions).toEqual({});
  });
});
