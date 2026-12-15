/** Claude thread rows, empty-input calls and sidecar spawn links (FR-TRNS-0111, 0112). Content is invented test data. */
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";

const cleanups: Array<() => void> = [];
async function extract(input: Record<string, unknown>): Promise<ExtractResult> {
  const env = (await transcriptToolDef.run({ subcommand: "extract", ...input } as never)) as unknown as { ok: boolean; result: ExtractResult; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

describe("Claude rows and diagnostics (user records, empty-input calls, sidecar spawn link)", () => {
  function session(o: { meta?: boolean } = {}) {
    const main = new Thread().prompt("one").tick(1)
      .assistant("m1", [textBlock("a")], usage(10, 90, 0, 1)).tick(1)
      .assistant("m2", [toolUse("e1", "advisor", {})], usage(10, 0, 90, 1)).tick(1).result("e1", "advice").tick(1)
      .prompt("two").tick(1)
      .assistant("m3", [textBlock("b")], usage(1, 1, 0, 1)).tick(1)
      .assistant("m4", [textBlock("c")], usage(1, 1, 0, 1)).tick(1)
      .assistant("m5", [toolUse("s1", "Bash", { command: "f=/tmp/out; sleep 9; tail $f" })], usage(1, 1, 0, 1)).tick(1).result("s1", "x").tick(1)
      .assistant("m6", [toolUse("s2", "Bash", { command: "sleep 5" })], usage(1, 1, 0, 1)).tick(1).result("s2", "x").tick(1)
      .assistant("m7", [toolUse("s3", "Monitor", { id: "b1" })], usage(1, 1, 0, 1)).tick(1).result("s3", "x").tick(1)
      // a rejected spawn: its result names no agent id, only the sidecar links the child
      .assistant("m8", [toolUse("ag1", "Agent", { subagent_type: "reviewer", prompt: "check it" })], usage(1, 1, 0, 1)).tick(1)
      .result("ag1", "rejected", {}, true).tick(1);
    const kid = new Thread(true, "k1").plain("task").tick(1).meta("Base directory for this skill: /x").tick(1)
      .assistant("k1a", [toolUse("kr", "Read", { file_path: "/w/a.md" })], usage(3, 7, 11, 13)).tick(1).result("kr", "body").tick(1)
      .plain("follow-up").tick(1).assistant("k1b", [textBlock("ok")], usage(3, 7, 11, 13));
    const s = writeClaudeSession({ main, subs: [{ agentId: "k1", thread: kid, ...(o.meta !== false ? { meta: { agentType: "reviewer", toolUseId: "ag1" } } : {}) }] });
    cleanups.push(s.cleanup);
    return s;
  }

  it("thread rows give user_records (no tool result) and the prompt ref of the turn with the most assistant texts", async () => {
    const s = session();
    const r = await extract({ agent: "claude", path: s.main, sections: "threads" });
    const main = r.threads!.find((t) => t.alias === "main")!;
    const kid = r.threads!.find((t) => t.alias !== "main")!;
    expect(main.user_records).toBe(2);
    expect(kid.user_records).toBe(3);
    expect(kid.turns).toBeGreaterThanOrEqual(1);
    expect(main.assistant_texts).toMatchObject({ max: 2, max_ref: expect.stringMatching(/^main:\d+$/), turns: 2 });
    const second = r.threads!.find((t) => t.alias === "main")!.assistant_texts!.max_ref;
    expect(Number(second.split(":")[1])).toBeGreaterThan(4);
  });

  it("stats count empty-input calls; diagnostics give the session cache-read share and polling totals by tool and thread", async () => {
    const s = session();
    const r = await extract({ agent: "claude", path: s.main, sections: "stats,diagnostics" });
    expect(r.stats!.empty_input_calls).toBe(1);
    expect(r.diagnostics!.cache_share!.calls).toBe(10);
    expect(r.diagnostics!.cache_share!.mean).toBeGreaterThan(0);
    // the assignment-only first statement has no verb: only `sleep 5` and Monitor make the loop
    expect(r.stats!.polling_calls).toBe(2);
    expect(r.diagnostics!.polling_by_tool).toEqual({ Bash: 1, Monitor: 1 });
    expect(r.diagnostics!.polling_by_thread).toEqual({ main: 2 });
    expect(r.diagnostics!.polling[0]!.tools).toEqual({ Bash: 1, Monitor: 1 });
  });

  it("a spawn row whose result names no child is linked through the sidecar toolUseId; without the switch a warning names it", async () => {
    const s = session();
    const on = await extract({ agent: "claude", path: s.main, sections: "diagnostics", include_subagent_meta: true });
    const row = on.diagnostics!.spawn_rows!.find((x) => x.ref.startsWith("main:"))!;
    expect(row.child).toMatch(/^s[0-9a-f]+$/);
    expect(row.first_call).toMatchObject({ input: 3, context: 21 });
    const off = await extract({ agent: "claude", path: s.main, sections: "diagnostics" });
    expect(off.diagnostics!.spawn_rows![0]!.child).toBeNull();
    expect(off.warnings.find((w) => w.code === "unlinked_thread" && w.message.includes("--include-subagent-meta"))).toMatchObject({ count: 1, first_ref: row.ref });
  });
});
