/** Claude through extract: subagent meta output and the not-recorded report of what its switches supply. FR-TRNS-0022.AC1, 0023. */
import { afterEach, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../src/commands/transcript/output-types.js";
import { type ClaudeSession, SESSION_ID, Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { expandNotRecorded } from "../../../fixtures/transcript/warnings.js";

const open: ClaudeSession[] = [];
afterEach(() => open.splice(0).forEach((s) => s.cleanup()));

async function extract(input: Record<string, unknown>): Promise<ExtractResult> {
  const main = new Thread().prompt("go").tick(1)
    .assistant("m1", [toolUse("tm", "Agent", { subagent_type: "reviewer", prompt: "do it please" })], usage(10, 100, 5, 20)).tick(1)
    .result("tm", "started", { toolUseResult: { agentId: "aa11" } });
  const a = new Thread(true, "aa11").plain("task").tick(1).assistant("a1", [textBlock("done")], usage(1, 0, 0, 1));
  const meta = { agentType: "meta-type", description: "review it", spawnDepth: 2, finished: true, requestShape: "single", toolUseId: "tm" };
  const s = writeClaudeSession({ main, subs: [{ agentId: "aa11", thread: a, meta }] });
  open.push(s);
  const r = await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: s.main, ...input } as never);
  expect(r.ok, r.error ?? "").toBe(true);
  return r.result as ExtractResult;
}

const notRecorded = (r: ExtractResult, metric: string): string | undefined =>
  expandNotRecorded(r.warnings).find((w) => w.code === "not_recorded" && w.message.startsWith(`${metric} `))?.message;

describe("subagent meta (FR-TRNS-0022.AC1, FR-TRNS-0023)", () => {
  it("outputs description, spawn depth, finished, request shape and tool use id of the thread under include_subagent_meta", async () => {
    const r = await extract({ include_subagent_meta: true });
    const row = r.threads!.find((t) => t.id === "aa11")!;
    expect(row.role).toBe("meta-type");
    expect(row.subagent_meta).toEqual({ description: "review it", spawn_depth: 2, finished: true, request_shape: "single", tool_use_id: "tm" });
    expect(r.threads!.find((t) => t.id === SESSION_ID)!.subagent_meta).toBeUndefined();
    for (const m of ["spawn_depth", "finished", "request_shape"]) expect(notRecorded(r, m)).toBeUndefined();
  });
  it("leaves subagent_meta out and reports spawn depth, finished, request shape and persisted output not recorded, naming the switch, without it", async () => {
    const r = await extract({});
    expect(r.threads!.every((t) => t.subagent_meta === undefined)).toBe(true);
    expect(notRecorded(r, "spawn_depth")).toBe("spawn_depth is not recorded: needs include_subagent_meta");
    expect(notRecorded(r, "finished")).toContain("needs include_subagent_meta");
    expect(notRecorded(r, "request_shape")).toContain("needs include_subagent_meta");
    expect(notRecorded(r, "persisted_output")).toContain("needs include_tool_results");
  });
});
