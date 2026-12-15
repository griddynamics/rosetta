/** Claude dialect, record level: what each record becomes. FR-TRNS-0036, 0061, 0066, 0068, 0073, 0080, 0082, 0083. */
import { describe, expect, it } from "vitest";
import { Thread, textBlock, thinkingBlock, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { factsOfThread, claudeRunner } from "./claude-helpers.js";

const runC = claudeRunner();

const all = (t: Thread) => {
  const r = factsOfThread(t);
  return { ...r, flat: r.per.flat() };
};

describe("assistant records", () => {
  it("emits a model call's usage once, from the LAST record of the message.id group, at that record (0068.AC1)", () => {
    const t = new Thread().prompt("go").assistant("m1", [thinkingBlock(), textBlock("a"), toolUse("t1", "Read", { file_path: "/a" })], usage(5, 100, 7, 40), { first: 3 });
    t.assistant("m2", [textBlock("b")], usage(6, 1, 1, 2));
    const { flat, end } = all(t);
    const tokens = [...flat, ...end].filter((f) => f.tokens);
    expect(tokens).toHaveLength(2);
    expect(tokens[0]?.tokens).toMatchObject({ key: "m1", input: 5, cache_read: 100, cache_write: 7, output: 40, context: 112, model: "claude-test-1" });
    expect(tokens[0]?.pos).toBe("4");
    expect(tokens[1]?.pos).toBe("5");
    expect(flat.filter((f) => f.call)[0]?.call?.mc).toBe("m1");
  });
  it("turns a <synthetic> record into an API error, not a model call (0068)", () => {
    const { flat, end } = all(new Thread().prompt("go").synthetic());
    expect(flat.some((f) => f.apiError)).toBe(true);
    expect([...flat, ...end].some((f) => f.tokens)).toBe(false);
  });
  it("maps text blocks to assistantText shapes without keeping the text (0059)", () => {
    const { flat } = all(new Thread().prompt("go").assistant("m1", [textBlock("one two\nthree"), textBlock("   ")], usage(1)));
    const texts = flat.filter((f) => f.assistantText);
    expect(texts).toHaveLength(1);
    expect(texts[0]?.assistantText).toEqual({ words: 3, chars: 13, lines: 2, kind: "text" });
  });
  it("records the thinking duration (0077)", () => {
    const t = new Thread().prompt("go").assistant("m1", [thinkingBlock()], usage(1), { extra: { thinkingDurationMs: 1234 } });
    expect(all(t).flat.find((f) => f.durations)?.durations).toEqual({ thinking_ms: 1234 });
  });
  it("builds a call with tool, id, input key, shell verb and timeout (0036, 0052, 0078)", () => {
    const t = new Thread().prompt("go").assistant("m1", [
      toolUse("t1", "Bash", { command: "FOO=1  sleep 5 && echo ok", timeout: 9000 }),
      toolUse("t2", "Monitor", { command: "x", timeout_ms: 30000 }),
      toolUse("t3", "mcp__srv__do", { b: 1, a: 2 }),
    ], usage(1));
    const calls = all(t).flat.filter((f) => f.call).map((f) => f.call!);
    expect(calls[0]).toMatchObject({ id: "t1", mc: "m1", shellVerb: "sleep", timeoutMs: 9000, tool: { name: "Bash", kind: "shell", layer: "call" } });
    expect(calls[1]?.timeoutMs).toBe(30000);
    expect(calls[2]).toMatchObject({ tool: { name: "mcp__srv__do", ns: "srv", kind: "mcp" } });
    expect(calls[2]?.inputKey).toBe('{"a":2,"b":1}');
  });
  it("an advisor server-tool call keeps its input as identical-call key like any tool (0078: tool plus canonical JSON input)", () => {
    const t = new Thread().prompt("go").assistant("m1", [{ type: "server_tool_use", id: "s1", name: "advisor", input: {} }], usage(1));
    const c = all(t).flat.find((f) => f.call?.tool.name === "advisor")?.call;
    expect(c?.inputKey).toBe("{}");
  });
  it("detects artifacts of native tools, shell commands, URLs and queries (0080)", () => {
    const t = new Thread().prompt("go").assistant("m1", [
      toolUse("t1", "Read", { file_path: "/w/a.ts" }), toolUse("t2", "Write", { file_path: "/w/b.ts", content: "x" }),
      toolUse("t3", "Edit", { file_path: "/w/c.ts" }), toolUse("t4", "Bash", { command: "echo hi > /w/d.txt" }),
      toolUse("t5", "WebFetch", { url: "https://example.org/x" }), toolUse("t6", "WebSearch", { query: "q" }),
      toolUse("t7", "Read", { file_path: "/w/skills/s1/SKILL.md" }),
    ], usage(1));
    const art = all(t).flat.filter((f) => f.call).map((f) => f.artifacts ?? []);
    expect(art[0]).toEqual([{ kind: "file", value: "/w/a.ts", op: "read", method: "native" }]);
    expect(art[1]?.[0]).toMatchObject({ op: "write", value: "/w/b.ts" });
    expect(art[2]?.[0]).toMatchObject({ op: "edit" });
    expect(art[3]).toEqual(expect.arrayContaining([{ kind: "file", value: "/w/d.txt", op: "write", method: "shell-heuristic", via: ">" }]));
    expect(art[4]?.[0]).toMatchObject({ kind: "url", value: "https://example.org/x" });
    expect(art[5]?.[0]).toMatchObject({ kind: "query", value: "q" });
    expect(art[6]).toEqual(expect.arrayContaining([{ kind: "skill", value: "s1", op: "read", method: "native" }]));
  });
  it("describes a spawn without the prompt text: words, type, model, fork mode (0050, 0085)", () => {
    const t = new Thread().prompt("go").assistant("m1", [
      toolUse("t1", "Agent", { subagent_type: "reviewer", model: "opus", run_in_background: true, prompt: "one two three four", description: "d" }),
      toolUse("t2", "Agent", { subagent_type: "fork", prompt: "x" }),
    ], usage(1));
    const s = all(t).flat.filter((f) => f.call?.spawn).map((f) => f.call!.spawn!);
    expect(s[0]).toEqual({ args: { subagent_type: "reviewer", model: "opus", run_in_background: true }, type: "reviewer", model: "opus", promptWords: 4 });
    expect(s[1]?.mode).toBe("fork");
  });
  it("records a sent message with its peer (0061.AC1)", () => {
    const t = new Thread().prompt("go").assistant("m1", [toolUse("t1", "SendMessage", { to: "aa11", message: "hi" })], usage(1));
    const f = all(t).flat.find((x) => x.message);
    expect(f?.message).toEqual({ dir: "sent", peer: "aa11" });
    expect(f?.call?.to).toBe("aa11");
  });
  it("makes plan facts: TodoWrite snapshot, TaskUpdate event, TaskCreate event once the result names the id (0086)", () => {
    const t = new Thread().prompt("go").assistant("m1", [
      toolUse("t1", "TodoWrite", { todos: [{ content: "a", status: "completed" }, { activeForm: "b", status: "pending" }] }),
      toolUse("t2", "TaskUpdate", { taskId: "7", status: "done" }), toolUse("t3", "TaskCreate", { subject: "s" }),
    ], usage(1)).result("t3", "created", { toolUseResult: { task: { id: 9 } } });
    const plans = all(t).flat.filter((f) => f.plan).map((f) => f.plan);
    expect(plans[0]).toEqual({ mode: "snapshot", items: [{ text: "a", status: "completed" }, { text: "b", status: "pending" }] });
    expect(plans[1]).toEqual({ mode: "event", op: "update", id: "7", status: "done" });
    expect(plans[2]).toEqual({ mode: "event", op: "create", id: "9", text: "s" });
  });
});

describe("user records", () => {
  it("pairs a result by tool_use_id with a failure, its first line and sizes, with or without toolUseResult (0073.AC1)", () => {
    const t = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Bash", {}), toolUse("t2", "Bash", {})], usage(1))
      .results([{ id: "t1", content: "\n\nboom 1\nsecond", error: true }, { id: "t2", content: [{ type: "text", text: "abc" }, { type: "image", source: { data: "AAAA" } }] }]);
    const r = all(t).flat.filter((f) => f.result).map((f) => f.result!);
    expect(r[0]).toEqual({ callId: "t1", failed: { method: "format" }, outputChars: 15, errorText: "boom 1", isError: true });
    expect(r[1]).toEqual({ callId: "t2", outputChars: 3, opaqueChars: 4, isError: false });
  });
  it("links a spawn through toolUseResult.agentId and notes a timeout and a persisted pointer (0050, 0078, 0022)", () => {
    const t = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Agent", {}), toolUse("t2", "Bash", {})], usage(1))
      .result("t1", "x", { toolUseResult: { agentId: "aa11" } })
      .result("t2", "y", { toolUseResult: { timedOutAfterMs: 1000, persistedOutputPath: "/p/t.txt", persistedOutputSize: 99 } });
    const r = all(t).flat.filter((f) => f.result).map((f) => f.result!);
    expect(r[0]?.spawnLink).toBe("aa11");
    expect(r[1]).toMatchObject({ timedOut: true, persisted: { path: "/p/t.txt", size: 99 } });
  });
  it("reports files the harness saw changed through the shell, with method format (0080.AC1)", () => {
    const t = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Bash", {})], usage(1))
      .result("t1", "x", { toolUseResult: { bashEditDiff: { changedFiles: ["/w/a", { path: "/w/b" }, 3] } } });
    expect(all(t).flat.find((f) => f.result)?.artifacts).toEqual([
      { kind: "file", value: "/w/a", op: "edit", method: "format" }, { kind: "file", value: "/w/b", op: "edit", method: "format" },
    ]);
  });
  it("marks denials and user rejections (0079, 0084)", () => {
    const t = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Bash", {}), toolUse("t2", "Bash", {}), toolUse("t3", "Bash", {}), toolUse("t4", "Bash", {})], usage(1))
      .result("t1", "x", { toolDenialKind: "automode-blocked" }, true)
      .result("t2", "x", { toolDenialKind: "user-rejected" }, true)
      .result("t3", "x", { permissionDecision: { decision: "reject", source: "config" } }, true)
      .result("t4", "x", { permissionDecision: { decision: "reject", source: "user_reject" } }, true);
    const f = all(t).flat.filter((x) => x.result);
    expect(f.map((x) => x.block?.kind)).toEqual(["permission_denial", "permission_denial", "permission_denial", "permission_denial"]);
    expect(f.map((x) => x.intervention?.kind)).toEqual([undefined, "rejected_call", undefined, "rejected_call"]);
  });
  it("starts a turn at an origin-human prompt and an interrupt marker is injected, not a turn (0066, 0084)", () => {
    const { flat } = all(new Thread().prompt("go").add({ type: "user", isMeta: false, message: { content: [{ type: "text", text: "[x]" }] }, interruptedMessageId: "m", timestamp: "2026-01-01T00:00:00.000Z" }));
    expect(flat.filter((f) => f.turn && "start" in f.turn)).toHaveLength(1);
    const i = flat.find((f) => f.intervention);
    expect(i?.intervention).toEqual({ kind: "interrupt", method: "format" });
    expect(i?.turn).toEqual({ injected: "interrupt" });
  });
  it("FR-TRNS-0084: the interrupt text marker without interruptedMessageId is an interrupt (text-heuristic), not a turn; a prompt typed after the marker stays a prompt and is counted", () => {
    const user = (text: string) => ({ type: "user", message: { content: [{ type: "text", text }] }, timestamp: "2026-01-01T00:00:00.000Z" });
    const { flat } = all(new Thread().prompt("go").add(user("[Request interrupted by user for tool use]")).add(user("[Request interrupted by user]\nsorry")));
    const iv = flat.filter((f) => f.intervention);
    expect(iv.map((f) => f.intervention)).toEqual([{ kind: "interrupt", method: "text-heuristic" }, { kind: "interrupt", method: "text-heuristic" }]);
    expect(iv[0]?.turn).toEqual({ injected: "interrupt" });
    expect(flat.filter((f) => f.turn && "start" in f.turn)).toHaveLength(2);
  });
  it("counts peer, task-notification, plugin and meta records as injected inputs with their origin (0066.AC1)", () => {
    const t = new Thread().prompt("go").origin("task-notification", "n").origin("plugin", "p").meta("<system-reminder>r</system-reminder>")
      .origin("peer", "m", { from: "aa11", handback: true });
    const inj = all(t).flat.filter((f) => f.turn && "injected" in f.turn).map((f) => (f.turn as { injected: string }).injected);
    expect(inj).toEqual(["task-notification", "plugin", "meta", "peer"]);
    const peer = all(t).flat.find((f) => f.message);
    expect(peer?.message).toEqual({ dir: "received", peer: "aa11" });
  });
  it("treats a tagged string and an originless prompt as candidates: tagged = injected, plain = fallback start (0066)", () => {
    const t = new Thread().prompt("go").add({ type: "user", message: { content: "<local-command-stdout>x</local-command-stdout>" }, timestamp: "2026-01-01T00:00:00.000Z" })
      .add({ type: "user", message: { content: "plain words" }, timestamp: "2026-01-01T00:00:00.000Z" });
    const f = all(t).flat;
    expect(f.filter((x) => x.turn && "injected" in x.turn).map((x) => (x.turn as { injected: string }).injected)).toEqual(["local-command"]);
    expect(f.filter((x) => x.turn && "start" in x.turn).map((x) => (x.turn as { start: { fallback?: boolean } }).start.fallback)).toEqual([undefined, true]);
  });
  it("sets hasOrigin only for records that carry an origin on the main thread", () => {
    expect(factsOfThread(new Thread().plain("x")).st.flags["hasOrigin"]).toBeUndefined();
    expect(factsOfThread(new Thread().prompt("x")).st.flags["hasOrigin"]).toBe(true);
    expect(factsOfThread(new Thread(true, "aa11").prompt("x")).st.flags["hasOrigin"]).toBeUndefined();
  });
  it("starts a subagent turn at every non-meta, non-tool-result user record (0066)", () => {
    const t = new Thread(true, "aa11").plain("task").origin("peer", "m", { from: "main" }).plain("next");
    const f = all(t).flat;
    expect(f.filter((x) => x.turn && "start" in x.turn)).toHaveLength(2);
  });
  it("does not make a prompt of a queued_command attachment and marks a typed one a mid-turn message (0066, 0084)", () => {
    const t = new Thread().prompt("go").attach("queued_command", { commandMode: "prompt", humanTurn: true, prompt: "typed" })
      .attach("queued_command", { commandMode: "task-notification" });
    const f = all(t).flat.filter((x) => x.turn && "injected" in x.turn);
    expect(f.map((x) => (x.turn as { injected: string }).injected)).toEqual(["queued_command", "queued_notification"]);
    expect(f[0]?.intervention).toEqual({ kind: "mid_turn_message", method: "heuristic" });
    expect(f[1]?.intervention).toBeUndefined();
  });
  it("closes a turn at the last timestamped record before the next prompt and at thread end (0069)", () => {
    const t = new Thread().noise("last-prompt").prompt("a").tick(5).assistant("m1", [textBlock("x")], usage(1)).tick(10).prompt("b").tick(3).attach("date");
    const { flat, end } = all(t);
    const ends = [...flat, ...end].filter((f) => f.turn && "end" in f.turn);
    expect(ends.map((f) => [f.pos, f.time?.iso])).toEqual([["3", "2026-01-01T00:00:05.000Z"], ["5", "2026-01-01T00:00:18.000Z"]]);
  });
});

describe("attachments and system records", () => {
  it("makes hook runs of hook_success, async_hook_response, hook_cancelled and stop_hook_summary (0083, 0083.AC2)", () => {
    const t = new Thread().prompt("go")
      .attach("hook_success", { hookEvent: "PostToolUse", hookName: "PostToolUse:Bash", exitCode: 0, durationMs: 40 })
      .attach("hook_success", { hookEvent: "SessionStart", hookName: "SessionStart:startup", exitCode: 2 })
      .attach("async_hook_response", { hookEvent: "PostToolUse", hookName: "PostToolUse:Edit", exitCode: 0 })
      .attach("hook_cancelled", { hookEvent: "Stop" })
      .system("stop_hook_summary", { preventedContinuation: true, hookErrors: [] })
      .system("stop_hook_summary", { hookErrors: ["e"] })
      .system("stop_hook_summary", { hookErrors: [] });
    const h = all(t).flat.filter((f) => f.hook);
    expect(h.map((f) => f.hook)).toEqual([
      { event: "PostToolUse", name: "PostToolUse:Bash", ok: true, duration_ms: 40 }, { event: "SessionStart", name: "SessionStart:startup", ok: false },
      { event: "PostToolUse", name: "PostToolUse:Edit", ok: true }, { event: "Stop", ok: false }, { event: "Stop", ok: false },
      { event: "Stop", ok: false }, { event: "Stop", ok: true },
    ]);
    expect(h.map((f) => f.block?.kind)).toEqual([undefined, undefined, undefined, "hook_block", "hook_block", undefined, undefined]);
  });
  it("reads hook context as an instruction load, not as a hook run (0087)", () => {
    const f = all(new Thread().prompt("go").attach("hook_additional_context", { hookName: "PostToolUse:Bash", hookEvent: "PostToolUse", content: ["abc", "de"] })).flat.find((x) => x.instruction);
    expect(f?.instruction).toEqual({ kind: "hook_context", name: "PostToolUse:Bash", chars: 5 });
    expect(f?.hook).toBeUndefined();
  });
  it("counts a hook_additional_context that pairs with a hook_success of the same run as part of that run, in either order (0083)", () => {
    const ctx = (id: string) => ({ hookName: "PostToolUse:Bash", hookEvent: "PostToolUse", toolUseID: id, content: ["abc"] });
    const ok = (id: string) => ({ hookName: "PostToolUse:Bash", hookEvent: "PostToolUse", toolUseID: id, exitCode: 0 });
    const t = new Thread().prompt("go").attach("hook_success", ok("a")).attach("hook_additional_context", ctx("a"))
      .attach("hook_additional_context", ctx("b")).attach("hook_success", ok("b"));
    const r = factsOfThread(t);
    const runs = [...r.per.flat(), ...r.end].filter((f) => f.hook);
    expect(runs.map((f) => f.hook?.ok)).toEqual([true, true]);
    expect([...r.per.flat()].filter((f) => f.instruction)).toHaveLength(2);
  });
  it("counts an unpaired hook_additional_context as one run with success not recorded, and keeps its instruction load (0083, 0087)", () => {
    const t = new Thread().prompt("go").attach("hook_additional_context", { hookName: "SessionStart:startup", hookEvent: "SessionStart", toolUseID: "x", content: ["abcd"] })
      .attach("hook_additional_context", { hookEvent: "Stop", content: [] });
    const r = factsOfThread(t);
    const runs = r.end.filter((f) => f.hook);
    expect(runs.map((f) => [f.pos, f.hook])).toEqual([["2", { event: "SessionStart", name: "SessionStart:startup" }], ["3", { event: "Stop" }]]);
    expect(r.per.flat().filter((f) => f.instruction?.kind === "hook_context")).toHaveLength(2);
  });
  it("lists rules from instructions and nested_memory attachments with their sizes (0082, 0087)", () => {
    const t = new Thread().prompt("go").attach("instructions", { files: [{ path: "/w/CLAUDE.md", content: "12345" }, { path: "/w/b.md", content: "x" }, { content: "no path" }] })
      .attach("nested_memory", { path: "/w/sub/CLAUDE.md", content: "abc" }).attach("instructions", { files: "bad" });
    const f = all(t).flat.filter((x) => x.rule);
    expect(f.map((x) => [x.rule?.path, x.instruction?.chars])).toEqual([["/w/CLAUDE.md", 5], ["/w/b.md", 1], ["/w/sub/CLAUDE.md", 3]]);
  });
  it("lists available skills from skill_listing (0082.AC2)", () => {
    const names = Array.from({ length: 40 }, (_, i) => `s${i}`);
    const f = all(new Thread().prompt("go").attach("skill_listing", { names })).flat.find((x) => x.skill);
    expect(f?.skill).toEqual({ state: "available", names });
  });
  it("reports one load of a skill at the Skill call, with the body's size, when the body arrives (0082, 0087)", () => {
    const t = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Skill", { skill: "coding" })], usage(1)).result("t1", "Launching")
      .meta("Base directory for this skill: /w/skills/coding\nbody", { sourceToolUseID: "t1" });
    const { flat, end } = all(t);
    const loads = [...flat, ...end].filter((f) => f.skill?.state === "loaded");
    expect(loads).toHaveLength(1);
    expect(loads[0]).toMatchObject({ pos: "2", skill: { name: "coding" }, instruction: { kind: "skill", name: "coding" } });
    expect(loads[0]?.instruction?.chars).toBeGreaterThan(10);
  });
  it("reports a Skill call whose body never arrives at thread end, and a body with no call by its header (0082)", () => {
    const t = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Skill", { skill: "lonely" })], usage(1))
      .meta("Base directory for this skill: /w/skills/orphan\nbody");
    const { flat, end } = all(t);
    expect([...flat, ...end].filter((f) => f.skill?.state === "loaded").map((f) => [f.skill?.name, f.pos])).toEqual([["orphan", undefined], ["lonely", "2"]]);
  });
  it("makes a compaction of compact_boundary and a metadata fact of every other record (0036, 0068)", () => {
    const t = new Thread().noise("last-prompt").noise("api-request").system("compact_boundary", { compactMetadata: { preTokens: 100, postTokens: 10 } }).system("turn_duration", {}).attach("environment");
    const { per } = all(t);
    expect(per[0]?.[0]?.role).toBe("metadata");
    expect(per[2]?.[0]?.compaction).toEqual({ pre: 100, post: 10 });
    expect(per.flat().every((f) => f.discriminators.length === 0 || f.discriminators[0]?.[0] === "type")).toBe(true);
    expect(per[4]?.[0]?.discriminators).toEqual([["type", "attachment"], ["attachment.type", "environment"]]);
  });
  it("gives bookkeeping records no time and timed records a time (0069)", () => {
    const { per } = all(new Thread().noise("pr-link", { timestamp: "2026-01-01T00:00:00.000Z" }).prompt("x"));
    expect(per[0]?.[0]?.time).toBeUndefined();
    expect(per[1]?.[0]?.time?.iso).toBe("2026-01-01T00:00:00.000Z");
  });
  it("ignores a line that is not an object and emits session values only on change (0036)", () => {
    const t = new Thread().add("[]").prompt("a").prompt("b");
    t.lines[0] = JSON.stringify([1]);
    const { per } = all(t);
    expect(per[0]).toEqual([]);
    expect(per[1]?.[0]?.session).toEqual({ cwd: "/work/proj", version: "2.1.300" });
    expect(per[2]?.[0]?.session).toBeUndefined();
  });
  it("puts a copy key on subagent records only (0051)", () => {
    expect(all(new Thread(true, "aa11").plain("x")).flat[0]?.copyKey).toBeDefined();
    expect(all(new Thread().prompt("x")).flat[0]?.copyKey).toBeUndefined();
  });
});

describe("Claude prompts without origin (0115)", () => {
  it("a headless slash command (`<command-message>` first, no origin) starts the main thread's turn (0115.AC1)", async () => {
    const main = new Thread().plain("<command-message>rosetta:flow</command-message>\n<command-name>/rosetta:flow</command-name>\n<command-args>go</command-args>")
      .tick(1).assistant("m1", [textBlock("ok")], usage(1, 0, 0, 1));
    const r = await runC({ main });
    expect(r.state.stats!.counts).toMatchObject({ prompts: 1, turns: 1 });
  });
  it("a record with turnOrigin sdk starts a turn even when its text opens with a tag (0115.AC2)", async () => {
    const main = new Thread().plain("<task>do it</task>", { turnOrigin: "sdk" }).tick(1).assistant("m1", [textBlock("ok")], usage(1, 0, 0, 1));
    const r = await runC({ main });
    expect(r.state.stats!.counts).toMatchObject({ prompts: 1, turns: 1 });
    expect(r.state.threads[0]?.turns[0]).toMatchObject({ origin: "sdk" });
  });
  it("a local command (`<command-name>` first) stays an injected input (0115.AC3)", async () => {
    const main = new Thread().prompt("go").tick(1).plain("<command-name>/model</command-name>\n<command-args>x</command-args>").tick(1)
      .assistant("m1", [textBlock("ok")], usage(1, 0, 0, 1));
    const r = await runC({ main });
    expect(r.state.stats!.counts).toMatchObject({ prompts: 1, turns: 1 });
  });
});
