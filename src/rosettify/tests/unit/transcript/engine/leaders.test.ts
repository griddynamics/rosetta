/** Token leaders: totals, token split and phases (FR-TRNS-0101). Content is invented test data. */
import { describe, expect, it } from "vitest";
import { phasesOf, threadTotal, tokenSplit, totalOf } from "../../../../src/commands/transcript/engine/leaders.js";
import type { ThreadAnalysis } from "../../../../src/commands/transcript/engine/analysis-types.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";

async function call<T>(input: Record<string, unknown>): Promise<T> {
  const env = (await transcriptToolDef.run(input as never)) as unknown as { ok: boolean; result: T; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
const thread = (o: Partial<ThreadAnalysis> & { nativeId: string }): ThreadAnalysis =>
  ({ alias: o.nativeId, isMain: false, turns: [], tokens: [], ...o }) as ThreadAnalysis;

describe("token leaders (FR-TRNS-0101)", () => {
  it("totalOf adds input, cache_read, cache_write and output, never reasoning; undefined when nothing is recorded", () => {
    expect(totalOf({ input: 1, cache_read: 2, cache_write: 3, output: 4, reasoning: 100 })).toBe(10);
    expect(totalOf({ output: 5 })).toBe(5);
    expect(totalOf({})).toBeUndefined();
    expect(totalOf(undefined)).toBeUndefined();
  });

  it("tokenSplit gives the total, main and subagent totals and shares, the largest thread and the top subagents", () => {
    const main = thread({ nativeId: "m", isMain: true, tokens: [{ model: "a", input: 60, output: 10 }, { model: "b", output: 5 }] as never, peakContext: { tokens: 50, thread: "m", pos: "3" } as never });
    const k1 = thread({ nativeId: "k1", tokens: [{ model: "a", input: 20 }] as never });
    const k2 = thread({ nativeId: "k2", tokens: [{ model: "a", input: 5 }] as never });
    const none = thread({ nativeId: "k3" });
    const s = tokenSplit([main, k1, k2, none], (id) => `s-${id}`, 1)!;
    expect(s).toEqual({
      total: 100, main_total: 75, main_share: 0.75, subagents_total: 25, subagents_share: 0.25,
      largest: { thread: "s-m", total: 75, share: 0.75, peak_context: 50 }, top_subagents: [{ thread: "s-k1", total: 20, share: 0.2 }],
    });
    expect(threadTotal(none)).toBeUndefined();
    expect(tokenSplit([none], (id) => id)).toBeUndefined();
  });

  it("phasesOf: a main prompt phase holds its own calls plus every subagent spawned in it, descendants included through the subtree", () => {
    const main = thread({
      nativeId: "m", isMain: true, tokens: [{ model: "a", input: 30 }] as never,
      promptPhases: [
        { tokens: {}, spawned: [] },
        { ref: "m:1", tokens: { input: 10 }, spawned: ["k1"] },
        { ref: "m:9", tokens: { input: 20 }, spawned: [] },
      ],
    });
    const k1 = thread({ nativeId: "k1", tokens: [{ model: "a", input: 40 }] as never, subtree: { tokens: { input: 70 }, modelCalls: 0, toolCalls: 0, threads: 2 } });
    const k2 = thread({ nativeId: "k2", parent: "k1", tokens: [{ model: "a", input: 30 }] as never });
    const p = phasesOf([main, k1, k2], (id) => id)!;
    expect(p.total).toBe(100);
    expect(p.rows).toEqual([{ phase: 1, ref: "m:1", tokens: 80, share: 0.8 }, { phase: 2, ref: "m:9", tokens: 20, share: 0.2 }]);
    expect(p.largest.phase).toBe(1);
    expect(phasesOf([k1], (id) => id)).toBeUndefined();
    expect(phasesOf([thread({ nativeId: "m", isMain: true, promptPhases: [{ tokens: {}, spawned: [] }, { ref: "m:1", tokens: {}, spawned: [] }] })], (id) => id)).toBeUndefined();
  });
  it("phasesOf: a child of main with no spawning call falls in the phase of its creation time; phase 0 is shown when it holds tokens", () => {
    const t0 = Date.UTC(2026, 0, 1);
    const main = thread({
      nativeId: "m", isMain: true, tokens: [{ model: "a", input: 50 }] as never,
      promptPhases: [{ tokens: {}, spawned: [] }, { ref: "m:3", ms: t0 + 60_000, tokens: { input: 20 }, spawned: [] }, { ref: "m:8", ms: t0 + 120_000, tokens: { input: 30 }, spawned: [] }],
    });
    const early = thread({ nativeId: "g", parent: "m", created: new Date(t0).toISOString(), start: new Date(t0 + 200_000).toISOString(), tokens: [{ model: "a", input: 25 }] as never });
    const late = thread({ nativeId: "h", parent: "m", start: new Date(t0 + 130_000).toISOString(), tokens: [{ model: "a", input: 25 }] as never });
    const p = phasesOf([main, early, late], (id) => id)!;
    expect(p.rows).toEqual([
      { phase: 0, ref: "m:", tokens: 25, share: 0.25 }, { phase: 1, ref: "m:3", tokens: 20, share: 0.2 }, { phase: 2, ref: "m:8", tokens: 55, share: 0.55 },
    ]);
  });
});
