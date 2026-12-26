/** `stats`: the census of a session through the tool delegate (FR-TRNS-0130 to 0135). Content is invented test data. */
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { StatsResult, StatsTableShown } from "../../../../src/commands/transcript/output-types.js";
import { type ClaudeSession, type ClaudeSessionSpec, Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { CliLog, tmp, vsMd, vsPaths, vsRequest, vsLog, vsTool, writeVsJsonl, cid } from "../../../fixtures/transcript/copilot.js";
import { CursorThread, toolPart, writeCursorSession } from "../../../fixtures/transcript/cursor.js";
import { CodexThread, idOf, writeCodexStore } from "../../../fixtures/transcript/codex.js";

type Envelope = { ok: boolean; result: StatsResult; error?: string };
const run = async (input: Record<string, unknown>): Promise<Envelope> => (await transcriptToolDef.run({ subcommand: "stats", ...input } as never)) as never;

/** Rows of a table as objects. */
const rows = (r: StatsResult, name: string): Array<Record<string, unknown>> => {
  const t = r[name] as StatsTableShown | undefined;
  return (t?.rows ?? []).map((x) => Object.fromEntries(x.map((v, i) => [t!.cols[i]!, v])));
};

async function withSession<T>(spec: ClaudeSessionSpec, f: (s: ClaudeSession) => Promise<T>): Promise<T> {
  const s = writeClaudeSession(spec);
  try { return await f(s); } finally { s.cleanup(); }
}
const stats = (spec: ClaudeSessionSpec, extra: Record<string, unknown> = {}): Promise<StatsResult> =>
  withSession(spec, async (s) => {
    const r = await run({ agent: "claude", path: s.main, ...extra });
    expect(r.error).toBeFalsy();
    expect(Buffer.byteLength(JSON.stringify(r.result))).toBeLessThanOrEqual(28_000);
    return r.result;
  });

const REPORT = Array.from({ length: 12 }, (_, i) => `finding number ${i} says that part ${i * 7} is slow`).join("\n");
const WRAP = "This wrapper sentence surrounds every single report that arrives here.\nIt repeats a long instruction about how to answer the sender of the report, and it never changes between two reports at all.\nIt also explains at length what the reader must not do with the report below.";

function richMain(): Thread {
  const t = new Thread();
  t.prompt("Compare the two builds");
  t.attach("skill_listing", { names: ["alpha", "beta", "gamma"], content: "x" }, { rendered: [{ type: "text", content: "Skills you can use: alpha, beta, gamma" }] });
  t.tick(2).assistant("m1", [toolUse("a1", "Agent", { description: "Blind grader one", subagent_type: "grader", prompt: "grade" })], usage(10, 0, 30_000, 100));
  t.tick(5).result("a1", "started", { toolUseResult: { agentId: "aa11" } });
  t.tick(1).assistant("m2", [toolUse("b1", "Bash", { command: "cd /work && sleep 170; cat out.txt" })], usage(10, 30_000, 500, 50));
  t.tick(170).result("b1", REPORT);
  t.tick(400).assistant("m3", [toolUse("b2", "Bash", { command: "cat out.txt" })], usage(10, 0, 31_200, 50));
  t.tick(1).result("b2", `header line of the second output\n${REPORT}`);
  for (const n of [1, 2, 3]) t.attach("queued_command", { prompt: "p", commandMode: "prompt" }, { rendered: [{ type: "text", content: `${WRAP}\nreport body ${n} with its own words only ${n}` }] });
  t.tick(1).assistant("m4", [textBlock("The second build is faster.")], usage(10, 31_200, 900, 40));
  t.tick(60).prompt("No, check again");
  return t;
}
function sub(): Thread {
  const t = new Thread(true, "aa11");
  t.plain("You grade one run. Work alone.");
  t.assistant("s1", [toolUse("r1", "Read", { file_path: "/work/out.txt" })], usage(5, 0, 20_000, 10), { model: "claude-test-2" });
  t.tick(1).result("r1", REPORT);
  t.tick(1).assistant("s2", [textBlock("Grade: good")], usage(5, 20_000, 400, 10), { model: "claude-test-2" });
  return t;
}
const rich = (): ClaudeSessionSpec => ({ main: richMain(), subs: [{ agentId: "aa11", thread: sub() }] });

describe("0130 census in one call", () => {
  it("gives session, totals, time and one table per category; totals equal the extract section stats", async () => {
    await withSession(rich(), async (s) => {
      const r = (await run({ agent: "claude", path: s.main })).result;
      expect(r.session).toMatchObject({ agent: "claude", files: { count: 2 } });
      expect(r.how_to_read).toContain("not recorded, not 0");
      const ex = (await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: s.main, sections: "stats" } as never)) as { result: { stats: Record<string, unknown> } };
      for (const k of ["threads", "subagents", "model_calls", "tool_calls", "failed_calls", "tokens", "prompts"]) expect((r.totals as Record<string, unknown>)[k], k).toEqual(ex.result.stats[k]);
      expect(r.totals).toMatchObject({ skills_offered: 3, written_chars: { texts: "The second build is faster.Grade: good".length } });
      expect(r.next!.join("\n")).toContain(`transcript extract claude ${s.main}`);
      expect(r.empty).toEqual(expect.arrayContaining(["mcp", "hooks"]));
    });
  });

  it("names each subagent by its spawn call, with role, model, tokens and context; also when the area leaves the spawn call out", async () => {
    const r = await stats(rich());
    const [main, child] = rows(r, "threads");
    expect(main).toMatchObject({ thread: "main", context_first: 30_010, context_peak: 32_110 });
    expect(child).toMatchObject({ id: "aa11", parent: "main", role: "grader", title: "Blind grader one", model: "claude-test-2", model_calls: 2, input_total: 40_410, output: 20 });
    expect(rows(r, "roles").map((x) => x["role"])).toEqual(["(main thread)", "grader"]);
    expect(rows(r, "models").find((m) => m["model"] === "claude-test-1")).toMatchObject({ calls_with_usage: 4, cache_write: 62_600, output: 240 });
    const one = await stats(rich(), { area: String(child!["thread"]) });
    expect(rows(one, "threads")).toEqual([expect.objectContaining({ title: "Blind grader one" })]);
    expect(rows(one, "tools").map((t) => t["tool"])).toEqual(["Read"]);
    expect(rows(one, "prompts")[0]).toMatchObject({ starts_with: "You grade one run. Work alone." });
  });

  it("lists prompts with the answer each one follows", async () => {
    const p = rows(await stats(rich()), "prompts");
    expect(p.map((x) => x["starts_with"])).toEqual(["Compare the two builds", "No, check again"]);
    expect(p[0]!["answer_before"]).toBeNull();
    expect(p[1]!["answer_before"]).toMatch(/^main:\d+$/);
  });
});

describe("0131 taken from the records, no list of names", () => {
  it("an unknown tool, MCP server, hook, record type, attachment type, field and name list appear without a code change", async () => {
    const t = new Thread();
    t.prompt("go");
    t.assistant("m1", [toolUse("z1", "QuantumTool", { target: "x" }), toolUse("z2", "mcp__newserver__do_it", {})], usage(1, 0, 10, 1));
    t.results([{ id: "z1", content: "done" }, { id: "z2", content: "done" }]);
    t.attach("hook_success", { hookEvent: "BrandNewEvent", hookName: "BrandNewEvent:x", command: "node new-hook.mjs", exitCode: 0, durationMs: 1500, toolUseID: "z1" });
    t.attach("future_attachment", { newMode: "turbo" }, { rendered: [{ type: "text", content: "a future note for the model" }] });
    t.noise("future-record", { shinyField: "on", futureTools: ["one", "two"] });
    const r = await stats({ main: t });
    expect(rows(r, "tools")).toContainEqual(expect.objectContaining({ tool: "QuantumTool", kind: "other", calls: 1, result_chars: 4 }));
    expect(rows(r, "mcp")).toEqual([expect.objectContaining({ server: "newserver", tools_used: 1, calls: 1 })]);
    expect(rows(r, "hooks")).toEqual([expect.objectContaining({ event: "BrandNewEvent", command: "node new-hook.mjs", runs: 1, time_s: 1.5 })]);
    expect(rows(r, "records")).toContainEqual(expect.objectContaining({ type: "future-record", count: 1, in_format_table: "no" }));
    expect(rows(r, "records")).toContainEqual(expect.objectContaining({ type: "attachment", subtype: "future_attachment", in_format_table: "no" }));
    expect(rows(r, "context_sources")).toContainEqual(expect.objectContaining({ source: "attachment:future_attachment", texts: 1 }));
    const all = rows(await stats({ main: t }, { sections: "fields,names_offered" }), "fields");
    expect(all).toContainEqual({ field: "shinyField", records: 1, values: "on (1)" });
    expect(all).toContainEqual({ field: "attachment.newMode", records: 1, values: "turbo (1)" });
    expect(rows(r, "names_offered")).toContainEqual(expect.objectContaining({ list: "future-record.futureTools", names: 2, names_sample: "one, two" }));
    // the records table says it; no warning repeats it
    expect(r.warnings.some((w) => w.code === "unknown_type")).toBe(false);
  });
});

describe("0132 context, 0134 waits", () => {
  it("splits measured growth over its sources and finds jumps, rewrites with the idle time before, and replay of waiting calls", async () => {
    const r = await stats(rich(), { area: "main" });
    const src = new Map(rows(r, "context_sources").map((x) => [x["source"], x]));
    // before the first call nothing can be measured: known texts at 4 characters per token, the rest is not in the log
    expect(Number(src.get("(system prompt, tool schemas and other text not in the log)")!["tokens_est"])).toBeGreaterThan(29_900);
    // what each source cost: its tokens in every call that held them; all sources add up to the input
    const cost = [...src.values()].reduce((n, x) => n + Number(x["input_est"] ?? 0), 0);
    expect(Math.abs(cost - Number(rows(r, "threads")[0]!["input_total"]))).toBeLessThanOrEqual(10);
    // 500 tokens of growth, 100 written by the model, the rest is the only text between the calls
    expect(src.get("result:Agent")).toMatchObject({ texts: 1, chars: 7, tokens_est: 400 });
    const total = [...src.values()].reduce((n, x) => n + Number(x["tokens_est"] ?? 0), 0);
    expect(Math.abs(total - 32_110)).toBeLessThanOrEqual(3);
    expect(rows(r, "cache_rewrites")).toEqual([expect.objectContaining({ cache_write: 31_200, cache_read: 0, s_since_previous_call: 570, previous_call: expect.stringContaining("sleep 170") })]);
    expect(rows(r, "context_jumps")[0]).toMatchObject({ increase: 900 });
    expect(rows(r, "waits")).toEqual([expect.objectContaining({ tool: "Bash", role: "sleep", calls: 1, blocked_s: 170 })]);
    expect(rows(r, "context_growth")[0]).toMatchObject({ thread: "main", wait_only_calls: 1, wait_only_input: 30_510 });
    // the command that does the work names the row, not the `cd` before it
    expect(rows(r, "shell").map((x) => [x["command"], x["calls"], x["in_calls"]]).sort()).toEqual([["cat", 1, 2], ["sleep", 1, 1]]);
  });
});

describe("0132 instructions", () => {
  it("gives per skill, rule file and instruction file read its loads, size and what it cost over the later calls", async () => {
    const t = new Thread();
    t.prompt("go");
    t.attach("instructions", { files: [{ path: "/w/AGENTS.md", content: "r".repeat(400) }] }, { rendered: [{ type: "text", content: "r".repeat(400) }] });
    t.assistant("m1", [toolUse("a", "Read", { file_path: "/k/skills/alpha/SKILL.md" })], usage(0, 0, 1000, 0)).result("a", "s".repeat(4000));
    t.assistant("m2", [toolUse("b", "Bash", { command: "ls" })], usage(0, 1000, 1000, 0)).result("b", "x");
    t.assistant("m3", [textBlock("done")], usage(0, 2000, 0, 0));
    const r = rows(await stats({ main: t }), "instructions");
    expect(r).toEqual([
      expect.objectContaining({ instruction: "alpha", source: "result:Read", loads: 1, chars: 4000, tokens_est: 1000, input_est: 2000, input_share: "40%" }),
      expect.objectContaining({ instruction: "/w/AGENTS.md", source: "attachment:instructions", chars: 400, tokens_est: 100, input_est: 300 }),
    ]);
  });
  it("gives per thread the size of its brief and of what it wrote to files", async () => {
    const child = new Thread(true, "aa11");
    child.plain("Do it.").assistant("s1", [toolUse("w", "Write", { file_path: "/w/a.ts", content: "c".repeat(500) })], usage(1, 0, 10, 1)).result("w");
    const main = new Thread().prompt("go").assistant("m1", [toolUse("a1", "Agent", { description: "Job", prompt: "p".repeat(300) })], usage(1, 0, 10, 1)).result("a1", "x", { toolUseResult: { agentId: "aa11" } });
    const r = await stats({ main, subs: [{ agentId: "aa11", thread: child }] });
    const row = rows(r, "threads")[1]!;
    expect(row).toMatchObject({ title: "Job", brief_chars: 300 });
    expect(row["file_text_chars"]).toBeGreaterThan(500);
    expect((r.totals as { written_chars: { file_text: number } }).written_chars.file_text).toBe(row["file_text_chars"]);
  });
});

describe("time and largest", () => {
  it("a record that carries an older time opens no gap; inputs are listed apart from texts", async () => {
    const t = new Thread();
    t.prompt("go").tick(1).assistant("m1", [toolUse("a", "Write", { file_path: "/w/a.txt", content: "z".repeat(1500) })], usage(1, 0, 10, 1)).tick(1).result("a", "y".repeat(1200));
    t.tick(-5000).attach("queued_command", { prompt: "late", commandMode: "prompt" }).tick(5001).assistant("m2", [textBlock("done")], usage(1, 10, 1, 1));
    t.tick(100).prompt("next");
    const r = await stats({ main: t });
    expect((r.time as { longest_gaps: Array<{ s: number }> }).longest_gaps.map((g) => g.s)).toEqual([100]);
    expect(rows(r, "largest_texts")).toEqual([expect.objectContaining({ type: "result", from: "Write", chars: 1200, what: "Write: /w/a.txt" })]);
    expect(rows(r, "largest_inputs")).toEqual([expect.objectContaining({ tool: "Write" })]);
  });
});

describe("0137 attention, 0138 tables on request", () => {
  it("points at waste and at a main thread that ended before its subagent; the tables on request are not in the whole census", async () => {
    const spec = rich();
    spec.subs![0]!.thread.tick(5000).assistant("s3", [textBlock("Late words")], usage(5, 20_400, 10, 10));
    const r = await stats(spec);
    const what = rows(r, "attention").map((x) => String(x["what"]));
    expect(what).toEqual([
      expect.stringContaining("main ended first"), expect.stringContaining("only waited"), expect.stringContaining("cache rewritten after a pause"), expect.stringContaining("got again"),
    ]);
    expect(rows(r, "attention")[2]).toMatchObject({ count: 1, size: "31200 tokens written again" });
    for (const n of ["timeline", "responses", "agent_prompts"]) expect(r[n]).toBeUndefined();
    expect(r.next!.join("\n")).toContain("--sections <timeline | responses | token_classes | agent_prompts | thread_state>");
  });

  it("timeline: one line per prompt, text, call and error in time order", async () => {
    const t = new Thread();
    t.prompt("Build it").tick(1).assistant("m1", [textBlock("I will build it."), toolUse("a", "Bash", { command: "npm run build" })], usage(1, 0, 10, 1));
    t.tick(3).result("a", "Error: no such script\nmore", {}, true);
    const r = rows(await stats({ main: t }, { sections: "timeline" }), "timeline");
    expect(r.map((x) => [x["at_s"], x["kind"], x["what"]])).toEqual([
      [0, "prompt", "Build it"], [1, "text", "I will build it."], [1, "call", "Bash: npm run build"], [4, "error", "Bash: Error: no such script | Bash: npm run build"],
    ]);
  });

  it("responses: the token classes of every response, adding up to the totals", async () => {
    const t = richMain();
    t.tick(1).assistant("m5", [textBlock("ok")], usage(1, 32_100, 100, 5), { usageExtra: { cache_creation: { ephemeral_1h_input_tokens: 100 } } });
    const r = await stats({ main: t }, { sections: "responses,totals,models" });
    const list = rows(r, "responses");
    expect(list).toHaveLength(5);
    const sum = (k: string): number => list.reduce((n, x) => n + Number(x[k] ?? 0), 0);
    expect((r.totals as { tokens: unknown }).tokens).toEqual({ input: sum("input"), cache_read: sum("cache_read"), cache_write: sum("cache_write"), output: sum("output") });
    expect(list[4]).toMatchObject({ model: "claude-test-1", of_which_1h: 100 });
    expect(rows(r, "models")[0]).toMatchObject({ of_which_1h: 100 });
  });

  it("agent_prompts: spawn prompts and messages in full, with the thread they started; a very long one is cut and says so", async () => {
    const t = new Thread();
    t.prompt("go").assistant("m1", [toolUse("a1", "Agent", { description: "Job", prompt: "Do the job.\nWork alone." })], usage(1, 0, 10, 1)).result("a1", "started", { toolUseResult: { agentId: "aa11" } });
    t.assistant("m2", [toolUse("s1", "SendMessage", { to: "Job", message: "w".repeat(9000) })], usage(1, 10, 10, 1)).result("s1");
    const spec = { main: t, subs: [{ agentId: "aa11", thread: sub() }] };
    const r = await stats(spec, { sections: "agent_prompts" });
    const p = rows(r, "agent_prompts");
    expect(p[0]).toMatchObject({ tool: "Agent", to: "Job", thread: expect.stringMatching(/^s/), text: "Do the job.\nWork alone." });
    expect(p[1]).toMatchObject({ tool: "SendMessage", chars: 9000, text: expect.stringContaining("--level full") });
  });
});

describe("0133 duplicates", () => {
  it("finds a table printed again inside another output, a fixed wrapper, and one text given to several threads", async () => {
    const r = await stats(rich());
    const rep = rows(r, "repeats");
    expect(rep).toContainEqual(expect.objectContaining({ times: 2, first_source: "result:Bash", chars_each: REPORT.replace(/\n/g, "").length }));
    expect(rep).toContainEqual(expect.objectContaining({ times: 3, first_source: "attachment:queued_command", starts_with: expect.stringContaining("This wrapper sentence") }));
    expect(rows(r, "shared_texts")).toEqual([expect.objectContaining({ threads: 2, source: "result:Bash" })]);
    const queued = rows(r, "context_sources").find((x) => x["source"] === "attachment:queued_command")!;
    expect(queued).toMatchObject({ texts: 3, repeated_chars: 2 * WRAP.replace(/\n/g, "").length });
  });
});

describe("0130 paging and input checks", () => {
  const many = (): ClaudeSessionSpec => {
    const t = new Thread();
    t.prompt("go");
    for (let i = 0; i < 400; i++) t.assistant(`m${i}`, [toolUse(`c${i}`, `Tool${i}`, { command: `run ${i} ${"x".repeat(60)}` })], usage(1, 100, 1, 1)).result(`c${i}`);
    return { main: t };
  };
  it("stays under the budget, names the options that continue, and following them reaches every row once", async () => {
    await withSession(many(), async (s) => {
      const first = (await run({ agent: "claude", path: s.main })).result;
      expect(Buffer.byteLength(JSON.stringify(first))).toBeLessThanOrEqual(20_000);
      expect((first["tools"] as StatsTableShown).total).toBe(400);
      const seen: unknown[] = [];
      let offset: number | undefined = 0;
      while (offset !== undefined) {
        const r: StatsResult = (await run({ agent: "claude", path: s.main, sections: "tools", offset })).result;
        const t = r["tools"] as StatsTableShown;
        seen.push(...t.rows.map((x) => x[0]));
        const m = t.more === undefined ? undefined : /--sections tools --offset (\d+)$/.exec(t.more);
        offset = m ? Number(m[1]) : undefined;
      }
      expect(new Set(seen).size).toBe(400);
      expect(seen.length).toBe(400);
      expect((await run({ agent: "claude", path: s.main, sections: "tools", offset: 400 })).error).toContain("offset 400 is past the last row of tools");
      expect((await run({ agent: "claude", path: s.main, sections: "session", offset: 1 })).error).toContain("offset pages tables only");
      const two = (await run({ agent: "claude", path: s.main, top_n: 2, budget_bytes: 99_000 })).result;
      expect((two["shell"] as StatsTableShown | undefined)).toBeUndefined();
      expect((two["files"] as StatsTableShown | undefined)?.rows.length ?? 0).toBeLessThanOrEqual(2);
      expect(two.warnings.map((w) => w.code)).toContain("budget_clamped");
    });
  });
  it("rejects an extract section name and an unknown alias; quotes a path with spaces in the next calls", async () => {
    await withSession(rich(), async (s) => {
      expect((await run({ agent: "claude", path: s.main, sections: "turns" })).error).toContain("turns");
      expect((await run({ agent: "claude", path: s.main, area: "s99999999" })).ok).toBe(false);
      expect((await run({ agent: "claude", path: "/nope/x.jsonl" })).ok).toBe(false);
      const spaced = `${s.dir}/a b.jsonl`;
      fs.copyFileSync(s.main, spaced);
      const r = (await run({ agent: "claude", path: spaced })).result;
      expect(r.next![0]).toContain(`transcript stats claude '${spaced}' --area <thread>`);
      // a call for chosen sections repeats neither the guidance nor the format gaps
      const part = (await run({ agent: "claude", path: s.main, sections: "tools" })).result;
      expect(Object.keys(part)).toEqual(["tools", "warnings"]);
      expect(part.warnings).toEqual([]);
    });
  });
  it("0135: the extract section `stats` keeps its name; `totals` is only a name of the subcommand", async () => {
    await withSession(rich(), async (s) => {
      const r = (await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: s.main, sections: "stats" } as never)) as unknown as { result: Record<string, unknown> };
      expect(Object.keys(r.result).sort()).toEqual(["stats", "warnings"]);
      expect((await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: s.main, sections: "totals" } as never)).ok).toBe(false);
    });
  });
});

describe("0138 text form", () => {
  it("prints the rows of the JSON form as lines, with the same paging; another format is refused", async () => {
    await withSession(rich(), async (s) => {
      const j = (await run({ agent: "claude", path: s.main })).result;
      const t = (await run({ agent: "claude", path: s.main, format: "text" })).result as unknown as { format: string; text: string };
      expect(t.format).toBe("text");
      const lines = t.text.split("\n");
      for (const [name, v] of Object.entries(j)) {
        const x = v as StatsTableShown;
        if (Array.isArray(x.rows)) expect(lines).toContain(`## ${name} (${x.rows.length} of ${x.total})${x.more ? ` more: ${x.more}` : ""}`);
      }
      expect(lines.find((l) => l.startsWith("main | "))).toContain(" | - | ");
      const one = (await run({ agent: "claude", path: s.main, format: "text", sections: "tools", top_n: 1 })).result as unknown as { text: string };
      expect(one.text).toMatch(/^## tools \(\d of 3\)[^\n]*\ntool \| kind/);
      expect((await run({ agent: "claude", path: s.main, format: "yaml" })).error).toContain("format");
    });
  });
});

describe("other formats", () => {
  it("codex: command items, prompts, tokens and the wait tool; hooks are absent, not 0", async () => {
    const t = new CodexThread(idOf(1)).meta().started("t1").context("t1").user("t1", "do it");
    t.call("t1", "c1", "exec_command", { cmd: "rg needle src" }).output("t1", "c1", "Chunk ID: ab\nOutput:\nneedle found here in the file");
    t.tur("t1", "r1", t.usage(1000, 0, 20)).call("t1", "c2", "wait_agent", { ids: ["x"] }).tick(30).output("t1", "c2", "{}");
    t.tur("t1", "r2", t.usage(1500, 900, 20)).complete("t1");
    const s = writeCodexStore([{ thread: t }]);
    try {
      const r = (await run({ agent: "codex", path: s.paths[0] })).result;
      expect(rows(r, "shell")).toEqual([expect.objectContaining({ command: "rg", calls: 1 })]);
      expect(rows(r, "waits")).toEqual([expect.objectContaining({ tool: "wait_agent", role: "wait", calls: 1 })]);
      expect(rows(r, "models")).toEqual([expect.objectContaining({ model: "model-a", calls_with_usage: 2 })]);
      expect(r["hooks"]).toBeUndefined();
      expect(r.warnings.some((w) => w.code === "not_recorded" && w.message.includes("hooks"))).toBe(true);
    } finally { s.cleanup(); }
  });

  it("codex --codex-root is kept in the next calls", async () => {
    const t = new CodexThread(idOf(1)).meta().started("t1").user("t1", "do it").complete("t1");
    const s = writeCodexStore([{ thread: t }]);
    try {
      const r = (await run({ agent: "codex", path: s.paths[0], codex_root: path.dirname(s.paths[0]!) })).result;
      expect(r.next!.every((n) => n.includes("--codex-root"))).toBe(true);
    } finally { s.cleanup(); }
  });

  it("copilot CLI: output tokens only, so input and context columns are absent", async () => {
    const d = tmp();
    try {
      const log = new CliLog().start().system().user("fix it").turnStart("0").msg("m1", { model: "model-c", content: "ok", out: 7, tools: ["t1"] })
        .toolStart("t1", "bash", { command: "ls -la" }).toolEnd("t1", { content: "a listing of files" }).hook("h1", "preToolUse", { ok: true, output: { additionalContext: "remember the rules" } }).turnEnd("0");
      const r = (await run({ agent: "copilot", path: log.write(d.dir) })).result;
      expect((r["models"] as StatsTableShown).cols).toEqual(["model", "threads", "calls_with_usage", "output"]);
      expect((r["threads"] as StatsTableShown).cols).not.toContain("input_total");
      expect(rows(r, "context_sources").map((x) => x["source"])).toEqual(expect.arrayContaining(["prompt", "injected:system", "result:bash", "hook context"]));
      expect(rows(r, "hooks")).toEqual([expect.objectContaining({ event: "preToolUse", runs: 1, context_chars: 18 })]);
    } finally { d.cleanup(); }
  });

  it("copilot VS Code: a part that holds call and result names the tool of its result", async () => {
    const d = tmp();
    try {
      const req = vsRequest({ id: "q1", ts: 0, text: "fix it", parts: [vsMd("done"), vsTool("read_it", "c1", { details: { output: [{ value: "the text of the file" }] } })] });
      const r = (await run({ agent: "copilot", path: writeVsJsonl(vsPaths(d.dir), cid(1), vsLog(cid(1), [req])) })).result;
      expect(rows(r, "context_sources").map((x) => x["source"])).toEqual(expect.arrayContaining(["prompt", "result:read_it"]));
    } finally { d.cleanup(); }
  });

  it("cursor: no results and no tokens are recorded; skills read as files and turn errors are listed", async () => {
    const t = new CursorThread().prompt("do it").assistant([toolPart("Read", { path: "/k/skills/alpha/SKILL.md" })]).turnEnded("error", "Connection lost");
    const s = writeCursorSession(t);
    try {
      const r = (await run({ agent: "cursor", path: s.main })).result;
      expect((r["tools"] as StatsTableShown).cols).not.toContain("result_chars");
      expect(rows(r, "skills")).toEqual([expect.objectContaining({ skill: "alpha", loads: 0, file_reads: 1 })]);
      expect(rows(r, "errors")).toEqual([expect.objectContaining({ error: "turn: Connection lost", count: 1 })]);
      expect(r["models"]).toBeUndefined();
    } finally { s.cleanup(); }
  });
});
