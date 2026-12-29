/** `lookup --what`, several sessions, token classes and thread_state (FR-TRNS-0139 to 0142). Content is invented test data. */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { LookupListResult, StatsResult, StatsTableShown } from "../../../../src/commands/transcript/output-types.js";
import { type ClaudeSession, SESSION_ID, Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { CodexThread, idOf, writeCodexStore } from "../../../fixtures/transcript/codex.js";
import { CursorThread, toolPart, writeCursorSession } from "../../../fixtures/transcript/cursor.js";

type Env<T> = { ok: boolean; result: T; error?: string };
const run = async <T>(input: Record<string, unknown>): Promise<Env<T>> => (await transcriptToolDef.run(input as never)) as never;

/** main: prompt, npm test (fails), a background subagent, a wait; the subagent edits a file; times in seconds from the start. */
function session(): { main: Thread; subs: Array<{ agentId: string; thread: Thread }> } {
  const m = new Thread();
  m.prompt("Fix the build");
  m.tick(10).assistant("m1", [textBlock("I start the tests."), toolUse("t1", "Bash", { description: "Run tests", command: "cd /w && npm test" })], usage(1000, 0, 2000, 100), { usageExtra: { cache_creation: { ephemeral_1h_input_tokens: 500 } } });
  m.tick(20).result("t1", "Error: two tests fail\nlong output", {}, true);
  m.tick(5).assistant("m2", [toolUse("a1", "Agent", { description: "Repair worker", subagent_type: "engineer", run_in_background: true, prompt: "Repair the build.\nDo not touch the docs." })], usage(1000, 2000, 500, 50));
  m.tick(1).result("a1", "started", { toolUseResult: { agentId: "aa11" } });
  m.attach("hook_success", { hookEvent: "PostToolUse", hookName: "PostToolUse:Agent", command: "node hook.mjs", exitCode: 1, durationMs: 200, toolUseID: "a1" });
  m.tick(4).assistant("m3", [toolUse("s1", "Bash", { command: "sleep 60" }), toolUse("x1", "mcp__tracker__find", { q: "pkill notes" })], usage(1000, 2500, 0, 20));
  m.tick(60).results([{ id: "s1", content: "" }, { id: "x1", content: "found" }]);
  m.noise("future-record", { note: "x" });
  const s = new Thread(true, "aa11");
  s.tick(41).plain("Repair the build.\nDo not touch the docs.");
  s.tick(1).assistant("s1", [toolUse("e1", "Edit", { file_path: "/w/src/app.ts", old_string: "a", new_string: "b" })], usage(500, 0, 100, 10), { model: "claude-test-2" });
  s.tick(2).result("e1", "ok");
  s.tick(200).assistant("s2", [textBlock("Repaired.")], usage(500, 100, 0, 5), { model: "claude-test-2" });
  return { main: m, subs: [{ agentId: "aa11", thread: s }] };
}
let s: ClaudeSession;
beforeAll(() => { s = writeClaudeSession(session()); });
afterAll(() => s.cleanup());

const list = async (what: string, o: Record<string, unknown> = {}): Promise<LookupListResult> => {
  const r = await run<LookupListResult>({ subcommand: "lookup", agent: "claude", path: s.main, what, ...o });
  expect(r.error).toBeFalsy();
  expect(Buffer.byteLength(JSON.stringify(r.result))).toBeLessThanOrEqual(28_000);
  return r.result;
};
const objects = (r: { cols: string[]; rows: unknown[][] }): Array<Record<string, unknown>> => r.rows.map((x) => Object.fromEntries(x.map((v, i) => [r.cols[i]!, v])));
const names = async (what: string, o = {}): Promise<unknown[]> => objects(await list(what, o)).map((x) => x["name"]);

describe("0139 lookup --what", () => {
  it("tells the story over all threads in time order, each thing once", async () => {
    const r = objects(await list("all"));
    expect(r.map((x) => [x["at_s"], x["what"], x["name"]])).toEqual([
      [0, "prompt", "prompt"], [10, "text", "text"], [10, "tool", "Bash"], [30, "error", "Bash"], [35, "tool", "Agent"], [40, "tool", "Bash"], [40, "tool", "mcp__tracker__find"],
      [41, "prompt", "prompt"], [42, "tool", "Edit"], [244, "text", "text"],
    ]);
    expect(r[2]).toMatchObject({ s: 20, failed: "failed", text: "Run tests | cd /w && npm test" });
  });

  it("one parameter names any kind, each by every name it goes by", async () => {
    expect(await names("tool:bash")).toHaveLength(2);
    expect(await names("tool:npm")).toEqual(["Bash"]);
    expect(await names("wait")).toEqual(["Bash"]);
    expect(await names("mcp:tracker")).toEqual(["mcp__tracker__find"]);
    expect(await names("spawn:engineer")).toEqual(["Agent"]);
    // the most telling wanted kind names the row
    expect(objects(await list("tool,spawn")).map((x) => x["what"])).toEqual(["tool", "spawn", "tool", "tool", "tool"]);
    expect(await names("spawn:Repair*")).toEqual(["Agent"]);
    expect(await names("hook:PostToolUse")).toEqual(["PostToolUse:Agent"]);
    expect(await names("file:*.ts")).toEqual(["/w/src/app.ts"]);
    expect(await names("file:app.ts,tool:Agent")).toEqual(["Agent", "/w/src/app.ts"]);
    expect(await names("result:Edit")).toEqual(["Edit"]);
    // a record type no table knows is found by its own name
    expect(await names("record:future-record")).toEqual(["future-record"]);
    expect((await list("tool:NoSuchTool")).total).toBe(0);
  });

  it("filters by content over the whole input, by thread, by time, clock, ref and last", async () => {
    expect(await names("tool", { query: "pkill" })).toEqual(["mcp__tracker__find"]);
    expect(await names("tool", { query: "sleep \\d+", regex: true })).toEqual(["Bash"]);
    expect(await names("tool", { area: "main", last: 1 })).toEqual(["mcp__tracker__find"]);
    expect(await names("tool", { since: "36", until: "00:00:41" })).toEqual(["Bash", "mcp__tracker__find"]);
    const spawn = objects(await list("spawn"))[0]!;
    expect((await list("tool", { until: String(spawn["ref"]) })).total).toBe(2);
    expect((await list("tool", { since: "2026-01-01T00:00:42.000Z" })).total).toBe(1);
    for (const since of ["soon", "main:99999"]) {
      const r = await run({ subcommand: "lookup", agent: "claude", path: s.main, what: "tool", since });
      expect(r.error).toContain("since");
    }
  });

  it("text wider than a line keeps its line breaks, so a brief is read in one call; a match far inside is shown with its surroundings", async () => {
    expect(objects(await list("spawn", { width: 2000 }))[0]!["text"]).toBe("Repair worker | Repair the build.\nDo not touch the docs.");
    expect(objects(await list("spawn", { width: 30, query: "touch the docs" }))[0]!["text"]).toMatch(/^\.\.\..*touch the docs/);
    const t = await run<{ format: string; text: string }>({ subcommand: "lookup", agent: "claude", path: s.main, what: "spawn", width: 2000, format: "text" });
    expect(t.result.text).toContain("\nRepair worker | Repair the build.\nDo not touch the docs.\n");
    expect(t.result.text).toMatch(/^## matches \(1 of 1\)\nref \| at_s/);
  });

  it("sums cover every match, per thread too, and paging reaches every row", async () => {
    const r = await list("tool", { max_matches: 2 });
    expect(r).toMatchObject({ total: 5, by: { tool: 5 }, next_offset: 2 });
    expect(r.rows).toHaveLength(2);
    expect(r.by_thread!.map((x) => [x.thread === "main", x.count])).toEqual([[true, 4], [false, 1]]);
    expect((await list("tool", { max_matches: 2, offset: 4 })).rows).toHaveLength(1);
    expect((await run({ subcommand: "lookup", agent: "claude", path: s.main, what: "tool", offset: 5 })).error).toContain("offset 5");
  });

  it("refuses an unknown kind, filters of the text search beside what, and options of what without it", async () => {
    const err = async (o: Record<string, unknown>): Promise<string> => String((await run({ subcommand: "lookup", agent: "claude", path: s.main, ...o })).error);
    expect(await err({ what: "gadget" })).toContain("got gadget");
    expect(await err({ what: "tool", tool: "Bash" })).toContain("tool does not go with what");
    expect(await err({ query: "x", last: 3 })).toContain("last needs what");
    expect(await err({})).toContain("query");
  });

  it("codex and cursor: the same kinds; a time filter needs recorded times", async () => {
    const t = new CodexThread(idOf(1)).meta().started("t1").context("t1").user("t1", "do it");
    t.call("t1", "c1", "exec_command", { cmd: "rg needle" }).output("t1", "c1", "Output:\nneedle").tur("t1", "r1", t.usage(1000, 400, 20)).complete("t1");
    const c = writeCodexStore([{ thread: t }]);
    const k = writeCursorSession(new CursorThread().prompt("do it").assistant([toolPart("Shell", { command: "ls" })]).turnEnded("error", "Connection lost"));
    try {
      const r = await run<LookupListResult>({ subcommand: "lookup", agent: "codex", path: c.paths[0], what: "tool:rg,response" });
      expect(r.result.by).toEqual({ tool: 1, response: 1 });
      expect(r.result.sums).toMatchObject({ input: 600, cache_read: 400, output: 20 });
      const e = await run<LookupListResult>({ subcommand: "lookup", agent: "cursor", path: k.main, what: "error,tool" });
      expect(objects(e.result).map((x) => x["name"])).toEqual(["Shell", "turn"]);
      expect((await run({ subcommand: "lookup", agent: "cursor", path: k.main, what: "tool", since: "5" })).error).toContain("records no times");
    } finally { c.cleanup(); k.cleanup(); }
  });
});

describe("0141 token classes ready for prices", () => {
  it("one row per thread, model and context step, adding up to the totals; the command names no price", async () => {
    const get = async (o = {}): Promise<Array<Record<string, unknown>>> =>
      objects((await run<StatsResult>({ subcommand: "stats", agent: "claude", path: s.main, sections: "token_classes", ...o })).result["token_classes"] as StatsTableShown);
    const all = await get({ context_steps: "3200,100000" });
    expect(all).toHaveLength(3);
    // the first response has 3000 tokens of context, the two others 3500
    expect(all).toContainEqual({ thread: "main", model: "claude-test-1", from_context: 0, responses: 1, input: 1000, cache_read: 0, cache_write: 2000, of_which_1h: 500, output: 100 });
    expect(all).toContainEqual({ thread: "main", model: "claude-test-1", from_context: 3200, responses: 2, input: 2000, cache_read: 4500, cache_write: 500, of_which_1h: null, output: 70 });
    expect(await get()).toHaveLength(2);
    expect((await run({ subcommand: "stats", agent: "claude", path: s.main, context_steps: "100K" })).error).toContain("context_steps");
  });
  it("responses are summed per thread and model up to a point in time", async () => {
    const r = await list("response", { until: "36" });
    expect(r.by_thread).toBeUndefined();
    expect(r.sums).toMatchObject({ input: 2000, cache_write: 2500, cache_write_1h: 500 });
    expect((await list("response")).by_thread!.map((x) => x["model"]).sort()).toEqual(["claude-test-1", "claude-test-2"]);
  });
});

describe("0140 several sessions", () => {
  it("gives one row per session with its totals, another agent by prefix, an unreadable one with its error", async () => {
    const t = new CodexThread(idOf(1)).meta().started("t1").context("t1").user("t1", "do it").tur("t1", "r1", { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 20 }).complete("t1");
    const c = writeCodexStore([{ thread: t }]);
    try {
      const r = (await run<StatsResult>({ subcommand: "stats", agent: "claude", path: s.main, also: [`codex:${c.paths[0]}`, "/no/such.jsonl"] })).result;
      const x = objects(r["sessions"] as StatsTableShown);
      expect(x[0]).toMatchObject({ session: 1, agent: "claude", threads: 2, late_subagents: 1, tool_calls: 5, failed: 1, of_which_1h: 500, wait_only_input: 0, last_text: "I start the tests." });
      expect(x[1]).toMatchObject({ session: 2, agent: "codex", input: 600, cache_read: 400, models: "model-a" });
      expect(x[2]).toMatchObject({ session: 3, error: expect.stringContaining("path_not_found") });
    } finally { c.cleanup(); }
  });
  it("puts the session in front of any table; objects are refused; one session alone gives its one row; the shared folder is given once", async () => {
    const copy = path.join(s.dir, "copy.jsonl");
    fs.copyFileSync(s.main, copy);
    const r = (await run<StatsResult>({ subcommand: "stats", agent: "claude", path: s.main, also: copy, sections: "sessions,tools", format: "json" })).result;
    expect(r.folder).toBe(s.dir);
    expect(objects(r["sessions"] as StatsTableShown).map((x) => x["path"])).toEqual([`${SESSION_ID}.jsonl`, "copy.jsonl"]);
    const tools = objects(r["tools"] as StatsTableShown);
    expect(tools.filter((x) => x["tool"] === "Bash").map((x) => x["session"])).toEqual([1, 2]);
    expect((await run({ subcommand: "stats", agent: "claude", path: s.main, also: copy, sections: "totals" })).error).toContain("give tables only");
    expect((await run({ subcommand: "stats", agent: "claude", path: s.main, also: copy, offset: 9 })).error).toContain("offset 9");
    const one = await run<{ text: string }>({ subcommand: "stats", agent: "claude", path: s.main, sections: "sessions", format: "text", top_n: 5 });
    expect(one.result.text).toMatch(/^## sessions \(1 of 1\)/);
    expect((await run({ subcommand: "stats", agent: "claude", path: "/no/such.jsonl", sections: "sessions" })).ok).toBe(false);
  });
});

describe("0142 thread_state", () => {
  it("gives start cost, background flag, time split and last sign of life per thread", async () => {
    const r = (await run<StatsResult>({ subcommand: "stats", agent: "claude", path: s.main, sections: "thread_state" })).result;
    const x = objects(r["thread_state"] as StatsTableShown);
    expect(x[0]).toMatchObject({ thread: "main", background: null, first_input: 1000, first_cache_write: 2000, last_at_s: 100, silent_s_at_end: 144 });
    expect(x[1]).toMatchObject({ title: "Repair worker", background: true, first_input: 500, last_at_s: 244, silent_s_at_end: 0, last_what: "text: Repaired." });
  });
});
