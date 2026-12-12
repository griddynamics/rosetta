/** Cursor through extract: not-recorded reporting and diagnostics facts. FR-TRNS-0023, 0052, 0059, 0069, 0070, 0073, 0075-0077, 0079, 0084-0087, 0089. */
import { afterEach, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../src/commands/transcript/output-types.js";
import { CursorThread, SESSION_ID, buildStateDb, dynamicTask, sqliteAvailable, stamp, textPart, toolPart } from "../../../fixtures/transcript/cursor.js";
import { runCursor, writeAndTrack } from "./cursor-helpers.js";
import { expandNotRecorded } from "../../../fixtures/transcript/warnings.js";

afterEach(() => undefined);

async function extract(main: CursorThread, subs: CursorThread[] = [], input: Record<string, unknown> = {}): Promise<{ ok: boolean; result: ExtractResult; error: string | null }> {
  const s = writeAndTrack(main, subs);
  return (await transcriptToolDef.run({ subcommand: "extract", agent: "cursor", path: s.main, ...input } as never)) as never;
}

const session = (): CursorThread => new CursorThread()
  .prompt("first", { stamp: stamp("Oct", 2, 2026, "11:20 AM") }).say("hello").tool("Shell", { command: "ls", block_until_ms: 1000 }).tool("Read", { path: "/w/a.ts" }).turnEnded("success")
  .prompt("second", { stamp: stamp("Oct", 2, 2026, "11:50 AM") }).tool("AskQuestion", { title: "t" }).turnEnded("error", "User aborted request");

describe("what the default run lacks (FR-TRNS-0023, 0069, 0070)", () => {
  it("FR-TRNS-0070, 0073: per-call failures are not recorded, so failure_runs and failure_signatures are omitted, not empty lists; the turn-level signature is in turn_failure_signatures (0079, 0109)", async () => {
    const r = await extract(session());
    expect(r.result.diagnostics?.failure_runs).toBeUndefined();
    expect(r.result.stats?.failure_runs).toBeUndefined();
    expect(expandNotRecorded(r.result.warnings).some((x) => x.code === "not_recorded" && x.message.startsWith("per_call_failures "))).toBe(true);
    expect(r.result.diagnostics?.failure_signatures).toBeUndefined();
    expect(r.result.diagnostics?.turn_failure_signatures?.[0]?.signature).toContain("User aborted");
    expect(expandNotRecorded(r.result.warnings).find((x) => x.message.startsWith("per_call_failures "))?.message).toContain("failure_signatures, failure_runs and failed counts are not recorded");
  });
  it("reports model not recorded with a reason naming include_sqlite (0023.AC2)", async () => {
    const r = await extract(session());
    expect(r.ok).toBe(true);
    const w = expandNotRecorded(r.result.warnings).find((x) => x.code === "not_recorded" && x.message.startsWith("model "));
    expect(w?.message).toContain("include_sqlite");
    expect(r.result.session?.models).toBeUndefined();
    expect(r.result.session?.switches.include_sqlite).toBe(false);
  });
  it("keeps model not recorded when include_sqlite is on but the database gave no value (0021.AC2)", async () => {
    const r = await extract(session(), [], { include_sqlite: true, sqlite_path: "/nowhere/state.vscdb" });
    expect(r.ok).toBe(true);
    expect(expandNotRecorded(r.result.warnings).some((x) => x.code === "sqlite_unavailable")).toBe(true);
    const w = expandNotRecorded(r.result.warnings).find((x) => x.code === "not_recorded" && x.message.startsWith("model "));
    expect(w?.message).toBe("model is not recorded: include_sqlite is on but the database was unavailable (see sqlite_unavailable)");
    expect(r.result.session?.models).toBeUndefined();
    const cp = expandNotRecorded(r.result.warnings).find((x) => x.code === "not_recorded" && x.message.startsWith("context_pct "));
    expect(cp?.message).toBe("context_pct is not recorded: include_sqlite is on but the database was unavailable (see sqlite_unavailable)");
  });
  it("reports the SQLite model in session.models and the main thread row, not only in session.sqlite (0021)", async () => {
    if (!(await sqliteAvailable())) return;
    const db = await buildStateDb([{ id: SESSION_ID, model: "model-x", contextPct: 12.5, tools: [{ result: "ok" }] }]);
    try {
      db.close(true);
      const r = await extract(session(), [], { include_sqlite: true, sqlite_path: db.file });
      expect(r.ok, r.error ?? "").toBe(true);
      expect(r.result.session?.sqlite?.model).toBe("model-x");
      expect(r.result.session?.models).toEqual(["model-x"]);
      expect(r.result.threads?.[0]?.models).toEqual(["model-x"]);
    } finally {
      db.cleanup();
    }
  });
  it("reports tool results, per-call failures, durations and per-entry timestamps not recorded, naming the switch where one supplies them (0023)", async () => {
    const r = await extract(session());
    const msg = (m: string) => expandNotRecorded(r.result.warnings).find((x) => x.code === "not_recorded" && x.message.startsWith(`${m} `))?.message;
    expect(msg("tool_results")).toBe("tool_results is not recorded: needs include_sqlite");
    expect(msg("per_call_failures")).toMatch(/^per_call_failures is not recorded: needs include_sqlite; failure_signatures/);
    expect(msg("tool_durations")).toBe("tool_durations is not recorded: the format does not record it");
    expect(msg("timestamps(per entry)")).toContain("<timestamp> tag of a prompt");
  });
  it("reports context_pct as needing include_sqlite while the switch is off (F3)", async () => {
    const r = await extract(session());
    expect(expandNotRecorded(r.result.warnings).find((x) => x.code === "not_recorded" && x.message.startsWith("context_pct "))?.message).toBe("context_pct is not recorded: needs include_sqlite");
  });
  it("warns timestamps not recorded when no prompt carries a <timestamp> tag, and omits start and end (0070)", async () => {
    const r = await extract(new CursorThread().prompt("no stamp").say("hi").turnEnded("success"));
    const w = expandNotRecorded(r.result.warnings).find((x) => x.code === "not_recorded" && x.message.startsWith("timestamps "));
    expect(w).toBeDefined();
    expect(r.result.session?.start).toBeUndefined();
    expect(r.result.session?.end).toBeUndefined();
    const stamped = await extract(session());
    expect(expandNotRecorded(stamped.result.warnings).some((x) => x.code === "not_recorded" && x.message.startsWith("timestamps "))).toBe(false);
  });
  it("labels the session start approximate and keeps the offset (0069.AC3); per-call durations are not recorded", async () => {
    const r = await extract(session());
    expect(r.result.session).toMatchObject({ start: "2026-10-02T15:20:00.000Z", end: "2026-10-02T15:50:00.000Z", wall_s: 1800, approx: true, start_offset: "UTC-4" });
    const msgs = expandNotRecorded(r.result.warnings).filter((x) => x.code === "not_recorded").map((x) => x.message.split(" ")[0]);
    expect(msgs).toEqual(expect.arrayContaining(["tool_output_chars", "context_jumps", "time_breakdown", "cache_reuse", "rejected_call", "permission_denial", "hook_block", "hook_context", "agent_definition", "fork_mode"]));
  });
  it("emits no token field on any thread row and reports tokens not recorded (0070.AC2)", async () => {
    const r = await extract(session());
    for (const row of r.result.threads ?? []) {
      expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["tokens"]));
      expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["model_calls"]));
    }
    expect(expandNotRecorded(r.result.warnings).some((x) => x.code === "not_recorded" && x.message.startsWith("tokens "))).toBe(true);
    expect(expandNotRecorded(r.result.warnings).some((x) => x.code === "not_recorded" && x.message.startsWith("model_calls "))).toBe(true);
  });
  it("counts one failed turn and reports per-call failures not recorded (0073.AC3)", async () => {
    const r = await extract(session());
    expect(r.result.stats?.failed_turns).toBe(1);
    expect(r.result.stats?.failed_calls).toBeUndefined();
    expect(r.result.stats?.model_calls).toBeUndefined();
    expect(expandNotRecorded(r.result.warnings).some((x) => x.code === "not_recorded" && x.message.startsWith("per_call_failures "))).toBe(true);
  });
  it("adds no warning for a clean session beyond the not-recorded list", async () => {
    const r = await extract(session());
    expect(expandNotRecorded(r.result.warnings).filter((x) => x.code !== "not_recorded")).toEqual([]);
  });
});

describe("diagnostics facts (FR-TRNS-0052, 0059, 0079, 0084-0087)", () => {
  it("0052: roles ask_user, sleep and plan reach the call rows; AwaitShell has no role", async () => {
    const t = new CursorThread().prompt("a").tool("AskQuestion", {}).tool("Shell", { command: "sleep 3" }).tool("TodoWrite", { todos: [] }).tool("AwaitShell", { task_id: "1" });
    const r = await runCursor(t);
    expect(r.state.threads[0]?.turns[0]?.calls.map((c) => c.role)).toEqual(["ask_user", "sleep", "plan", undefined]);
  });
  it("0079: a turn_ended error is a turn-level signature; no call has an error text", async () => {
    const t = new CursorThread().prompt("a").turnEnded("error", "[unavailable] PING timed out").prompt("b").turnEnded("error", "[unavailable] PING timed out").prompt("c").turnEnded("error");
    const sig = (await runCursor(t)).state.diag?.signatures;
    expect(sig?.items).toHaveLength(0);
    expect(sig?.turnItems).toHaveLength(1);
    expect(sig?.turnItems[0]).toMatchObject({ count: 2 });
    expect(sig?.turnItems[0]?.signature.startsWith("turn: ")).toBe(true);
  });
  it("0084: user questions, interrupts and queued prompts are listed, rejected calls are not recorded", async () => {
    const t = new CursorThread().prompt("a").tool("AskQuestion", {}).turnEnded("error", "User aborted request").prompt("b").prompt("c");
    const r = await runCursor(t);
    expect(r.state.diag?.interventions?.counts).toEqual({ user_question: 1, interrupt: 1, mid_turn_message: 1 });
    expect(r.state.diag?.notRecorded).toEqual(expect.arrayContaining(["rejected_call"]));
  });
  it("0085: an unlinked spawn call has a row with child null and its prompt words; cross-thread reads work over paths", async () => {
    const main = new CursorThread().prompt("go").tool("Read", { path: "/w/shared.ts" }).assistant([dynamicTask("a b c")]);
    const kid = new CursorThread().prompt("a b c").tool("Read", { path: "/w/shared.ts" });
    const r = await runCursor(main, [kid]);
    expect(r.state.diag?.delegation?.spawnRows).toMatchObject([{ promptWords: 3 }]);
    expect(r.state.diag?.delegation?.spawnRows[0]?.child).toBeUndefined();
    expect(r.state.diag?.delegation?.crossThreadReads.total).toBe(1);
    expect(r.state.diag?.notRecorded).toEqual(expect.arrayContaining(["fork_mode"]));
  });
  it("0086: a TodoWrite ledger, direct and through a dynamic call", async () => {
    const todos = (...s: string[]) => s.map((st, i) => ({ id: `i${i}`, content: `c${i}`, status: st }));
    const t = new CursorThread().prompt("a").tool("TodoWrite", { merge: false, todos: todos("pending", "in_progress") })
      .assistant([toolPart("CallDynamicTool", { namespace: "cursor", toolName: "TodoWrite", arguments: { merge: true, todos: [{ id: "i0", content: "c0", status: "completed" }] } })]);
    const led = (await runCursor(t)).state.diag?.ledger;
    expect(led).toMatchObject({ items: 2, completed: 1, openAtEnd: 1 });
  });
  it("0087: a skill block is an instruction load with characters; hook context and agent definitions are not recorded", async () => {
    const t = new CursorThread().prompt("a", { wrappers: [["manually_attached_skills", "see /s/alpha/SKILL.md for details"]] });
    const r = await runCursor(t);
    const loads = r.state.diag?.instructions?.threads.get(r.state.mainId)?.loads;
    expect(loads?.map((l) => [l.kind, l.name]).sort()).toEqual([["skill", "alpha"]]);
    expect(loads?.[0]?.chars).toBeGreaterThan(0);
    expect(r.state.diag?.notRecorded).toEqual(expect.arrayContaining(["hook_context", "agent_definition"]));
  });
  it("0059: assistant text parts are counted per turn", async () => {
    const t = new CursorThread().prompt("a").assistant([textPart("x y"), toolPart("Read", { path: "/p" })]).say("z");
    expect((await runCursor(t)).state.threads[0]?.turns[0]?.assistantTexts).toBe(2);
  });
  it("0075, 0076, 0077, 0089: output chars, context jumps, time breakdown and cache reuse are not recorded", async () => {
    const r = await runCursor(session());
    expect(r.state.diag?.notRecorded).toEqual(expect.arrayContaining(["tool_output_chars", "context_jumps", "time_breakdown", "cache_reuse"]));
    expect(r.state.threads[0]?.outputChars).toBeUndefined();
    expect(r.state.threads[0]?.time).toBeUndefined();
    expect(r.state.threads[0]?.cacheReadShare).toBeUndefined();
  });
});
