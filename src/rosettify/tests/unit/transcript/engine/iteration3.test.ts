/**
 * Real-session loop, iteration 3: parent tokens on spawn rows, Codex read classes, probe max 0, advisor sub-calls, lookup echoes,
 * session file cut, stable instruction shape, not recorded versus empty, event refs and roles, default `project` class,
 * Copilot CLI turn_end facet. FR-TRNS-0060, 0070, 0075, 0076, 0084, 0085, 0087, 0089, 0096, 0097. Content is invented test data.
 */
import { describe, expect, it } from "vitest";
import { claudeRunner, threadOf } from "../dialects/claude-helpers.js";
import { codexRunner, threadOf as codexThread } from "../dialects/codex-helpers.js";
import { CodexThread, idOf } from "../../../fixtures/transcript/codex.js";
import { SESSION_ID, Thread, textBlock, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { CliLog, cid, tmp } from "../../../fixtures/transcript/copilot.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import { classifier } from "../../../../src/commands/transcript/engine/diag/output-chars.js";
import { shapeStats } from "../../../../src/commands/transcript/engine/overview-stats.js";
import { shapeDiagnostics, FULL_DIAG } from "../../../../src/commands/transcript/engine/diagnostics-shape.js";
import { DEFAULT_PATH_CLASSES } from "../../../../src/commands/transcript/tables/path-classes.js";
import { cursorTable } from "../../../../src/commands/transcript/tables/cursor.js";
import { copilotVscodeTable } from "../../../../src/commands/transcript/tables/copilot.js";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import type { FakeRec } from "../../../fixtures/transcript/fake-dialect.js";
import { diagTable, runDiag } from "./diag-b/helpers.js";
import { lookup, session } from "./dig-lookup/helpers.js";
import { overviewOf, prompt as fprompt } from "./extract/helpers.js";

const runClaude = claudeRunner();
const runCodex = codexRunner();

describe("FR-TRNS-0085 parent_tokens_before on spawn rows", () => {
  const spawn = (id: string, child: string, mc: string): FakeRec[] => [
    { type: "call", id, tool: "Task", mc, spawnArgs: {}, x: { call: { spawn: { args: {} } } } as never },
    { type: "result", id, spawn: child },
  ];
  const use = (key: string, input: number, model = "m"): FakeRec => ({ type: "usage", key, input, cache_read: input * 10, model, output: 1 });
  it("holds the parent's cumulative tokens per model up to and including the call that issued the spawn", async () => {
    const r = await runDiag([
      { id: "main", records: [fprompt(), ...spawn("s1", "k1", "m1"), use("m1", 10), use("m2", 5, "other"), ...spawn("s2", "k2", "m3"), use("m3", 20), use("m4", 40)] },
      { id: "k1", parent: "main", records: [fprompt("a")] }, { id: "k2", parent: "main", records: [fprompt("b")] },
    ]);
    const rows = r.state.diag!.delegation!.spawnRows;
    // row 1: the usage of m1 arrives after its spawn call and is included; m2 is later
    expect(rows[0]!.parentTokensBefore).toEqual([{ model: "m", input: 10, cache_read: 100, output: 1 }]);
    expect(rows[1]!.parentTokensBefore).toEqual([
      { model: "m", input: 30, cache_read: 300, output: 2 }, { model: "other", input: 5, cache_read: 50, output: 1 },
    ]);
  });
  it("shapes the row with parent_tokens_before and the spawn call ref; the segment after the last spawn is total minus the last row", async () => {
    const { ov } = await overviewOf([
      { id: "main", records: [fprompt(), ...spawn("s1", "k1", "m1"), use("m1", 10), use("m2", 7)] }, { id: "k1", parent: "main", records: [fprompt("a")] },
    ], { table: diagTable(["tokens", "model_calls"]) });
    const row = ov.diagnostics.spawn_rows![0]!;
    expect(row.parent_tokens_before).toEqual([{ model: "m", input: 10, cache_read: 100, output: 1 }]);
    expect(row.ref).toBe("main:2");
    expect(ov.threads[0]!.tokens).toEqual([{ model: "m", input: 17, cache_read: 170, output: 2 }]);
  });
  it("a Claude parent: both spawns of one model call carry the same value", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("a", "Agent", { subagent_type: "x", prompt: "p" }), toolUse("b", "Agent", { subagent_type: "x", prompt: "q" })], usage(3, 100, 10, 8))
      .assistant("m2", [textBlock("later")], usage(1, 500, 0, 2));
    const r = await runClaude({ main });
    const rows = r.state.diag!.delegation!.spawnRows;
    expect(rows).toHaveLength(2);
    for (const x of rows) expect(x.parentTokensBefore).toEqual([{ model: "claude-test-1", input: 3, cache_read: 100, cache_write: 10, output: 8 }]);
  });
});

describe("FR-TRNS-0075 shell reads of a Codex exec call are classed", () => {
  const A = idOf(1);
  const base = (): CodexThread => new CodexThread(A).meta().started("a").context("a").user("a", "go");
  it("output characters of an exec call land in the class of the item's read path, not in none", async () => {
    const t = base().reason("a")
      .custom("a", "c1", "exec", 'const r = await tools.exec_command({cmd:"cat skills/a/SKILL.md"})')
      .item("a", { type: "CommandExecution", id: "exec-1", command: ["sh", "-c", "cat skills/a/SKILL.md"], parsed_cmd: [{ type: "read", cmd: "cat skills/a/SKILL.md", name: "SKILL.md", path: "skills/a/SKILL.md" }], status: "completed", exit_code: 0 })
      .output("a", "c1", "x".repeat(50), true)
      .custom("a", "c2", "exec", 'const r = await tools.exec_command({cmd:"cat src/a.ts"})')
      .item("a", { type: "CommandExecution", id: "exec-2", command: ["sh", "-c", "cat src/a.ts"], parsed_cmd: [{ type: "read", cmd: "cat src/a.ts", name: "a.ts", path: "src/a.ts" }], status: "completed", exit_code: 0 })
      .output("a", "c2", "y".repeat(30), true)
      .custom("a", "c3", "exec", 'const r = await tools.exec_command({cmd:"date"})')
      .item("a", { type: "CommandExecution", id: "exec-3", command: ["sh", "-c", "date"], parsed_cmd: [{ type: "unknown", cmd: "date" }], status: "completed", exit_code: 0 })
      .output("a", "c3", "z".repeat(7), true)
      .tur("a", "r1", new CodexThread("x").usage(1)).complete("a");
    const r = await runCodex([{ thread: t }], { path_classes: [...DEFAULT_PATH_CLASSES] });
    expect(codexThread(r, A).outputChars?.byClass).toEqual({ skill: 50, project: 37 });
  });
});

describe("FR-TRNS-0075 a call with no path under the default table is project; a caller table keeps none", () => {
  const A = idOf(1);
  it("default: project; caller list: none", async () => {
    const mk = () => new CodexThread(A).meta().started("a").context("a").user("a", "go").reason("a").call("a", "c1", "exec_command", { cmd: "date" }).output("a", "c1", "z".repeat(7)).tur("a", "r1", new CodexThread("x").usage(1)).complete("a");
    const d = await runCodex([{ thread: mk() }]);
    expect(codexThread(d, A).outputChars?.byClass).toEqual({ project: 7 });
    const c = await runCodex([{ thread: mk() }], { path_classes: [{ pattern: "**/*.md", class: "docs" }], path_classes_table: "caller" });
    expect(codexThread(c, A).outputChars?.byClass).toEqual({ none: 7 });
  });
});

describe("FR-TRNS-0097 probe max 0", () => {
  it("max 0 without min passes with no match and fails with a match; an explicit min is kept", async () => {
    const t = new Thread().prompt("hello there").tick(1).assistant("m1", [toolUse("t1", "Bash", { command: "echo marker-a" })], usage(1)).tick(1).result("t1", "out");
    const s = session({ main: t });
    const r = await lookup({ agent: "claude", path: s.main, probes: [
      { id: "never", pattern: "absent-xyz", max: 0 }, { id: "seen", pattern: "marker-a", max: 0 }, { id: "min-kept", pattern: "absent-xyz", min: 1, max: 5 },
    ] });
    const v = Object.fromEntries(r.result!.probes!.map((p) => [p.id, p.verdict]));
    expect(v).toEqual({ never: "pass", seen: "fail", "min-kept": "fail" });
  });
});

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

describe("FR-TRNS-0096 lookup leaves out echo records", () => {
  const main = (): Thread => {
    const t = new Thread().prompt("find the needle here").tick(1);
    t.noise("queue-operation", { operation: "enqueue", content: "find the needle here" });
    t.noise("api-request-blob", { blob: "a needle in a request echo" });
    return t;
  };
  it("a plain search counts the distinct event once; a kind filter naming the echo type still reaches it", async () => {
    const s = session({ main: main() });
    const plain = await lookup({ agent: "claude", path: s.main, query: "needle" });
    expect(plain.result!.total).toBe(1);
    expect(plain.result!.matches[0]!.type).toBe("user");
    const echo = await lookup({ agent: "claude", path: s.main, query: "needle", kind: "queue-operation" });
    expect(echo.result!.total).toBe(1);
    expect(claudeTable.echoTypes).toEqual(["queue-operation", "api-request-blob"]);
  });
  it("a probe naming an echo type does not let echoes reach the plain query or the probes without that kind", async () => {
    const s = session({ main: main() });
    const r = await lookup({
      agent: "claude", path: s.main, query: "needle",
      probes: [{ id: "echo", pattern: "needle", kind: "queue-operation" }, { id: "plain", pattern: "needle" }, { id: "other", pattern: "needle", kind: "user" }],
    });
    expect(r.ok, r.error ?? "").toBe(true);
    expect(r.result!.total).toBe(1);
    expect(r.result!.matches.map((m) => m.type)).toEqual(["user"]);
    const count = (id: string): number | undefined => r.result!.probes!.find((x) => x.id === id)!.count;
    expect([count("echo"), count("plain"), count("other")]).toEqual([1, 1, 1]);
  });
});

describe("FR-TRNS-0096 event roles list every event of a kind", () => {
  it("lookup --role failed_call lists each failed result once; interrupt and skill_load are roles too", async () => {
    const t = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("a", "Bash", { command: "false" }), toolUse("b", "Bash", { command: "true" }), toolUse("c", "Bash", { command: "false 2" })], usage(1, 5, 0, 1)).tick(1)
      .result("a", "boom", {}, true).result("b", "fine").result("c", "bang", {}, true);
    const s = session({ main: t });
    const failed = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "failed_call" });
    expect(failed.result!.total).toBe(2);
    expect(failed.result!.matches.map((m) => m.ref)).toEqual(["main:5", "main:7"]);
    const bad = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "no-such-role" });
    expect(bad.ok).toBe(false);
    const none = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "skill_load" });
    expect(none.result!.total).toBe(0);
  });
  it("skill_load and spawn_call give one entry per event, the call entry, as event_refs counts them", async () => {
    const t = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("k1", "Skill", { skill: "x" }), toolUse("g1", "Agent", { subagent_type: "w", prompt: "p" })], usage(1, 5, 0, 1)).tick(1)
      .result("k1", "loaded").result("g1", "done");
    const s = session({ main: t });
    const skill = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "skill_load" });
    const spawn = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "spawn_call" });
    expect(skill.result!.total).toBe(1);
    expect(spawn.result!.total).toBe(1);
    const r = (await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: s.main, sections: "diagnostics" } as never)) as unknown as
      { result: { diagnostics: { event_refs: Record<string, { count: number }> } } };
    expect(r.result.diagnostics.event_refs["spawn"]!.count).toBe(1);
    expect(r.result.diagnostics.event_refs["skill_load"]!.count).toBe(1);
  });
});

describe("FR-TRNS-0060 session files", () => {
  it("lists the first top_n files and gives an omitted count and totals when there are more", async () => {
    const threads = [
      { id: "main", records: [fprompt(), { type: "call", id: "sp", tool: "Agent", spawnArgs: {} } as FakeRec, { type: "result", id: "sp", spawn: "kid" } as FakeRec] },
      { id: "kid", parent: "main", records: [fprompt("q")] },
    ];
    const whole = (await overviewOf(threads)).ov.session;
    expect(whole.files).toHaveLength(2);
    expect(whole).not.toHaveProperty("files_omitted");
    const cut = (await overviewOf(threads, { params: { top_n: 1 } })).ov.session;
    expect(cut.files).toHaveLength(1);
    expect(cut.files_omitted).toBe(1);
    expect(cut.files_total).toEqual({ count: 2, bytes: whole.files.reduce((n, f) => n + f.bytes, 0), lines: whole.files.reduce((n, f) => n + f.lines, 0) });
  });
});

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

describe("FR-TRNS-0075 the default table classes every other path as project", () => {
  it("instruction paths keep their class; any other path is project; a caller list keeps unclassified", () => {
    const c = classifier(DEFAULT_PATH_CLASSES);
    expect(c("/w/skills/a/SKILL.md")).toBe("skill");
    expect(c("/w/src/a.ts")).toBe("project");
    expect(c("relative.txt")).toBe("project");
    expect(classifier([{ pattern: "**/*.md", class: "docs" }])("/w/src/a.ts")).toBe("unclassified");
  });
});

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

describe("Copilot CLI record_type facet counts the records, not the closings it adds", () => {
  it("assistant.turn_end counts the turn_end records of the file", async () => {
    const T = tmp();
    try {
      const L = new CliLog(cid(3)).start().tick().system().user("a").turnStart("0").tick().msg("m1", { out: 1 }).tick()
        .user("b").turnStart("1").tick().msg("m2", { out: 1 }).tick().turnEnd("1").tick().user("c").turnStart("2").tick().msg("m3", { out: 1 }).tick().turnEnd("2");
      const r = (await transcriptToolDef.run({ subcommand: "extract", agent: "copilot", path: L.write(T.dir), sections: "facets", top_n: 60 } as never)) as unknown as
        { result: { facets: { record_type: Array<{ value: string; count: number }> } } };
      const n = (v: string): number => r.result.facets.record_type.find((x) => x.value === v)?.count ?? 0;
      expect(n("assistant.turn_end")).toBe(2);
      expect(n("assistant.turn_start")).toBe(3);
    } finally {
      T.cleanup();
    }
  });
});
