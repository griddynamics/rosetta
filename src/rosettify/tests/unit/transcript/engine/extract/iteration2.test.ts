/** Iteration 2 of the real-session loop: help topic, thread paging, default path classes, labels, not recorded vs empty, event refs, probes, dig noise, path syntax. */
import { describe, it, expect } from "vitest";
import { dispatch } from "../../../../../src/shared/dispatch.js";
import { helpToolDef } from "../../../../../src/commands/help/index.js";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import { PATH_CLASSES_TOPIC, transcriptHelpContent } from "../../../../../src/commands/transcript/help-content.js";
import { excludedPaths, normalizePath } from "../../../../../src/commands/transcript/engine/render.js";
import { shapeStats } from "../../../../../src/commands/transcript/engine/overview-stats.js";
import { claudeTable } from "../../../../../src/commands/transcript/tables/claude.js";
import { cursorTable } from "../../../../../src/commands/transcript/tables/cursor.js";
import { copilotVscodeTable } from "../../../../../src/commands/transcript/tables/copilot.js";
import { DEFAULT_PATH_CLASSES } from "../../../../../src/commands/transcript/tables/path-classes.js";
import type { ExtractResult, LookupResult } from "../../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage } from "../../../../fixtures/transcript/claude.js";
import { session } from "../dig-lookup/helpers.js";

const run = async (input: Record<string, unknown>): Promise<{ ok: boolean; result?: ExtractResult; error?: string }> =>
  (await transcriptToolDef.run({ subcommand: "extract", ...input } as never)) as never;

function twoThreads() {
  const main = new Thread().prompt("go").tick(1)
    .assistant("m1", [toolUse("tm", "Agent", { subagent_type: "reviewer", prompt: "p" })], usage(10, 100, 5, 20)).tick(1)
    .result("tm", "started", { toolUseResult: { agentId: "aa11" } }).tick(1)
    .assistant("m2", [toolUse("b1", "Bash", { command: "false" }), toolUse("b2", "Bash", { command: "false" })], usage(5, 50, 0, 10)).tick(1)
    .results([{ id: "b1", content: "Exit code 1", error: true }, { id: "b2", content: "Exit code 1", error: true }]).tick(1)
    .assistant("m3", [toolUse("b3", "Bash", { command: "false" })], usage(5, 50, 0, 10)).tick(1)
    .result("b3", "Exit code 1", {}, true);
  const kid = new Thread(true, "aa11").plain("task").tick(1).assistant("k1", [textBlock("x")], usage(1, 10, 0, 1)).tick(1);
  return session({ main, subs: [{ agentId: "aa11", thread: kid }] });
}

describe("FR-HELP-0002 (amended): help topic schemas", () => {
  it("the default help has no schemas, is small and names the topic; the topic serves the schemas", async () => {
    const d = (await helpToolDef.run({ subcommand: "transcript" })).result as Record<string, unknown>;
    expect(d["schemas"]).toBeUndefined();
    expect(JSON.stringify(d).length).toBeLessThan(15_000);
    expect(JSON.stringify(d["topics"])).toContain("--topic schemas");
    const t = (await helpToolDef.run({ subcommand: "transcript", topic: "schemas" })).result as Record<string, unknown>;
    expect(t).toMatchObject({ name: "transcript", topic: "schemas" });
    expect(Object.keys(t["schemas"] as object)).toContain("ExtractResult");
  });
  it("an unknown topic is an error naming the valid ones", async () => {
    const r = await helpToolDef.run({ subcommand: "transcript", topic: "nope" });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("valid: schemas");
  });
  it("a usage error with help attached stays small", async () => {
    // a usage error that still attaches help (an invalid level); invalid_probe no longer does (FR-TRNS-0124)
    const r = (await dispatch(transcriptToolDef, { subcommand: "dig", agent: "claude", path: "/x", area: "main", level: "summary" })) as { ok: boolean; help?: unknown };
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.help).length).toBeLessThan(15_000);
    expect(JSON.stringify(r.help)).not.toContain("TranscriptExtractInput");
  });
  it("the help gives units, the first-call recipe with thread paging and the default path class table", () => {
    const h = transcriptHelpContent;
    expect(h.field_notes.join(" ")).toMatch(/context_jumps\.increase are in tokens/);
    expect(h.field_notes.join(" ")).toMatch(/no_hook_context[^"]*no hook-injected context/);
    expect(h.first_call.join(" ")).toMatch(/--sections stats,facets,warnings[\s\S]*--area main[\s\S]*diagnostics[\s\S]*--sections threads/);
    expect(PATH_CLASSES_TOPIC.default_path_classes.items).toEqual(DEFAULT_PATH_CLASSES);
  });
});

describe("FR-TRNS-0072 (amended): thread paging", () => {
  it("an area that names threads limits the thread rows to those threads; no area lists all", async () => {
    const s = twoThreads();
    const all = (await run({ agent: "claude", path: s.main, sections: "threads" })).result!;
    expect(all.threads).toHaveLength(2);
    const kid = all.threads!.find((t) => t.id === "aa11")!.alias;
    const paged = (await run({ agent: "claude", path: s.main, sections: "threads", area: `main,${kid}` })).result!;
    expect(paged.threads!.map((t) => t.alias)).toEqual(["main", kid]);
    const one = (await run({ agent: "claude", path: s.main, sections: "threads", area: kid })).result!;
    expect(one.threads!.map((t) => t.alias)).toEqual([kid]);
  });
  it("thread rows omit absent fields (no nulls) and carry the hook_context boolean", async () => {
    const s = twoThreads();
    const rows = (await run({ agent: "claude", path: s.main, sections: "threads" })).result!.threads!;
    expect(JSON.stringify(rows)).not.toContain("null");
    expect(rows[0]).not.toHaveProperty("spawn_ref");
    expect(rows.every((t) => typeof t.hook_context === "boolean")).toBe(true);
  });
  it("sections stats,facets,warnings is accepted and returns those sections only", async () => {
    const s = twoThreads();
    const r = await run({ agent: "claude", path: s.main, sections: "stats,facets,warnings" });
    expect(r.ok).toBe(true);
    expect(Object.keys(r.result!).sort()).toEqual(["facets", "stats", "warnings"]);
    const w = await run({ agent: "claude", path: s.main, sections: "warnings" });
    expect(Object.keys(w.result!)).toEqual(["warnings"]);
  });
});

describe("FR-TRNS-0075 (amended): default path classes", () => {
  it("without path_classes the shipped table applies and the session names it; a given list replaces it", async () => {
    const s = twoThreads();
    const d = (await run({ agent: "claude", path: s.main, sections: "session" })).result!;
    expect(d.session!.path_classes).toEqual({ table: "default", name: "generic-agent-instructions", count: DEFAULT_PATH_CLASSES.length });
    const c = (await run({ agent: "claude", path: s.main, sections: "session", path_classes: [{ pattern: "**/*.ts", class: "code" }] })).result!;
    expect(c.session!.path_classes).toEqual({ table: "caller", count: 1 });
  });
  it("the table is data of instruction classes then the catch-all project class, first match wins", () => {
    expect(DEFAULT_PATH_CLASSES.slice(0, -1).every((x) => x.instruction === true)).toBe(true);
    expect(DEFAULT_PATH_CLASSES[DEFAULT_PATH_CLASSES.length - 1]).toMatchObject({ pattern: "**", class: "project", instruction: false });
    expect(DEFAULT_PATH_CLASSES[0]).toMatchObject({ pattern: "**/SKILL.md", class: "skill" });
  });
});

describe("FR-TRNS-0070: empty versus not recorded", () => {
  const counts = { threads: 1, turns: 1, prompts: 1, injected: 0, modelCalls: 0, toolCalls: 0, failedCalls: 0, failedTurns: 0, fileReads: 0, fileWrites: 0, fileEdits: 0, fileDeletes: 0, distinctFiles: 0, webRequests: 0, mcpCalls: 0, skillsLoaded: 0, hookRuns: 0, subagents: 0, tokens: {}, failureRuns: 0 };
  const state = { counts, facets: {} } as never;
  it("stats.interventions lists every kind the table records with 0 when none happened, and none it does not", () => {
    expect(shapeStats(state, cursorTable).interventions).toEqual({ interrupt: 0, mid_turn_message: 0, user_question: 0 });
    expect(shapeStats(state, claudeTable).interventions).toMatchObject({ interrupt: 0, rejected_call: 0, mid_turn_message: 0 });
  });
  it("failure_runs is left out when the format records failures for some tools only", () => {
    expect(shapeStats(state, copilotVscodeTable)).not.toHaveProperty("failure_runs");
  });
  it("compactions are absent for a format that records none, an empty map for one that does", async () => {
    expect(cursorTable.capabilities.compactions).toBe("not_recorded");
    expect(claudeTable.capabilities.compactions).toBe("recorded");
    const s = twoThreads();
    const r = (await run({ agent: "claude", path: s.main, sections: "diagnostics" })).result!;
    expect(r.diagnostics!.compaction_counts ?? r.diagnostics!.compactions).toEqual({});
  });
});

describe("event refs keep first and last ref when top_n cuts the lists", () => {
  it("failed calls and spawns keep count, first_ref and last_ref at top_n 1", async () => {
    const s = twoThreads();
    const r = (await run({ agent: "claude", path: s.main, sections: "diagnostics", top_n: 1 })).result!;
    const ev = r.diagnostics!.event_refs!;
    expect(ev["failed_call"]!.count).toBe(3);
    expect(ev["failed_call"]!.first_ref).toMatch(/^main:\d+$/);
    expect(ev["failed_call"]!.last_ref).not.toBe(ev["failed_call"]!.first_ref);
    expect(ev["spawn"]).toMatchObject({ count: 1 });
    expect(ev["interrupt"]).toEqual({ count: 0 });
    expect(ev["spawn"]!.first_ref).toBe(ev["spawn"]!.last_ref);
  });
});

describe("FR-TRNS-0098: probe count is entries, not field matches", () => {
  it("an entry with several matching fields counts once", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("t1", "Bash", { command: "echo zebra zebra", description: "zebra" })], usage(1, 10, 0, 1)).tick(1)
      .result("t1", "zebra zebra zebra");
    const s = session({ main });
    const r = (await transcriptToolDef.run({ subcommand: "lookup", agent: "claude", path: s.main, probes: [{ id: "z", pattern: "zebra" }] } as never)).result as LookupResult;
    expect(r.probes![0]).toMatchObject({ id: "z", count: 2 });
  });
});

describe("dig noise and exclude_add path syntax", () => {
  it("the claude truncated list drops the envelope noise keys and keeps content and usage tokens", () => {
    const t = claudeTable.exclude.truncated;
    for (const k of ["sessionId", "version", "userType", "message.stop_sequence", "message.usage.service_tier", "message.content[].caller"]) expect(t).toContain(k);
    expect(t.length).toBeGreaterThanOrEqual(40);
    for (const k of ["message.content", "message.usage", "message.model", "toolUseResult", "cwd"]) expect(t).not.toContain(k);
  });
  it("normalizePath reads `record.` prefix, a leading dot and an index in the help syntax", () => {
    expect(normalizePath("record.x")).toBe("x");
    expect(normalizePath(".a.b[3].c")).toBe("a.b[].c");
    expect(normalizePath("a.b[].c")).toBe("a.b[].c");
  });
  it("exclude_add and exclude_remove accept those spellings", () => {
    const params = { large_words: 100, large_chars: 1000, truncate_words: 100, exclude_add: ["record.x", "a[0].b"], exclude_remove: ["record.sessionId"] };
    const set = excludedPaths({ level: "truncated", table: claudeTable, params });
    expect(set.has("x")).toBe(true);
    expect(set.has("a[].b")).toBe(true);
    expect(set.has("sessionId")).toBe(false);
  });
});
