/** Cursor facts through the dialect and the engine: turns, times, tools, artifacts, skills. FR-TRNS-0036, 0050, 0066, 0069, 0070, 0073, 0080, 0082. */
import { describe, expect, it } from "vitest";
import { parseStamp, stampOf, argsOf } from "../../../../src/commands/transcript/dialects/cursor-content.js";
import type { EntryFacts } from "../../../../src/commands/transcript/dialects/types.js";
import { cursorTable } from "../../../../src/commands/transcript/tables/cursor.js";
import { CursorThread, dynamicTask, stamp, subId, textPart, toolPart } from "../../../fixtures/transcript/cursor.js";
import { cursorDialect } from "../../../../src/commands/transcript/dialects/cursor.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { factsOfThread, paramsFor, runCursor, threadOf, writeAndTrack } from "./cursor-helpers.js";
import { SESSION_ID } from "../../../fixtures/transcript/cursor.js";

const T1 = stamp("Oct", 2, 2026, "11:20 AM");

describe("<timestamp> tags (FR-TRNS-0069)", () => {
  it("parses 12-hour clocks, noon and midnight, and keeps the offset as written", () => {
    expect(parseStamp("Friday, Oct 2, 2026, 11:20 AM (UTC-4)")).toEqual({ iso: "2026-10-02T15:20:00.000Z", offset: "UTC-4" });
    expect(parseStamp("Mon, Jan 5, 2026, 12:05 AM (UTC+0)")).toEqual({ iso: "2026-01-05T00:05:00.000Z", offset: "UTC+0" });
    expect(parseStamp("Mon, Jan 5, 2026, 12:05 PM (UTC)")).toEqual({ iso: "2026-01-05T12:05:00.000Z", offset: "UTC" });
    expect(parseStamp("Tue, Mar 3, 2026, 9:30 PM (UTC+5:30)")).toEqual({ iso: "2026-03-03T16:00:00.000Z", offset: "UTC+5:30" });
    expect(parseStamp("Dec 31, 2026, 11:59 PM (UTC-12)")?.iso).toBe("2027-01-01T11:59:00.000Z");
  });
  it("returns nothing for a shape it does not know", () => {
    expect(parseStamp("yesterday at noon")).toBeUndefined();
    expect(parseStamp("Fri, Foo 2, 2026, 11:20 AM (UTC-4)")).toBeUndefined();
    expect(parseStamp("Fri, Oct 2, 2026, 13:20 AM (UTC-4)")).toBeUndefined();
    expect(stampOf("<user_query>x</user_query>")).toBeUndefined();
  });
  it("gives the prompt record an approximate time with the offset (0069.AC3) and a session start/end from the tags", async () => {
    const t = new CursorThread().prompt("a", { stamp: T1 }).say("ok").prompt("b", { stamp: stamp("Oct", 2, 2026, "12:20 PM") });
    const r = await runCursor(t);
    expect(r.state.approx).toBe(true);
    expect(r.state.startOffset).toBe("UTC-4");
    expect(r.state.start).toBe("2026-10-02T15:20:00.000Z");
    expect(r.state.end).toBe("2026-10-02T16:20:00.000Z");
    expect(r.state.wallS).toBe(3600);
    expect(threadOf(r, SESSION_ID).gaps).toEqual([]);
  });
  it("leaves start, end and wall out when no tag exists", async () => {
    const r = await runCursor(new CursorThread().prompt("a").say("ok"));
    expect(r.state.start).toBeUndefined();
    expect(r.state.wallS).toBeUndefined();
  });
});

describe("turns (FR-TRNS-0066, 0073)", () => {
  it("starts a turn at each <user_query> record; wrapper-only records do not (0066.AC2)", async () => {
    const t = new CursorThread().prompt("one", { stamp: T1 }).say("a")
      .wrapper("timestamp", "x").wrapper("git_status", "clean")
      .raw({ role: "user", message: { content: [textPart(`<timestamp>${T1}</timestamp>\n<git_status>\nclean\n</git_status>`)] } })
      .prompt("two", { wrappers: [["attached_files", "f"]] });
    const th = threadOf(await runCursor(t), SESSION_ID);
    expect(th.turns).toHaveLength(2);
    expect(th.turns[0]?.prompt).toBe("one");
    expect(th.turns[0]?.injected).toEqual({ timestamp: 2, git_status: 2 });
    expect(th.turns[1]?.prompt).toBe("two");
    expect(th.turns[1]?.injected).toEqual({ attached_files: 1 });
  });
  it("counts a user record with no tag as a fallback prompt, not a human one", () => {
    const { per } = factsOfThread(new CursorThread().plainUser("raw text"));
    expect(per[0]?.[0]?.turn).toEqual({ start: { prompt: "raw text", fallback: true } });
  });
  it("takes the turn status from turn_ended: success ok, error failed, aborted aborted (0073.AC3)", async () => {
    const t = new CursorThread().prompt("a").say("x").turnEnded("success")
      .prompt("b").turnEnded("error", "You've reached your monthly usage limit\nsecond line")
      .prompt("c").turnEnded("aborted");
    const th = threadOf(await runCursor(t), SESSION_ID);
    expect(th.turns.map((x) => x.status)).toEqual(["ok", "failed", "aborted"]);
    expect(th.failedTurns).toBe(2);
    expect(th.failedCalls).toEqual({ count: 0, by_method: {} });
  });
  it("tolerates a turn_ended before any prompt, back-to-back ends and an end with no status", async () => {
    const t = new CursorThread().turnEnded("success").prompt("a").say("x").turnEnded("error", "User aborted request").turnEnded("aborted").raw({ type: "turn_ended" });
    const r = await runCursor(t);
    expect(threadOf(r, SESSION_ID).turns).toHaveLength(1);
    expect(r.warnings.filter((w) => w.code === "unknown_type" || w.code === "anomaly")).toEqual([]);
  });
  it("lists a queued prompt (a prompt right after a prompt) as a heuristic mid-turn message, still one turn each", async () => {
    const t = new CursorThread().prompt("a").prompt("b").say("x").prompt("c");
    const r = await runCursor(t);
    expect(threadOf(r, SESSION_ID).turns).toHaveLength(3);
    const iv = r.state.diag?.interventions;
    expect(iv?.counts).toEqual({ mid_turn_message: 1 });
    expect(iv?.items[0]).toMatchObject({ kind: "mid_turn_message", method: "heuristic", pos: "2" });
  });
  it("does not call a wrapper record before a prompt a queued prompt", async () => {
    const r = await runCursor(new CursorThread().prompt("a").wrapper("git_status", "g").prompt("b"));
    expect(r.state.diag?.interventions?.total ?? 0).toBe(0);
  });
  it("lists a turn_ended error starting 'User aborted' as an interrupt, text-heuristic (0084)", async () => {
    const t = new CursorThread().prompt("a").say("x").turnEnded("error", "User aborted request").prompt("b").turnEnded("error", "User aborted/interrupted manually.").prompt("c").turnEnded("error", "[unavailable] PING timed out");
    const iv = (await runCursor(t)).state.diag?.interventions;
    expect(iv?.counts).toEqual({ interrupt: 2 });
    expect(iv?.items.map((i) => i.method)).toEqual(["text-heuristic", "text-heuristic"]);
  });
});

describe("tools (FR-TRNS-0036, 0052, 0078, 0080)", () => {
  it("counts aliases under one name (0036.AC2) and never pairs calls with results", async () => {
    const t = new CursorThread().prompt("a")
      .tool("Read", { path: "/w/a.ts" }).tool("ReadFile", { path: "/w/b.ts" }).tool("rg", { pattern: "x" }).tool("ask_question", { title: "t" })
      .tool("updateCurrentStep", {}).tool("GetDynamicTool", {});
    const th = threadOf(await runCursor(t), SESSION_ID);
    const tools = [...((await runCursor(t)).state.aggregates?.session.tools.values() ?? [])].map((x) => [x.tool, x.count]);
    expect(th.toolCalls).toBe(6);
    expect(Object.fromEntries(tools)).toEqual({ Read: 2, Grep: 1, AskQuestion: 1, UpdateCurrentStep: 1, GetDynamicTools: 1 });
    expect(th.failedCalls).toEqual({ count: 0, by_method: {} });
    expect(th.modelCalls).toBe(0);
    expect(th.tokens).toEqual([]);
  });
  it("gives AskQuestion the role ask_user and a shell sleep the role sleep (0052.AC2)", async () => {
    const t = new CursorThread().prompt("a").tool("AskQuestion", { title: "t" }).tool("Shell", { command: "sleep 5", block_until_ms: 8000 }).tool("Shell", { command: "ls" });
    const th = threadOf(await runCursor(t), SESSION_ID);
    expect(th.turns[0]?.calls.map((c) => c.role)).toEqual(["ask_user", "sleep", undefined]);
    const { per } = factsOfThread(t);
    expect(per[2]?.[1]?.call).toMatchObject({ shellVerb: "sleep", timeoutMs: 8000 });
  });
  it("takes artifacts from path keys, patch text, shell commands, urls and queries", () => {
    const patch = "*** Begin Patch\n*** Update File: /w/p.ts\n@@\n-a\n+b\n*** End Patch";
    const { per } = factsOfThread(new CursorThread().prompt("a")
      .tool("Write", { path: "/w/new.ts", contents: "x" }).tool("StrReplace", { path: "/w/e.ts", old_string: "a", new_str: "b" }).tool("Delete", { path: "/w/d.ts" })
      .tool("ApplyPatch", patch).tool("WebFetch", { url: "https://example.org/a" }).tool("WebSearch", { search_term: "q" })
      .tool("Write", {}).tool("Shell", { command: "cat /w/s.txt" }));
    const arts = per.slice(1).map((f) => f[1]?.artifacts?.map((a) => `${a.kind}:${a.op ?? ""}:${a.value}`));
    expect(arts[0]).toEqual(["file:write:/w/new.ts"]);
    expect(arts[1]).toEqual(["file:edit:/w/e.ts"]);
    expect(arts[2]).toEqual(["file:delete:/w/d.ts"]);
    expect(arts[3]).toEqual(["file:edit:/w/p.ts"]);
    expect(arts[4]).toEqual(["url::https://example.org/a"]);
    expect(arts[5]).toEqual(["query::q"]);
    expect(arts[6]).toBeUndefined();
    expect(arts[7]).toEqual(["file:read:/w/s.txt"]);
  });
  it("tolerates string inputs and non-object inputs", () => {
    const t = new CursorThread().prompt("a").tool("Shell", "ls").tool("Read", null).tool("StrReplace", { old_string: "a" }).tool("Mystery", 7);
    expect(() => factsOfThread(t)).not.toThrow();
  });
  it("keeps every MCP call under its server or namespace", () => {
    const { per } = factsOfThread(new CursorThread().prompt("a")
      .tool("CallMcpTool", { server: "srv", toolName: "do", arguments: { a: 1 } }).tool("CallDynamicTool", { namespace: "cursor", toolName: "Other", arguments: {} }));
    expect(per[1]?.[1]?.call?.tool).toMatchObject({ name: "CallMcpTool", ns: "srv", kind: "mcp" });
    expect(per[2]?.[1]?.call?.tool).toMatchObject({ name: "CallDynamicTool", ns: "cursor", kind: "mcp" });
    expect(per[2]?.[1]?.artifacts).toEqual([{ kind: "mcp", value: "cursor/Other", method: "native" }]);
  });
});

describe("spawns (FR-TRNS-0050, 0063)", () => {
  it("reads Task, Subagent and a dynamic Task with a malformed argument string; the spawn ref stays null", async () => {
    const main = new CursorThread().prompt("go")
      .tool("Task", { subagent_type: "explore", prompt: "one two three", run_in_background: true, model: "fast", resume: "r" })
      .tool("Subagent", { subagent_type: "shell", prompt: "x y" })
      .assistant([dynamicTask("a b c d e")]);
    const subs = [new CursorThread().prompt("one two three"), new CursorThread().prompt("x y")];
    const r = await runCursor(main, subs);
    const { per } = factsOfThread(main);
    expect(per[1]?.[1]?.call?.spawn).toEqual({ args: { subagent_type: "explore", run_in_background: true, model: "fast", resume: "r" }, type: "explore", model: "fast", promptWords: 3 });
    expect(per[2]?.[1]?.call?.spawn).toEqual({ args: { subagent_type: "shell" }, type: "shell", promptWords: 2 });
    expect(per[3]?.[1]?.call?.spawn).toEqual({ args: { subagent_type: "explore", run_in_background: false, model: "fast" }, type: "explore", model: "fast", promptWords: 5 });
    expect(per[3]?.[1]?.call?.tool.kind).toBe("spawn");
    const children = r.state.threads.filter((t) => !t.isMain);
    expect(children.map((c) => c.parent)).toEqual([SESSION_ID, SESSION_ID]);
    expect(children.every((c) => c.spawnRef === null && !c.unlinked)).toBe(true);
    expect(r.warnings.filter((w) => w.code === "unlinked_thread")).toEqual([]);
    expect(r.state.stats?.counts.subagents).toBe(3);
  });
  it("omits the prompt words when the argument string does not parse (never 0)", () => {
    const { per } = factsOfThread(new CursorThread().prompt("go").tool("CallDynamicTool", { namespace: "cursor", toolName: "Task", arguments: "{not json" }).tool("CallDynamicTool", { namespace: "cursor", toolName: "Task" }));
    for (const i of [1, 2]) expect(per[i]?.[1]?.call?.spawn).toEqual({ args: {} });
  });
  it("decodes arguments with stray closing braces and rejects the rest", () => {
    expect(argsOf('{"a":1}}')).toEqual({ a: 1 });
    expect(argsOf('{"a":{"b":1}}}}')).toEqual({ a: { b: 1 } });
    expect(argsOf('{"a":1}}}}}}')).toBeUndefined();
    expect(argsOf("[1]")).toBeUndefined();
    expect(argsOf(5)).toBeUndefined();
    expect(argsOf({ a: 1 })).toEqual({ a: 1 });
  });
  it("sorts 12 subagent files under the parent with 12 spawn calls and no spawn rows (no result to link)", async () => {
    const main = new CursorThread().prompt("go");
    const subs: CursorThread[] = [];
    for (let i = 0; i < 12; i++) { main.assistant([dynamicTask(`job ${i}`)]); subs.push(new CursorThread().prompt(`job ${i}`).say("done").turnEnded("success")); }
    const r = await runCursor(main, subs);
    expect(r.state.threads).toHaveLength(13);
    expect(r.state.stats?.counts.subagents).toBe(12);
    expect(threadOf(r, SESSION_ID).toolCalls).toBe(12);
    // FR-TRNS-0085: one row per spawn call, unlinked here
    expect(r.state.diag?.delegation?.spawnRows).toHaveLength(12);
    expect(r.state.diag?.delegation?.spawnRows.every((x) => x.child === undefined)).toBe(true);
    expect(r.state.threads.filter((t) => t.nativeId !== SESSION_ID).map((t) => t.nativeId).sort()).toEqual(Array.from({ length: 12 }, (_, i) => subId(i + 1)).sort());
  });
});

describe("plans (FR-TRNS-0087)", () => {
  it("reads a TodoWrite snapshot and a merge call as create and update events", async () => {
    const todos = (...s: string[]) => s.map((st, i) => ({ id: `i${i}`, content: `step ${i}`, status: st }));
    const t = new CursorThread().prompt("a")
      .tool("TodoWrite", { merge: false, todos: todos("pending", "pending") })
      .tool("TodoWrite", { merge: true, todos: [{ id: "i0", content: "step 0", status: "completed" }, { id: "i9", content: "new", status: "pending" }] })
      .assistant([toolPart("CallDynamicTool", { namespace: "cursor", toolName: "TodoWrite", arguments: { merge: true, todos: [{ id: "i1", content: "step 1", status: "completed" }] } })]);
    const { per } = factsOfThread(t);
    expect(per[1]?.[1]?.plan).toEqual({ mode: "snapshot", items: [{ id: "i0", text: "step 0", status: "pending" }, { id: "i1", text: "step 1", status: "pending" }] });
    expect(per[2]?.map((f) => f.plan)).toEqual([undefined, { mode: "event", op: "update", id: "i0", text: "step 0", status: "completed" }, { mode: "event", op: "create", id: "i9", text: "new", status: "pending" }]);
    expect(per[3]?.[1]?.plan).toMatchObject({ mode: "event", op: "update", id: "i1" });
    const led = (await runCursor(t)).state.diag?.ledger;
    expect(led).toBeDefined();
  });
  it("todos and merge given as JSON strings are read like the list and the boolean; the ledger gives the end state (0086)", async () => {
    const t = new CursorThread().prompt("a")
      .tool("TodoWrite", { merge: "false", todos: JSON.stringify([{ id: "1", content: "one", status: "completed" }, { id: "2", content: "two", status: "pending" }]) })
      .tool("TodoWrite", { merge: "false", todos: JSON.stringify([{ id: "3", content: "three", status: "in_progress" }]) })
      .tool("TodoWrite", { merge: "true", todos: JSON.stringify([{ id: "3", content: "three", status: "completed" }]) })
      .tool("TodoWrite", { todos: "not json" });
    const { per } = factsOfThread(t);
    expect(per[1]?.[1]?.plan).toEqual({ mode: "snapshot", items: [{ id: "1", text: "one", status: "completed" }, { id: "2", text: "two", status: "pending" }] });
    expect(per[3]?.[1]?.plan).toMatchObject({ mode: "event", op: "update", id: "3", status: "completed" });
    expect(per[4]?.[1]?.plan).toBeUndefined();
    const led = [...((await runCursor(t)).state.diag?.ledger?.threads.values() ?? [])][0];
    expect(led).toMatchObject({ created: 3, updates: 3, itemsAtEnd: 1, completedAtEnd: 1, openAtEnd: 0 });
  });
});

describe("skills and wrappers (FR-TRNS-0082, 0087)", () => {
  it("reads <manually_attached_skills> as loaded skills with their characters", async () => {
    const body = "rules text\npath: /store/skills/alpha/SKILL.md\nother: /store/skills/beta/SKILL.md";
    const t = new CursorThread().prompt("a", { wrappers: [["manually_attached_skills", body]] });
    const { per } = factsOfThread(t);
    expect(per[0]?.map((f) => f.skill?.name)).toEqual([undefined, undefined, "alpha", "beta"]);
    expect(per[0]?.filter((f) => f.instruction).map((f) => f.instruction?.kind)).toEqual(["skill", "skill"]);
    const r = await runCursor(t);
    expect([...(r.state.aggregates?.session.skillsLoaded.values() ?? [])].map((s) => s.name).sort()).toEqual(["alpha", "beta"]);
  });
  it("records a skills block with no path as one nameless load", () => {
    const { per } = factsOfThread(new CursorThread().prompt("a", { wrappers: [["manually_attached_skills", "no paths here"]] }));
    expect(per[0]?.some((f) => f.skill?.state === "loaded" && f.skill.name === undefined)).toBe(true);
  });
  it("reads SKILL.md reads as skill loads through the shared file rules", () => {
    const { per } = factsOfThread(new CursorThread().prompt("a").tool("Read", { path: "/store/skills/gamma/SKILL.md" }));
    expect(per[1]?.[1]?.artifacts?.some((a) => a.kind === "skill")).toBe(true);
  });
});

describe("assistant text (FR-TRNS-0059)", () => {
  it("counts non-blank text parts per turn and keeps the last one", async () => {
    const t = new CursorThread().prompt("a").assistant([textPart("hello there"), toolPart("Read", { path: "/w/a" }), textPart("   "), textPart("done now")]).say("");
    const turn = threadOf(await runCursor(t), SESSION_ID).turns[0];
    expect(turn?.assistantTexts).toBe(2);
    expect(turn?.lastTextPos).toBe("2");
  });
});

describe("table guards (FR-TRNS-0036, 0052, 0070)", () => {
  const declared = new Set(Object.values(cursorTable.knownTypes).flatMap((m) => Object.values(m)));
  const sample = new CursorThread().prompt("a", { stamp: T1, wrappers: [["git_status", "g"], ["manually_attached_skills", "/s/x/SKILL.md"]] }).say("t")
    .tool("Shell", { command: "ls" }).tool("TodoWrite", { todos: [{ id: "1", content: "c", status: "pending" }] }).wrapper("attached_files", "f").plainUser("raw")
    .turnEnded("success").raw({ role: "system", message: { content: [] } }).raw({ type: "strange" }).raw("7");
  it("declares every role the dialect emits", () => {
    const roles = new Set<string>();
    for (const fs of factsOfThread(sample).per) for (const f of fs) if (f.role) roles.add(f.role);
    expect([...roles].filter((r) => !declared.has(r as never))).toEqual([]);
    expect([...roles].sort()).toEqual(["injected", "metadata", "model_call", "prompt", "tool_call"]);
  });
  it("emits only discriminator values the table knows for its own records", () => {
    const unknown: string[] = [];
    for (const fs of factsOfThread(new CursorThread().prompt("a").say("b").tool("Read", {}).turnEnded("success")).per) {
      for (const f of fs as EntryFacts[]) for (const [p, v] of f.discriminators) if (cursorTable.knownTypes[p]?.[v] === undefined) unknown.push(`${p}=${v}`);
    }
    expect(unknown).toEqual([]);
  });
  it("marks tokens, models, calls, results, hooks and durations not recorded and the SQLite metrics as switch-backed (0070)", () => {
    const c = cursorTable.capabilities;
    for (const m of ["tokens", "model_calls", "per_call_input", "per_call_context", "tool_durations", "hooks", "tool_output_chars", "context_jumps", "time_breakdown", "cache_reuse", "rejected_call", "permission_denial", "hook_block", "hook_context", "agent_definition", "fork_mode", "messages", "api_errors"] as const) {
      expect(c[m], m).toBe("not_recorded");
    }
    expect(c.model).toEqual({ switch: "include_sqlite" });
    expect(c.context_pct).toEqual({ switch: "include_sqlite" });
    // the database holds tool-result counts and errors (FR-TRNS-0021), so the reason names the switch (FR-TRNS-0023)
    expect(c.tool_results).toEqual({ switch: "include_sqlite" });
    expect(c.per_call_failures).toEqual({ switch: "include_sqlite" });
    for (const m of ["timestamps", "interrupt", "mid_turn_message", "assistant_text", "turn_status"] as const) expect(c[m], m).toBe("recorded");
  });
  it("holds the call roles and aliases of the format as data", () => {
    expect(cursorTable.callRoles).toEqual({ AskQuestion: "ask_user", TodoWrite: "plan", "shell:sleep": "sleep" });
    expect(cursorTable.toolAliases["ReadFile"]).toBe("Read");
    expect(cursorTable.notificationKinds).toEqual([]);
    expect(cursorTable.instructionPaths).toEqual([]);
  });
});

describe("edge shapes (FR-TRNS-0036, 0080)", () => {
  it("handles an empty user record, an MCP call with no server, a patch under input, a spawn with no type, id-less todos and a bad head", async () => {
    const t = new CursorThread().raw({ role: "user", message: { content: [] } })
      .tool("CallMcpTool", {}).tool("CallMcpTool", { server: "s" }).tool("CallDynamicTool", {}).tool("ApplyPatch", { input: "*** Begin Patch\n*** Add File: /w/n.ts\n+x\n*** End Patch" })
      .tool("Task", { prompt: "a b" }).tool("TodoWrite", { todos: [{ content: "no id" }], merge: true }).tool("TodoWrite", { todos: [{ content: "no id" }] })
      .tool("Mystery", undefined);
    const { per } = factsOfThread(t);
    expect(per[0]?.[0]?.role).toBe("metadata");
    expect(per[1]?.[1]?.artifacts).toEqual([{ kind: "mcp", value: "CallMcpTool", method: "native" }]);
    expect(per[2]?.[1]?.call?.tool.ns).toBe("s");
    expect(per[4]?.[1]?.artifacts?.[0]).toMatchObject({ kind: "file", value: "/w/n.ts" });
    expect(per[5]?.[1]?.call?.spawn).toEqual({ args: {}, promptWords: 2 });
    expect(per[6]?.[1]?.plan).toMatchObject({ mode: "event", op: "create", text: "no id" });
    expect(per[7]?.[1]?.plan).toMatchObject({ mode: "snapshot" });
    expect(() => per[8]).not.toThrow();
  });
  it("starts the thread start from a head that is not JSON as no start", async () => {
    const s = writeAndTrack(new CursorThread().raw("{broken").prompt("a"));
    const d = await cursorDialect.discover(s.main, paramsFor(s.main), new WarningSink());
    expect(d.threads[0]?.start).toBeUndefined();
  });
});
