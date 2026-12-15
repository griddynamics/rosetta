/** Delegation, instruction timeline, outcome. FR-TRNS-0085, 0087, 0088. */
import { describe, it, expect } from "vitest";
import { DEFAULT_PATH_CLASSES } from "../../../../../src/commands/transcript/tables/path-classes.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { art, call, prompt, result, runDiag, tableB, diagTable } from "./helpers.js";
import { claudeRunner } from "../../dialects/claude-helpers.js";
import { Thread, textBlock, toolUse, usage as claudeUsage } from "../../../../fixtures/transcript/claude.js";
import { overviewOf, prompt as fprompt } from "../extract/helpers.js";

const runClaude = claudeRunner();

const read = (id: string, p: string): FakeRec => ({ type: "call", id, tool: "Read", art: [art("read", p)] });
const spawn = (id: string, child: string, x: object = {}): FakeRec[] => [
  { type: "call", id, tool: "Task", spawnArgs: {}, x: { call: { spawn: { args: {}, ...x } } } as never },
  { type: "result", id, spawn: child },
];
const usage = (key: string, input: number, cache_read: number): FakeRec => ({ type: "usage", key, input, cache_read, model: "m", output: 1 });

describe("0085 delegation", () => {
  it("AC1: a child reads 5 files its parent read before spawning it -> 5 re-reads on the spawn row; files read after the spawn do not count; mode and prompt words come along", async () => {
    const files = ["a", "b", "c", "d", "e"];
    const r = await runDiag([
      { id: "main", records: [prompt(), ...files.map((f, i) => read(`r${i}`, f)), ...spawn("s", "kid", { promptWords: 42, mode: "fork_context" }), read("late", "z")] },
      { id: "kid", parent: "main", records: [prompt(), usage("u1", 100, 900), ...files.map((f, i) => read(`k${i}`, f)), read("kz", "z"), read("kn", "new")] },
    ]);
    const rows = r.state.diag!.delegation!.spawnRows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ parent: "main", child: "kid", pos: "7", promptWords: 42, mode: "fork_context", firstCall: { input: 100, cache_read: 900 } });
    expect(rows[0]!.rereads.count).toBe(5);
    expect(rows[0]!.rereads.refs.map((x) => [x.thread, x.pos])).toEqual([["kid", "3"], ["kid", "4"], ["kid", "5"], ["kid", "6"], ["kid", "7"]]);
  });
  it("a spawn with no recorded mode or prompt words has neither; re-read refs cap at top_n while the count is complete", async () => {
    const r = await runDiag([
      { id: "main", records: [prompt(), read("1", "a"), read("2", "b"), read("3", "c"), ...spawn("s", "kid")] },
      { id: "kid", parent: "main", records: [prompt(), read("1", "a"), read("2", "b"), read("3", "c")] },
    ], { params: { top_n: 2 } });
    const row = r.state.diag!.delegation!.spawnRows[0]!;
    expect(row.promptWords).toBeUndefined();
    expect(row.mode).toBeUndefined();
    expect(row.rereads.count).toBe(3);
    expect(row.rereads.refs).toHaveLength(2);
  });
  it("FR-TRNS-0085: every spawn call has a row; one whose child was not linked has no child", async () => {
    const unlinked: FakeRec = { type: "call", id: "u", tool: "Task", spawnArgs: {}, x: { call: { spawn: { args: {}, promptWords: 7 } } } as never };
    const r = await runDiag([
      { id: "main", records: [prompt(), unlinked, { type: "result", id: "u" }, ...spawn("s", "kid", { promptWords: 3 })] },
      { id: "kid", parent: "main", records: [prompt()] },
    ]);
    const rows = r.state.diag!.delegation!.spawnRows;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.child).toBeUndefined();
    expect(rows[0]).toMatchObject({ parent: "main", promptWords: 7, rereads: { count: 0 } });
    expect(rows[1]).toMatchObject({ child: "kid", promptWords: 3 });
  });
  it("FR-TRNS-0061, 0085: a thread's messages sent are the records it authored, wherever they sit; the main thread is /root", async () => {
    const msg = (author: string, recipient: string): FakeRec => ({ type: "fact", x: { message: { dir: "received", peer: author, author, recipient } } as never });
    const meta = (agentPath: string): FakeRec => ({ type: "fact", x: { session: { agentPath } } as never });
    const r = await runDiag([
      { id: "main", records: [prompt(), msg("/root/kid", "/root"), msg("/root/kid", "/root"), ...spawn("s", "kid")] },
      { id: "kid", parent: "main", records: [meta("/root/kid"), prompt(), msg("/root", "/root/kid")] },
    ]);
    const t = (id: string) => r.state.threads.find((x) => x.nativeId === id)!;
    expect(t("kid")).toMatchObject({ msgsSent: 2, msgsReceived: 1 });
    expect(t("main")).toMatchObject({ msgsSent: 1, msgsReceived: 2 });
  });
  it("AC2: main spawns s1 which spawns s2 -> s2's tokens are in s1's and main's subtree totals", async () => {
    const r = await runDiag([
      { id: "main", records: [prompt(), usage("m", 1, 10), ...spawn("a", "s1")] },
      { id: "s1", parent: "main", records: [prompt(), usage("s1", 2, 20), read("x", "f"), ...spawn("b", "s2")] },
      { id: "s2", parent: "s1", records: [prompt(), usage("s2", 4, 40), read("y", "f"), read("z", "g")] },
    ]);
    const sub = (id: string) => r.state.threads.find((t) => t.nativeId === id)!.subtree!;
    expect(sub("s2")).toMatchObject({ tokens: { input: 4, cache_read: 40 }, modelCalls: 1, toolCalls: 2, threads: 1 });
    expect(sub("s1")).toMatchObject({ tokens: { input: 6, cache_read: 60 }, modelCalls: 2, toolCalls: 4, threads: 2 });
    expect(sub("main")).toMatchObject({ tokens: { input: 7, cache_read: 70 }, modelCalls: 3, threads: 3 });
  });
  it("AC3: a file read by main and two subagents -> listed with 3 threads and its total reads; single-thread files are not listed", async () => {
    const r = await runDiag([
      { id: "main", records: [prompt(), read("1", "shared.ts"), read("2", "shared.ts"), read("3", "mine.ts"), ...spawn("a", "k1"), ...spawn("b", "k2")] },
      { id: "k1", parent: "main", records: [prompt(), read("1", "shared.ts")] },
      { id: "k2", parent: "main", records: [prompt(), read("1", "shared.ts"), read("2", "other.ts")] },
    ]);
    const x = r.state.diag!.delegation!.crossThreadReads;
    expect(x.total).toBe(1);
    expect(x.items[0]).toMatchObject({ path: "shared.ts", threads: ["main", "k1", "k2"], reads: 4 });
    expect(x.items[0]!.refs).toHaveLength(3);
  });
});

describe("0087 instruction timeline", () => {
  let seq = 0;
  const skill = (name: string): FakeRec => ({ type: "call", id: name + String(++seq), tool: "Skill", skill: { name, state: "loaded" } });
  it("AC1: a subagent loads skill x twice -> x under duplicates with count 2 and both refs; kind counts and turn are listed", async () => {
    const r = await runDiag([{ id: "main", records: [prompt()] }, { id: "k", parent: "main", records: [prompt(), skill("x"), skill("y"), skill("x")] }]);
    const t = r.state.diag!.instructions!.threads.get("k")!;
    expect(t.duplicates).toEqual([{ kind: "skill", name: "x", count: 2, refs: [{ thread: "k", pos: "2" }, { thread: "k", pos: "4" }], last: { thread: "k", pos: "4" } }]);
    expect(t.kindCounts).toEqual({ skill: 3 });
    expect(t.loads.map((l) => [l.kind, l.name, l.turn, l.ref.pos])).toEqual([["skill", "x", 0, "2"], ["skill", "y", 0, "3"], ["skill", "x", 0, "4"]]);
  });
  it("a load carries characters from the dialect fact or from the result of the loading call (0 when none)", async () => {
    const r = await runDiag([prompt(),
      { type: "call", id: "1", tool: "Read", art: [{ kind: "skill", value: "s1", op: "read", method: "native" }, art("read", "rules/r.md")] },
      result("1", {}, { outChars: 700 }),
      { type: "meta", x: { instruction: { kind: "agent_definition", name: "reviewer", chars: 1200 } } },
      { type: "meta", rule: "AGENTS.md" }], { table: tableB() });
    const l = r.state.diag!.instructions!.threads.get("main")!.loads;
    expect(l.map((x) => [x.kind, x.name, x.chars])).toEqual([["skill", "s1", 700], ["agent_definition", "reviewer", 1200], ["rule", "AGENTS.md", 0]]);
  });
  it("a skill artifact and a skill fact of one call are one load; a call and its result in one record take the record's characters", async () => {
    const r = await runDiag([prompt(), { type: "call", id: "1", tool: "Skill", skill: { name: "z", state: "loaded" }, art: [{ kind: "skill", value: "z", op: "read", method: "native" }], x: { result: { outputChars: 55 } } }]);
    expect(r.state.diag!.instructions!.threads.get("main")!.loads).toMatchObject([{ kind: "skill", name: "z", chars: 55 }]);
  });
  it("AC3: path_classes marks **/workflows/** as instruction class workflow and a thread reads workflows/a.md -> a workflow load with its characters; a non-instruction class and a write are not loads", async () => {
    const r = await runDiag([prompt(), { type: "call", id: "1", tool: "Read", art: [art("read", "workflows/a.md")] }, result("1", {}, { outChars: 321 }),
      { type: "call", id: "2", tool: "Read", art: [art("read", "docs/x.md"), art("write", "workflows/b.md")] }],
    { classes: [{ pattern: "**/workflows/**", class: "workflow", instruction: true }, { pattern: "docs/**", class: "docs" }] });
    expect(r.state.diag!.instructions!.threads.get("main")!.loads.map((l) => [l.kind, l.name, l.chars])).toEqual([["workflow", "workflows/a.md", 321]]);
  });
  it("AC2: threads with no hook_context load are listed when the format records hook context; not listed otherwise", async () => {
    const hook = { type: "meta", x: { instruction: { kind: "hook_context", chars: 90 } } } as FakeRec;
    const threads = [{ id: "main", records: [prompt(), hook] }, { id: "k", parent: "main", records: [prompt(), call("1", "Read")] }];
    const r = await runDiag(threads, { table: tableB() });
    expect(r.state.diag!.instructions!.noHookContext).toEqual(["k"]);
    expect(r.state.diag!.instructions!.threads.get("main")!.kindCounts).toEqual({ hook_context: 1 });
    const n = await runDiag(threads, { table: tableB([]) });
    expect(n.state.diag!.instructions!.noHookContext).toBeUndefined();
  });
  it("under the default path_classes table one read of a skill or rule file is one load; under a caller table the class read is listed too (0087)", async () => {
    const records = [prompt(),
      { type: "call", id: "1", tool: "Read", art: [art("read", "skills/x/SKILL.md"), { kind: "skill", value: "x", op: "read", method: "native" }] },
      result("1", {}, { outChars: 40 }),
      { type: "call", id: "2", tool: "Read", art: [art("read", "AGENTS.md"), { kind: "rule", value: "AGENTS.md", op: "read", method: "native" }] },
      result("2", {}, { outChars: 60 }),
      { type: "call", id: "3", tool: "Read", art: [art("read", ".claude/agents/a.md")] }, result("3", {}, { outChars: 7 })] as FakeRec[];
    const loads = (r: Awaited<ReturnType<typeof runDiag>>) => r.state.diag!.instructions!.threads.get("main")!.loads.map((l) => [l.kind, l.name, l.chars]);
    const d = await runDiag(records, { classes: [...DEFAULT_PATH_CLASSES], params: { path_classes_table: "default" } });
    expect(loads(d)).toEqual([["skill", "x", 40], ["rule", "AGENTS.md", 60], ["agent", ".claude/agents/a.md", 7]]);
    expect(d.state.diag!.instructions!.threads.get("main")!.kindCounts).toEqual({ skill: 1, rule: 1, agent: 1 });
    const c = await runDiag(records, { classes: [...DEFAULT_PATH_CLASSES], params: { path_classes_table: "caller" } });
    expect(loads(c).length).toBe(5);
  });
  it("duplicates of a thread and the threads with no hook context are the first top_n, the rest counted (0087)", async () => {
    const skill = (n: string, i: number): FakeRec => ({ type: "call", id: `${n}${i}`, tool: "Skill", skill: { name: n, state: "loaded" } });
    const recs = [prompt(), skill("a", 1), skill("a", 2), skill("a", 3), skill("b", 1), skill("b", 2), skill("c", 1), skill("c", 2)];
    const r = await runDiag(recs, { params: { top_n: 2 } });
    const t = r.state.diag!.instructions!.threads.get("main")!;
    expect(t.duplicates.map((x) => [x.name, x.count])).toEqual([["a", 3], ["b", 2]]);
    expect(t.duplicatesTotal).toBe(3);
    const threads = [{ id: "main", records: [prompt()] }, ...["k1", "k2", "k3"].map((id) => ({ id, parent: "main", records: [prompt(), call("1", "Read")] }))];
    const n = await runDiag(threads, { table: tableB(), params: { top_n: 2 } });
    expect(n.state.diag!.instructions!.noHookContext).toHaveLength(2);
    expect(n.state.diag!.instructions!.noHookTotal).toBe(4);
  });
  it("only facts in the area are loads", async () => {
    const r = await runDiag([prompt(), skill("a"), skill("b")], { area: "main:3" });
    expect(r.state.diag!.instructions!.threads.get("main")!.loads.map((l) => l.name)).toEqual(["b"]);
  });
});

describe("FR-TRNS-0088 outcome", () => {
  const op = (id: string, kind: string, o: string, p: string, method = "native"): FakeRec => ({ type: "call", id, tool: kind, art: [art(o, p, method)] });
  it("an append (`>>`, `tee -a`) changes the file: a file changed only by appending is listed modified; a later write of a new path stays created (0088)", async () => {
    const r = await runDiag([prompt(), op("1", "Bash", "append", "log.txt", "shell-heuristic"), op("2", "Write", "write", "new.txt"), op("3", "Bash", "append", "new.txt", "shell-heuristic")]);
    const o = r.state.diag!.outcome!;
    expect(o.files.map((f) => [f.path, f.state])).toEqual([["log.txt", "modified"], ["new.txt", "created"]]);
    expect([o.created, o.modified, o.deleted]).toEqual([1, 1, 0]);
  });
  it("AC1: a file written, edited twice, then deleted -> deleted", async () => {
    const r = await runDiag([prompt(), op("1", "Write", "write", "a.ts"), op("2", "Edit", "edit", "a.ts"), op("3", "Edit", "edit", "a.ts"), op("4", "Bash", "delete", "a.ts", "shell-heuristic")]);
    const o = r.state.diag!.outcome!;
    expect(o.files).toEqual([{ path: "a.ts", state: "deleted", methods: ["native", "shell-heuristic"], ref: { thread: "main", pos: "5" } }]);
    expect(r.state.stats!.counts).toMatchObject({ filesCreated: 0, filesModified: 0, filesDeleted: 1 });
  });
  it("created = first write/create of a path not read or edited before; read then write, or edit, = modified; a move deletes the source and creates the target; last op wins", async () => {
    const r = await runDiag([prompt(),
      op("1", "Write", "create", "new.ts"), op("2", "Read", "read", "old.ts"), op("3", "Write", "write", "old.ts"), op("4", "Edit", "edit", "e.ts"),
      { type: "call", id: "5", tool: "Bash", art: [art("move", "m1.ts"), art("create", "m2.ts")] },
      op("6", "Write", "write", "gone.ts"), op("7", "Rm", "delete", "gone.ts"), op("8", "Write", "write", "gone.ts"),
      op("9", "Rm", "delete", "pre.ts"), op("10", "Read", "list", "dir"), op("11", "Cp", "copy", "src.ts")]);
    const o = r.state.diag!.outcome!;
    expect(Object.fromEntries(o.files.map((f) => [f.path, f.state]))).toEqual({
      "new.ts": "created", "old.ts": "modified", "e.ts": "modified", "m1.ts": "deleted", "m2.ts": "created", "gone.ts": "created", "pre.ts": "deleted",
    });
    expect([o.created, o.modified, o.deleted]).toEqual([3, 2, 2]);
  });
  it("the list holds top_n with an omitted count; counts cover the whole set; area limits the replay", async () => {
    const recs = [prompt(), ...["a", "b", "c", "d"].map((p, i) => op(String(i), "Write", "write", p))];
    const r = await runDiag(recs, { params: { top_n: 2 } });
    expect(r.state.diag!.outcome).toMatchObject({ omitted: 2, created: 4 });
    expect(r.state.diag!.outcome!.files).toHaveLength(2);
    const a = await runDiag(recs, { area: "main:4-5" });
    expect(a.state.diag!.outcome).toMatchObject({ omitted: 0, created: 2 });
  });
  it("AC2: the thread's last assistant text carries its descriptor and ref (S3d lastText)", async () => {
    const r = await runDiag([prompt(), { type: "fact", x: { assistantText: { words: 3, chars: 20, lines: 1, kind: "text" } } }, { type: "fact", x: { assistantText: { words: 9, chars: 60, lines: 2, kind: "text" } } }]);
    expect(r.state.threads[0]!.lastText).toMatchObject({ pos: "3", words: 9 });
  });
});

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
    const main = new Thread().prompt("go").assistant("m1", [toolUse("a", "Agent", { subagent_type: "x", prompt: "p" }), toolUse("b", "Agent", { subagent_type: "x", prompt: "q" })], claudeUsage(3, 100, 10, 8))
      .assistant("m2", [textBlock("later")], claudeUsage(1, 500, 0, 2));
    const r = await runClaude({ main });
    const rows = r.state.diag!.delegation!.spawnRows;
    expect(rows).toHaveLength(2);
    for (const x of rows) expect(x.parentTokensBefore).toEqual([{ model: "claude-test-1", input: 3, cache_read: 100, cache_write: 10, output: 8 }]);
  });
});
