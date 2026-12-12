/** Call roles and tool output characters. FR-TRNS-0052, 0075 (+0003 path_classes semantics). */
import { describe, it, expect } from "vitest";
import { callRoleOf } from "../../../../../src/commands/transcript/engine/diag/roles.js";
import { classifier, globToRegExp } from "../../../../../src/commands/transcript/engine/diag/output-chars.js";
import { fakeDialect } from "../../../../fixtures/transcript/fake-dialect.js";
import { reportNotRecorded, statsAvailability } from "../../../../../src/commands/transcript/engine/stats.js";
import { WarningSink } from "../../../../../src/commands/transcript/engine/warnings.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { diagTable, main, runDiag } from "./helpers.js";
import { expandNotRecorded } from "../../../../fixtures/transcript/warnings.js";

const file = (value: string, op = "read") => [{ kind: "file" as const, value, op: op as "read", method: "native" as const }];
const call = (id: string, tool: string, art?: string[], extra: Partial<FakeRec> = {}): FakeRec[] => [
  { type: "call", id, tool, kind: "read", ...(art ? { art: art.flatMap((a) => file(a)) } : {}), ...extra },
];
const res = (id: string, outChars: number, extra: Partial<FakeRec> = {}): FakeRec => ({ type: "result", id, outChars, ...extra });

describe("0052 call roles", () => {
  it("AC1: a Codex wait_agent call has role wait", async () => {
    const r = await runDiag([{ type: "prompt", text: "p" }, ...call("1", "wait_agent")]);
    expect(main(r).turns[0]!.calls[0]!.role).toBe("wait");
  });
  it("AC2: a Cursor AskQuestion call has role ask_user", async () => {
    const r = await runDiag([{ type: "prompt", text: "p" }, ...call("1", "AskQuestion")]);
    expect(main(r).turns[0]!.calls[0]!.role).toBe("ask_user");
  });
  it("shell sleep gets sleep by verb; status and plan by tool; a tool with no row gets none", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" },
      { type: "call", tool: "Bash", kind: "shell", x: { call: { shellVerb: "sleep" } as never } },
      { type: "call", tool: "Bash", kind: "shell", x: { call: { shellVerb: "ls" } as never } },
      ...call("3", "list_agents"), ...call("4", "update_plan"), ...call("5", "Read"),
    ]);
    expect(main(r).turns[0]!.calls.map((c) => c.role)).toEqual(["sleep", undefined, "status", "plan", undefined]);
  });
  it("a tool with no role is ignored by diagnostics that need a role (no role key at all)", () => {
    const t = diagTable();
    expect(callRoleOf(t, { tool: { raw: "X", name: "X", kind: "other" } })).toBeUndefined();
    expect(callRoleOf(t, { tool: { raw: "Bash", name: "Bash", kind: "shell" }, shellVerb: "sleep" })).toBe("sleep");
    expect(callRoleOf(t, { tool: { raw: "wait_agent", name: "wait_agent", kind: "other" }, shellVerb: "ls" })).toBe("wait");
  });
});

describe("0003 path_classes semantics (glob, first match wins)", () => {
  it("glob: * stays in a folder, ** crosses folders, **/ matches zero folders, ? is one character", () => {
    expect(globToRegExp("src/*.ts").test("src/a.ts")).toBe(true);
    expect(globToRegExp("src/*.ts").test("src/x/a.ts")).toBe(false);
    expect(globToRegExp("**/skills/**").test("skills/a/SKILL.md")).toBe(true);
    expect(globToRegExp("**/skills/**").test("/home/u/p/skills/a/SKILL.md")).toBe(true);
    expect(globToRegExp("a?c.md").test("abc.md")).toBe(true);
    expect(globToRegExp("a.b").test("axb")).toBe(false);
  });
  it("first match wins, no match is unclassified, backslashes read as slashes", () => {
    const c = classifier([{ pattern: "**/skills/**", class: "instruction" }, { pattern: "**/*.ts", class: "project" }, { pattern: "**/skills/x.ts", class: "late" }]);
    expect(c("a/skills/x.ts")).toBe("instruction");
    expect(c("a\\b.ts")).toBe("project");
    expect(c("readme.md")).toBe("unclassified");
  });
});

describe("0075 output characters", () => {
  const classes = [{ pattern: "**/skills/**", class: "instruction" }, { pattern: "**/*.ts", class: "project" }];
  it("AC1: 4,000 characters of skills/a/SKILL.md land in class instruction for the tool, thread and turn", async () => {
    const r = await runDiag([{ type: "prompt", text: "p" }, ...call("1", "Read", ["skills/a/SKILL.md"]), res("1", 4000)], { classes });
    const t = main(r);
    expect(t.outputChars).toEqual({ chars: 4000, opaque: 0, byClass: { instruction: 4000 }, byTool: { Read: 4000 }, byToolClass: { Read: { instruction: 4000 } } });
    expect(t.turns[0]!.outputChars?.byClass).toEqual({ instruction: 4000 });
    expect(t.turns[0]!.outputChars?.byTool).toEqual({ Read: 4000 });
    expect(r.state.diag?.outputChars?.classes).toEqual([{ class: "instruction", chars: 4000, results: 1, top: [{ chars: 4000, ref: { thread: "main", pos: "3" } }], first: { thread: "main", pos: "3" }, last: { thread: "main", pos: "3" } }]);
    expect(r.state.stats?.counts.toolOutputChars).toBe(4000);
  });
  it("AC2: a shell command touching a project file and an instruction file is class mixed; no file is none; no pattern is unclassified", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" },
      ...call("1", "Bash", ["a.ts", "skills/b.md"]), res("1", 10),
      ...call("2", "Bash"), res("2", 20),
      ...call("3", "Read", ["notes.txt"]), res("3", 30),
    ], { classes });
    expect(main(r).outputChars?.byClass).toEqual({ mixed: 10, none: 20, unclassified: 30 });
  });
  it("the same file seen by call and item layers is one class", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" },
      { type: "call", id: "1", tool: "sh", kind: "shell", art: [...file("a.ts"), ...file("a.ts")] }, res("1", 5),
    ], { classes });
    expect(main(r).outputChars?.byClass).toEqual({ project: 5 });
  });
  it("opaque characters are counted separately; a result with neither is not counted; unpaired results are tool unknown", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" }, ...call("1", "Read", ["a.ts"]),
      { type: "result", id: "1", x: { result: { opaqueChars: 700 } } }, { type: "result", id: "zz" },
      { type: "result", id: "orphan", outChars: 9 },
    ], { classes });
    expect(main(r).outputChars).toEqual({ chars: 9, opaque: 700, byClass: { none: 9 }, byTool: { unknown: 9 }, byToolClass: { unknown: { none: 9 } } });
  });
  it("per turn and per thread are split; a subagent keeps its own; session list keeps top_n largest refs per class", async () => {
    const recs: FakeRec[] = [
      { type: "prompt", text: "1" }, ...call("a", "Read", ["a.ts"]), res("a", 5), ...call("b", "Read", ["b.ts"]), res("b", 50),
      { type: "prompt", text: "2" }, ...call("c", "Grep", ["c.ts"]), res("c", 20), ...call("d", "Read", ["d.ts"]), res("d", 5),
    ];
    const r = await runDiag([{ id: "main", records: recs }, { id: "kid", parent: "main", records: [{ type: "prompt", text: "k" }, ...call("k", "Read", ["k.ts"]), res("k", 7)] }], { classes, params: { top_n: 2 } });
    const t = main(r);
    expect(t.turns.map((x) => x.outputChars?.chars)).toEqual([55, 25]);
    expect(t.turns[1]!.outputChars?.byTool).toEqual({ Grep: 20, Read: 5 });
    expect(t.outputChars?.chars).toBe(80);
    expect(r.state.threads.find((x) => !x.isMain)?.outputChars?.chars).toBe(7);
    const cls = r.state.diag!.outputChars!.classes[0]!;
    expect(cls).toMatchObject({ class: "project", chars: 87, results: 5 });
    expect(cls.top.map((x) => x.chars)).toEqual([50, 20]);
    expect(r.state.diag!.outputChars!.chars).toBe(87);
  });
  it("ties keep the earlier result", async () => {
    const recs: FakeRec[] = [{ type: "prompt", text: "1" }];
    for (let i = 0; i < 4; i++) recs.push(...call(`c${i}`, "Read", ["a.ts"]), res(`c${i}`, 10));
    const r = await runDiag(recs, { classes, params: { top_n: 2 } });
    expect(r.state.diag!.outputChars!.classes[0]!.top.map((x) => x.ref.pos)).toEqual(["3", "5"]);
  });
  it("AC3: a format that does not record output (cursor-like) gives no figures and lists tool_output_chars as not recorded", async () => {
    const r = await runDiag([{ type: "prompt", text: "p" }, ...call("1", "Read", ["a.ts"]), res("1", 99)], { table: diagTable(["time_breakdown"]) });
    expect(main(r).outputChars).toBeUndefined();
    expect(r.state.diag?.outputChars).toBeUndefined();
    // diagnostics A metrics come first; diagnostics B metrics follow (S3e)
    expect(r.state.diag?.notRecorded.slice(0, 4)).toEqual(["tool_output_chars", "context_jumps", "cache_reuse", "assistant_text"]);
    // the stats count comes from the aggregator; the output omits it when the table does not record it (S6a)
    expect(statsAvailability(diagTable(["time_breakdown"])).stats("tool_output_chars")).toBe(false);
    const w = new WarningSink();
    reportNotRecorded(diagTable(["time_breakdown"]), w, ["main"], new Set(), r.state.diag!.notRecorded.slice(0, 4));
    expect(expandNotRecorded(w.list()).map((x) => x.code)).toEqual(["not_recorded", "not_recorded", "not_recorded", "not_recorded"]);
  });
  it("area narrows the count to results inside it; copied records count nowhere", async () => {
    const recs: FakeRec[] = [{ type: "prompt", text: "p" }, ...call("1", "Read", ["a.ts"]), res("1", 10), ...call("2", "Read", ["a.ts"]), res("2", 20)];
    const r = await runDiag(recs, { classes, area: "main:5" });
    expect(main(r).outputChars?.chars).toBe(20);
    const c = await runDiag([{ id: "main", records: [{ type: "prompt", text: "p" }, { type: "result", outChars: 40, copyKey: "k" }] }, { id: "kid", parent: "main", records: [{ type: "result", outChars: 40, copyKey: "k" }] }], { classes });
    expect(c.state.diag?.outputChars?.chars).toBe(40);
  });
  it("without a dialect table for the fake, the default fake dialect still runs (collectors off)", async () => {
    const { runState } = await import("../state/helpers.js");
    const r = await runState([{ id: "main", records: [{ type: "prompt", text: "p" }, { type: "result", outChars: 3 }] }], { dialect: fakeDialect() });
    expect(r.state.diag?.notRecorded).toHaveLength(15); // the 14 diagnostics metrics and per_call_failures
  });
});
