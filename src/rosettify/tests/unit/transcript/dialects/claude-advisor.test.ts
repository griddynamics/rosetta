/** Claude advisor sub-calls (FR-TRNS-0076). Content is invented test data. */
import { describe, expect, it } from "vitest";
import { claudeRunner, threadOf } from "./claude-helpers.js";
import { SESSION_ID, Thread, textBlock, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { session } from "../engine/dig-lookup/helpers.js";

const runClaude = claudeRunner();

describe("FR-TRNS-0076 advisor sub-calls", () => {
  const advisor = (callId: string): Record<string, unknown> => ({ type: "server_tool_use", id: callId, name: "advisor", input: {} });
  const advisorResult = (callId: string): Record<string, unknown> => ({ type: "advisor_tool_result", tool_use_id: callId, content: { type: "advisor_result", encrypted_content: "e".repeat(40) } });
  const iterations = [
    { type: "message", input_tokens: 2, output_tokens: 5, cache_read_input_tokens: 500, cache_creation_input_tokens: 100 },
    { type: "advisor_message", model: "adv-1", input_tokens: 900, output_tokens: 40, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    { type: "message", input_tokens: 2, output_tokens: 7, cache_read_input_tokens: 600, cache_creation_input_tokens: 0 },
  ];
  const build = (): Thread => new Thread().prompt("go")
    .assistant("m1", [toolUse("t1", "Read", { file_path: "/w/a.ts" })], usage(1, 1000, 0, 3)).result("t1", "r")
    .assistant("m2", [advisor("srv1"), advisorResult("srv1")], usage(4, 1100, 100, 12), { usageExtra: { iterations } })
    .assistant("m3", [textBlock("done")], usage(1, 650, 0, 2));

  it("context, peak, cache reuse follow the caller's last request; the advisor is counted apart, as a field and a stats total", async () => {
    const r = await runClaude({ main: build() });
    const t = threadOf(r, SESSION_ID);
    // the top-level classes sum both caller requests: 4 + 1100 + 100 = 1204; the caller's own last request is 2 + 600
    expect(t.peakContext?.tokens).toBe(1001);
    expect(t.tokens[0]).toMatchObject({ input: 6, cache_read: 2750, cache_write: 100, output: 17 });
    expect(t.advisor).toEqual([{ model: "adv-1", calls: 1, input: 900, output: 40, cache_read: 0, cache_write: 0 }]);
    expect(r.state.stats?.counts.advisor).toEqual({ calls: 1, input: 900, output: 40, cache_read: 0, cache_write: 0 });
    // m1 reads 1000 from cache, m2's request reads 600, m3 650: one drop of 400, not an inflated one
    expect(r.state.diag?.cache?.drops).toEqual([expect.objectContaining({ pos: "5", drop: 400 })]);
  });
  it("the advisor is a normalized tool with a call and a result", async () => {
    const r = await runClaude({ main: build() });
    const calls = threadOf(r, SESSION_ID).turns[0]!.calls;
    expect(calls.map((c) => c.tool)).toContain("advisor");
    expect(r.state.diag?.outputChars?.byTool).toEqual({ Read: 1 });
    expect(claudeTable.toolKinds["advisor"]).toBe("other");
  });
  it("a session without iterations has no advisor tokens", async () => {
    const r = await runClaude({ main: new Thread().prompt("go").assistant("m1", [textBlock("x")], usage(1, 2, 3, 4)) });
    expect(threadOf(r, SESSION_ID).advisor).toBeUndefined();
    expect(r.state.stats?.counts.advisor).toBeUndefined();
  });
});
