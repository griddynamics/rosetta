/**
 * Fixes from the 2026-12-08 init-workspace-flow evals (list B), on synthetic sessions:
 * Claude headless and slash-command prompts (FR-TRNS-0115), shell poll loops (0116), one failed-call definition (0117),
 * default agent path classes (0119), grouped not_recorded warnings (0120), skill names (0121), call-filtered matching (0122),
 * the file_write role (0123), inline regex flags and errors without help (0124), count-only lookup (0125).
 */
import { describe, expect, it } from "vitest";
import { sleepsInLoop, shellVerbOf } from "../../../../src/commands/transcript/dialects/claude-content.js";
import { compileQuery } from "../../../../src/commands/transcript/engine/search.js";
import { groupNotRecorded } from "../../../../src/commands/transcript/engine/warnings.js";
import { classifier } from "../../../../src/commands/transcript/engine/diag/output-chars.js";
import { DEFAULT_PATH_CLASSES } from "../../../../src/commands/transcript/tables/path-classes.js";
import { Thread, textBlock, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { CodexThread, idOf } from "../../../fixtures/transcript/codex.js";
import { claudeRunner } from "../dialects/claude-helpers.js";
import { codexRunner, threadOf } from "../dialects/codex-helpers.js";
import { lookup, session } from "./dig-lookup/helpers.js";

const runC = claudeRunner();
const runX = codexRunner();
const bash = (id: string, command: string) => toolUse(id, "Bash", { command });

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

describe("nested Claude subagents linked from the transcript alone (0126)", () => {
  it("a subagent's Agent result with no toolUseResult links the child named on its `agentId:` line (0126.AC1)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("t1", "Agent", { prompt: "p", subagent_type: "architect" })], usage(1, 0, 0, 1))
      .result("t1", "started", { toolUseResult: { agentId: "aa11" } });
    const arch = new Thread(true, "aa11").plain("architect task").tick(1)
      .assistant("k1", [toolUse("t2", "Agent", { prompt: "read", subagent_type: "discoverer" })], usage(1, 0, 0, 1))
      .result("t2", [{ type: "text", text: "report\nagentId: ab22 (use SendMessage with to: 'ab22')" }]);
    const disc = new Thread(true, "ab22").plain("read").tick(1).assistant("d1", [textBlock("done")], usage(1, 0, 0, 1));
    const r = await runC({ main, subs: [{ agentId: "aa11", thread: arch }, { agentId: "ab22", thread: disc }] });
    const nested = r.state.threads.find((t) => t.nativeId === "ab22");
    expect(nested).toMatchObject({ parent: "aa11", unlinked: false });
    expect(r.warnings.filter((w) => w.code === "unlinked_thread")).toEqual([]);
  });
  it("an `agentId:` line in the result of a call that is no spawn links nothing", async () => {
    const main = new Thread().prompt("go").tick(1).assistant("m1", [bash("b1", "cat notes")], usage(1, 0, 0, 1)).result("b1", "agentId: ab22");
    const r = await runC({ main });
    expect(r.state.threads).toHaveLength(1);
  });
});

describe("shell poll loops (0116)", () => {
  it("a loop whose body runs sleep has the verb sleep; AC3 of 0052 still holds (0116.AC1)", () => {
    expect(shellVerbOf("cd /w; for i in $(seq 1 55); do [ -f a ] && break; sleep 10; done; ls")).toBe("sleep");
    expect(shellVerbOf("until test -f x; do sleep 5; done")).toBe("sleep");
    expect(shellVerbOf("while true; do\n  curl -s h && break\n  sleep 2\ndone")).toBe("sleep");
    expect(shellVerbOf("for f in *.md; do echo \"sleep 5\"; done")).toBe("for");
    expect(shellVerbOf("f=/tmp/o; sleep 100; tail $f")).toBeUndefined();
    expect(sleepsInLoop("make; sleep 1")).toBe(false);
  });
  it("a sleep call counts as a poll loop on its own; two in a row are one loop (0116.AC2)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [bash("b1", "cd /w; for i in 1 2 3; do sleep 10; done; ls")], usage(1, 0, 0, 1)).tick(30).result("b1", "x")
      .assistant("m2", [toolUse("r1", "Read", { file_path: "/w/a" })], usage(1, 0, 0, 1)).result("r1", "x")
      .assistant("m3", [bash("b2", "sleep 60; ls")], usage(1, 0, 0, 1)).tick(60).result("b2", "x")
      .assistant("m4", [bash("b3", "sleep 5")], usage(1, 0, 0, 1)).tick(5).result("b3", "x");
    const r = await runC({ main });
    const polls = r.state.diag?.repetition?.polling.items ?? [];
    expect(polls.map((p) => p.count)).toEqual([2, 1]);
    expect(r.state.stats!.counts.pollingCalls).toBe(3);
    expect(r.state.diag?.repetition?.polling.byTool).toEqual({ Bash: 3 });
  });
});

describe("one failed-call definition (0117)", () => {
  const A = idOf(1);
  const base = () => new CodexThread(A).meta().started("a").context("a").user("a", "go").reason("a");
  const fail = (id: string, out: string) => ({ type: "CommandExecution", id, command: ["sh", "-c", "x"], parsed_cmd: [], status: "failed", exit_code: 1, aggregated_output: out });
  it("an exec call whose item failed counts once in stats, event_refs and lookup, under the item's last output line (0117.AC1)", async () => {
    const t = base().custom("a", "x1", "exec", "await tools.exec_command({cmd:'cat a && ls docs'})")
      .item("a", fail("i1", "line one\nls: docs: No such file or directory\n"))
      .output("a", "x1", [{ type: "input_text", text: "Script completed\nWall time 0.1 seconds\nOutput:\n" }, { type: "input_text", text: "x" }], true)
      .tur("a", "r1", new CodexThread("x").usage(1));
    const r = await runX([{ thread: t }]);
    expect(r.state.stats!.counts.failedCalls).toBe(1);
    expect(r.state.diag?.eventRefs?.failed_call).toMatchObject({ count: 1, first: { pos: "8" } });
    expect(r.state.diag?.signatures?.items[0]).toMatchObject({ signature: "exec: ls: docs: No such file or directory", count: 1 });
    expect(threadOf(r, A).layers?.item.failed_calls).toBe(1);
  });
  it("a script that failed itself keeps its caption line, and its two failed items add nothing (0117.AC2, 0079.AC4)", async () => {
    const t = base().custom("a", "x1", "exec", "run()").item("a", fail("i1", "")).item("a", fail("i2", ""))
      .output("a", "x1", [{ type: "input_text", text: "Script failed\nWall time 0.1 seconds\nOutput:\n" }], true).tur("a", "r1", new CodexThread("x").usage(1));
    const r = await runX([{ thread: t }]);
    expect(r.state.stats!.counts.failedCalls).toBe(1);
    expect(r.state.diag?.eventRefs?.failed_call?.count).toBe(1);
    expect(r.state.diag?.signatures?.items[0]).toMatchObject({ signature: "exec: Script failed", count: 1 });
  });
  it("a direct exec_command and its same-id failed item count once, by method format (0117.AC3)", async () => {
    const t = base().call("a", "c1", "exec_command", { cmd: "false" }).item("a", { ...fail("c1", "boom\n") })
      .output("a", "c1", "Process exited with code 1\nOutput:\nboom").tur("a", "r1", new CodexThread("x").usage(1));
    const r = await runX([{ thread: t }]);
    expect(r.state.stats!.counts.failedCalls).toBe(1);
    expect(threadOf(r, A).failedCalls).toEqual({ count: 1, by_method: { format: 1 } });
    expect(r.state.diag?.eventRefs?.failed_call?.count).toBe(1);
    expect(r.state.diag?.signatures?.items[0]?.signature).toBe("exec_command: Process exited with code #");
  });
  it("a failed item with no output names its exit code (0117.AC1)", async () => {
    const t = base().custom("a", "x1", "exec", "run()").item("a", { ...fail("i1", ""), exit_code: 128 })
      .output("a", "x1", [{ type: "input_text", text: "Script completed\nOutput:\n" }], true).tur("a", "r1", new CodexThread("x").usage(1));
    const r = await runX([{ thread: t }]);
    expect(r.state.diag?.signatures?.items[0]?.signature).toBe("exec: exit code #");
  });
});

describe("default agent path classes (0119)", () => {
  const cls = classifier(DEFAULT_PATH_CLASSES);
  it("classes agent folders of agent config folders and plugins as agent, a workspace agents/ folder as project (0119.AC2)", () => {
    expect(cls("/w/.claude/agents/architect.md")).toBe("agent");
    expect(cls("/w/.codex/agents/reviewer.toml")).toBe("agent");
    expect(cls("/h/.claude/plugins/cache/r/r/1.0/agents/engineer.md")).toBe("agent");
    expect(cls("/w/agents/MEMORY.md")).toBe("project");
    expect(cls("agents/init-workspace-flow-state.md")).toBe("project");
  });
});

describe("grouped not_recorded warnings (0120)", () => {
  it("joins metrics with one reason and the same threads; others stay apart (0120.AC1)", () => {
    const w = (m: string, reason: string, threads = ["main"]) => ({ code: "not_recorded" as const, message: `${m} is not recorded: ${reason}`, threads });
    const out = groupNotRecorded([
      w("hooks", "the format does not record it"), { code: "anomaly" as const, message: "a" }, w("api_errors", "the format does not record it"),
      w("model", "needs include_sqlite"), w("tokens", "the format does not record it", ["main", "s1"]),
    ]);
    expect(out.map((x) => x.message)).toEqual([
      "hooks, api_errors are not recorded: the format does not record it", "a", "model is not recorded: needs include_sqlite",
      "tokens is not recorded: the format does not record it",
    ]);
  });
});

describe("skill names, call-filtered matching and file_write (0121-0123)", () => {
  it("a Skill call with a plugin namespace and a read of the skill's file count as one skill (0121.AC1)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("s1", "Skill", { skill: "rosetta:hitl" })], usage(1, 0, 0, 1)).result("s1", "Launching skill: rosetta:hitl")
      .assistant("m2", [toolUse("r1", "Read", { file_path: "/p/skills/hitl/SKILL.md" })], usage(1, 0, 0, 1)).result("r1", "body");
    const r = await runC({ main });
    const skills = [...(r.state.aggregates?.session.skillsLoaded.values() ?? [])];
    expect(skills.map((s) => [s.name, s.count])).toEqual([["hitl", 2]]);
  });
  it("with a role or tool, the query matches the call input or result, not record metadata (0122.AC1, AC2)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("s1", "Skill", { skill: "rosetta:hitl" })], usage(1, 0, 0, 1)).result("s1", "ok")
      .assistant("m2", [toolUse("s2", "Skill", { skill: "rosetta:orchestration" })], usage(1, 0, 0, 1), { extra: { attributionSkill: "rosetta:hitl" } }).result("s2", "ok")
      .assistant("m3", [toolUse("t1", "Agent", { description: "Discover repo", prompt: "p", subagent_type: "x" })], usage(1, 0, 0, 1), { model: "m-model" });
    const s = session({ main });
    const loads = await lookup({ agent: "claude", path: s.main, query: "hitl", role: "skill_load" });
    expect(loads.result?.total).toBe(1);
    const any = await lookup({ agent: "claude", path: s.main, query: "hitl" });
    expect(any.result!.total).toBeGreaterThan(1);
    const spawn = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "spawn_call" });
    expect(spawn.result?.matches[0]?.path).toBe("message.content[].input.description");
    const probes = await lookup({ agent: "claude", path: s.main, probes: [{ id: "h", pattern: "hitl", role: "skill_load" }] });
    expect((probes.result as unknown as { probes: Array<{ count: number }> }).probes[0]?.count).toBe(1);
  });
  it("a shell heredoc write has the role file_write; a Write probe does not see it (0123.AC1)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [bash("b1", "cat > agents/state.md <<'EOF'\nx\nEOF")], usage(1, 0, 0, 1)).result("b1", "")
      .assistant("m2", [bash("b2", "cat agents/state.md")], usage(1, 0, 0, 1)).result("b2", "x");
    const s = session({ main });
    const r = await lookup({ agent: "claude", path: s.main, probes: [{ id: "w", pattern: "agents/state.md", role: "file_write" }, { id: "t", pattern: "agents/state.md", tool: "Write" }] });
    const rows = (r.result as unknown as { probes: Array<{ id: string; count: number; first_ref?: string }> }).probes;
    expect(rows.find((x) => x.id === "w")).toMatchObject({ count: 1, first_ref: "main:2" });
    expect(rows.find((x) => x.id === "t")?.count).toBe(0);
    // the query matches the written path, not other text of the call
    const other = await lookup({ agent: "claude", path: s.main, query: "EOF", role: "file_write" });
    expect(other.result?.total).toBe(0);
    const hit = await lookup({ agent: "claude", path: s.main, query: "state", role: "file_write" });
    expect(hit.result?.matches[0]).toMatchObject({ ref: "main:2", path: "written", snippet: "agents/state.md" });
  });
});

describe("regex flags, errors without help, count-only lookup (0124, 0125)", () => {
  it("a leading (?i) makes a regex case-insensitive; other regexes stay case-sensitive (0124.AC1)", () => {
    expect(compileQuery("(?i)wait TIMED", true).test("Wait timed out")).toBe(true);
    expect(compileQuery("(?is)a.b", true).flags).toBe("is");
    expect(compileQuery("WAIT", true).test("wait")).toBe(false);
    expect(compileQuery("(?i)", false).test("x(?i)y")).toBe(true);
  });
  it("an invalid regex or probe is an error without help; a probe pattern may start with (?i) (0124.AC2)", async () => {
    const s = session({ main: new Thread().prompt("Go now") });
    const bad = await lookup({ agent: "claude", path: s.main, query: "(", regex: true });
    expect(bad).toMatchObject({ ok: false, include_help: false });
    const probe = await lookup({ agent: "claude", path: s.main, probes: [{ id: "p", pattern: "(?i)go NOW", regex: true }] });
    expect((probe.result as unknown as { probes: Array<{ count: number }> }).probes[0]?.count).toBe(1);
  });
  it("max_matches 0 gives the total and no match (0125.AC1)", async () => {
    const s = session({ main: new Thread().prompt("needle one").tick(1).prompt("needle two") });
    const r = await lookup({ agent: "claude", path: s.main, query: "needle", max_matches: 0 });
    expect(r.result).toMatchObject({ total: 2, matches: [] });
    expect(r.result).not.toHaveProperty("next_offset");
  });
});
