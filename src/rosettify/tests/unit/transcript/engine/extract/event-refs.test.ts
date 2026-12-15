/** Extract: event refs keep first and last ref when the lists are cut (FR-TRNS-0084). Content is invented test data. */
import { describe, expect, it } from "vitest";
import { Thread, textBlock, toolUse, usage } from "../../../../fixtures/transcript/claude.js";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import { session } from "../dig-lookup/helpers.js";
import type { ExtractResult } from "../../../../../src/commands/transcript/output-types.js";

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

describe("FR-TRNS-0084 first and last refs are never cut", () => {
  it("a budget that cuts the ref lists keeps first_ref, last_ref and prev_ref on a real session", async () => {
    const t = new Thread().prompt("go").tick(1);
    for (let i = 0; i < 40; i++) t.assistant(`m${i}`, [toolUse(`r${i}`, "Read", { file_path: "/w/same.ts" })], usage(1, 100 * (i + 1), 0, 1)).tick(1).result(`r${i}`, "ok").tick(1);
    const s = session({ main: t });
    type R = { result: { cut?: Array<{ removed: string }>; overflowed?: boolean; diagnostics: { repeated_calls: Array<Record<string, unknown>>; context_jumps: Array<Record<string, unknown>> } } };
    let r: R | undefined;
    // the smallest budget the diagnostics fit with their ref lists cut (below it the output ceiling pages the section out)
    for (let b = 9000; b > 1500 && !r; b -= 50) {
      const x = (await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: s.main, sections: "diagnostics,cut", budget_bytes: b } as never)) as unknown as R;
      if (!x.result.overflowed && (x.result.cut ?? []).some((c) => c.removed.startsWith("refs of diagnostics"))) r = x;
    }
    expect(r).toBeDefined();
    const rep = r!.result.diagnostics.repeated_calls[0]!;
    expect(rep).toMatchObject({ tool: "Read", count: 40, first_ref: "main:2", last_ref: "main:80" });
    for (const j of r!.result.diagnostics.context_jumps) expect(j).toHaveProperty("prev_ref");
  });
});

describe("event refs keep first and last ref when top_n cuts the lists", () => {
  it("failed calls and spawns keep count, first_ref and last_ref at top_n 1", async () => {
    const s = twoThreads();
    const r = (await run({ agent: "claude", path: s.main, sections: "diagnostics", top_n: 1 })).result!;
    const ev = r.diagnostics!.event_refs!;
    expect(ev["failed_call"]!.count).toBe(3);
    expect(ev["failed_call"]!.first_ref).toMatch(/^main:\d+$/);
    expect(ev["failed_call"]!.last_ref).not.toBe(ev["failed_call"]!.first_ref);
    expect(ev["spawn"]).toMatchObject({ count: 1 });
    expect(ev["interrupt"]).toEqual({ count: 0 });
    expect(ev["spawn"]!.first_ref).toBe(ev["spawn"]!.last_ref);
  });
});
