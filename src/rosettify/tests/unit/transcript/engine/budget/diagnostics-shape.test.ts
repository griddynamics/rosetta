/** shapeDiagnostics on hand-made collector state: aliases, top_n, cut slots, absent lists. FR-TRNS-0075-0079, 0084-0089, 0070. */
import { describe, it, expect } from "vitest";
import { FULL_DIAG, shapeDiagnostics, type DiagDetail } from "../../../../../src/commands/transcript/engine/diagnostics-shape.js";
import type { AnalyzerState } from "../../../../../src/commands/transcript/engine/analysis-types.js";
import type { DiagnosticsState } from "../../../../../src/commands/transcript/engine/diag/index.js";
import type { Ref } from "../../../../../src/commands/transcript/types.js";

const MAIN = "native-main";
const KID = "native-kid";
const alias = (id: string): string => (id === MAIN ? "main" : id === KID ? "s0a0a0a0a" : id);
const r = (thread: string, pos: string): Ref => ({ thread, pos });
const state = (compactions = true): AnalyzerState => ({
  threads: [
    { alias: "main", compactions: compactions ? [{ pos: "9", pre: 100, post: 10 }] : [] },
    { alias: "s0a0a0a0a", compactions: [{ pos: "3" }, { pos: "4" }] },
  ],
} as unknown as AnalyzerState);
const inArea = (): boolean => true;
const NONE: DiagDetail = { timelines: false, spawnRows: false, refs: false, compactions: false };

function diag(over: Partial<DiagnosticsState> = {}): DiagnosticsState {
  return {
    outputChars: { chars: 500, opaque: 0, byTool: {}, classes: [{ class: "instruction", chars: 400, results: 3, top: [{ chars: 300, ref: r(MAIN, "12") }, { chars: 100, ref: r(KID, "7") }], first: r(MAIN, "10"), last: r(KID, "30") }] },
    contextJumps: { total: 5, items: [{ thread: MAIN, pos: "15", increase: 40000, prevPos: "13", cause: r(MAIN, "14"), method: "heuristic" }] },
    cache: { total: 2, drops: [{ thread: MAIN, pos: "20", prevPos: "18", drop: 900, cause: "compaction" }] },
    repetition: {
      repeated: { total: 3, items: [{ tool: "Read", thread: MAIN, count: 4, refs: [r(MAIN, "1"), r(MAIN, "2")], last: r(MAIN, "9") }] },
      failureRuns: { total: 1, items: [{ thread: KID, length: 3, tools: ["Bash"], first: "5", last: "9" }] },
      rewritten: { total: 1, items: [{ path: "src/a.ts", count: 5, refs: [r(MAIN, "3")], last: r(MAIN, "11") }] },
      polling: { total: 1, calls: 6, items: [{ thread: MAIN, count: 6, roles: ["wait"], timeoutsMs: [30000], timedOut: 1, first: "40", last: "55" }] },
    },
    signatures: { total: 9, distinct: 4, noText: 0, untracked: 0, items: [{ signature: "Bash: ENOENT <path>", count: 3, firstRef: r(KID, "6"), lastRef: r(MAIN, "20"), threads: [KID, MAIN] }], turnItems: [], turnDistinct: 0 },
    interventions: { counts: { interrupt: 1 }, total: 1, items: [{ kind: "interrupt", thread: MAIN, turn: 2, pos: "30", method: "format" }] },
    delegation: {
      spawnRows: [{ parent: MAIN, child: KID, pos: "4", promptWords: 12, mode: "fork", firstCall: { input: 5, cache_read: 9 }, rereads: { count: 2, refs: [r(KID, "8")] } }],
      crossThreadReads: { total: 1, items: [{ path: "README.md", threads: [MAIN, KID], reads: 3, refs: [r(MAIN, "1"), r(KID, "2"), r(KID, "3")], last: r(KID, "3") }] },
    },
    ledger: { items: 2, completed: 1, openAtEnd: 1, threads: new Map([[MAIN, { created: 2, completed: 1, openAtEnd: 1, events: 3, timeline: [{ item: "a", status: "completed", ref: r(MAIN, "8") }] }]]) },
    instructions: {
      threads: new Map([[KID, { loads: [{ kind: "skill", name: "x", turn: 1, ref: r(KID, "2"), chars: 90 }], kindCounts: { skill: 1 }, omitted: 4, total: 1, shellReads: 2, duplicates: [{ kind: "skill", name: "x", count: 2, refs: [r(KID, "2"), r(KID, "5")], last: r(KID, "5") }] }]]),
      noHookContext: [KID],
    },
    outcome: { files: [{ path: "src/a.ts", state: "modified", methods: ["native"], ref: r(MAIN, "3") }], omitted: 2, created: 0, modified: 1, deleted: 0, untracked: 0 },
    notRecorded: [],
    ...over,
  } as unknown as DiagnosticsState;
}

const shape = (d: DiagnosticsState | undefined, detail: DiagDetail, s = state()) => shapeDiagnostics(d, s, { alias, inArea }, detail);

describe("diagnostics lists with full detail", () => {
  const out = shape(diag(), FULL_DIAG);
  it("0075: output_by_class lists class, chars and aliased refs of the largest results", () => {
    expect(out.output_by_class).toEqual([{ class: "instruction", chars: 400, first_ref: "main:10", last_ref: "s0a0a0a0a:30", refs: ["main:12", "s0a0a0a0a:7"], omitted: 1 }]);
  });
  it("0076: context jumps carry the call ref, increase, cause and the heuristic label; omitted_items counts the rest", () => {
    expect(out.context_jumps).toEqual([{ ref: "main:15", increase: 40000, prev_ref: "main:13", cause_ref: "main:14", method: "heuristic" }]);
    expect(out.omitted_items!["context_jumps"]).toBe(4);
  });
  it("0078: repeated calls, failure runs, rewrites and polling with aliases and ranges", () => {
    expect(out.repeated_calls).toEqual([{ tool: "Read", thread: "main", count: 4, first_ref: "main:1", last_ref: "main:9", refs: ["main:1", "main:2"], omitted: 2 }]);
    expect(out.failure_runs).toEqual([{ thread: "s0a0a0a0a", length: 3, tools: ["Bash"], first_ref: "s0a0a0a0a:5", last_ref: "s0a0a0a0a:9", refs: "s0a0a0a0a:5-9" }]);
    expect(out.rewritten_files).toEqual([{ path: "src/a.ts", count: 5, first_ref: "main:3", last_ref: "main:11", refs: ["main:3"], omitted: 4 }]);
    expect(out.polling).toEqual([{ thread: "main", count: 6, roles: ["wait"], timeouts_ms: [30000], timed_out: 1, first_ref: "main:40", last_ref: "main:55", refs: "main:40-55" }]);
    expect(out.omitted_items!["repeated_calls"]).toBe(2);
  });
  it("0079: failure signatures with first ref and aliased threads", () => {
    expect(out.failure_signatures).toEqual([{ signature: "Bash: ENOENT <path>", hash: "6063fc12", count: 3, first_ref: "s0a0a0a0a:6", last_ref: "main:20", threads: ["s0a0a0a0a", "main"] }]);
    expect(out.omitted_items!["failure_signatures"]).toBe(3);
  });
  it("0084: interventions with thread, turn, ref and method", () => {
    expect(out.interventions).toEqual([{ kind: "interrupt", thread: "main", turn: 2, ref: "main:30", method: "format" }]);
  });
  it("0085: spawn rows and cross-thread reads", () => {
    expect(out.spawn_rows).toEqual([{ ref: "main:4", child: "s0a0a0a0a", prompt_words: 12, mode: "fork", first_call: { input: 5, cache_read: 9 }, rereads: { count: 2, first_ref: "s0a0a0a0a:8", refs: ["s0a0a0a0a:8"] } }]);
    expect(out.cross_thread_reads).toEqual([{ path: "README.md", threads: ["main", "s0a0a0a0a"], reads: 3, first_ref: "main:1", last_ref: "s0a0a0a0a:3", refs: ["main:1", "s0a0a0a0a:2", "s0a0a0a0a:3"], omitted: 0 }]);
  });
  it("FR-TRNS-0086: ledger per thread with its timeline; a thread with no plan call has none", () => {
    expect(out.ledger).toEqual({ main: { created: 2, completed: 1, open_at_end: 1, timeline: [{ item: "a", status: "completed", ref: "main:8" }] } });
  });
  it("0087: instruction loads, duplicates, omitted loads and threads with no hook context", () => {
    expect(out.instructions).toEqual({
      s0a0a0a0a: {
        duplicates: [{ kind: "skill", name: "x", count: 2, first_ref: "s0a0a0a0a:2", last_ref: "s0a0a0a0a:5", refs: ["s0a0a0a0a:2", "s0a0a0a0a:5"], omitted: 0 }],
        loads_total: 1, load_counts: { skill: 1 }, shell_reads: 2, loads: [{ kind: "skill", name: "x", turn: 1, ref: "s0a0a0a0a:2", chars: 90 }], omitted_loads: 4,
      },
    });
    expect(out.no_hook_context).toEqual(["s0a0a0a0a"]);
  });
  it("FR-TRNS-0088: outcome files with methods and ref, omitted count", () => {
    expect(out.outcome).toEqual({ files: [{ path: "src/a.ts", state: "modified", methods: ["native"], ref: "main:3" }], omitted: 2 });
  });
  it("0089: cache drops with both refs and the cause", () => {
    expect(out.cache_drops).toEqual([{ ref: "main:20", prev_ref: "main:18", drop: 900, cause: "compaction" }]);
  });
  it("0068: compactions listed per thread with aliased refs", () => {
    expect(out.compactions).toEqual({ main: [{ ref: "main:9", pre: 100, post: 10 }], s0a0a0a0a: [{ ref: "s0a0a0a0a:3" }, { ref: "s0a0a0a0a:4" }] });
    expect(out).not.toHaveProperty("compaction_counts");
  });
});

describe("cut slots", () => {
  const out = shape(diag(), NONE);
  it("step 2: timelines become counts", () => {
    expect(out.ledger["main"]).toEqual({ created: 2, completed: 1, open_at_end: 1, events: 3 });
    // one shape whatever the budget: load_counts and duplicates are always there, the timeline is detail on top (FR-TRNS-0087)
    expect(Object.keys(out.instructions["s0a0a0a0a"]!).sort()).toEqual(["duplicates", "load_counts", "loads_total", "shell_reads"]);
    const full = shape(diag(), FULL_DIAG).instructions["s0a0a0a0a"]!;
    expect(full.load_counts).toEqual(out.instructions["s0a0a0a0a"]!.load_counts);
    expect(Object.keys(full).sort()).toEqual(["duplicates", "load_counts", "loads", "loads_total", "omitted_loads", "shell_reads"]);
  });
  it("step 4: spawn rows go", () => expect(out).not.toHaveProperty("spawn_rows"));
  it("step 6: the ref lists go from diagnostics lists (0076, 0087, 0088, 0089 slots); first_ref, last_ref, prev_ref and identity refs stay (0084)", () => {
    expect(out.output_by_class).toEqual([{ class: "instruction", chars: 400, first_ref: "main:10", last_ref: "s0a0a0a0a:30" }]);
    expect(out.context_jumps).toEqual([{ ref: "main:15", increase: 40000, prev_ref: "main:13", cause_ref: "main:14", method: "heuristic" }]);
    expect(out.repeated_calls![0]).toEqual({ tool: "Read", thread: "main", count: 4, first_ref: "main:1", last_ref: "main:9" });
    expect(out.failure_runs![0]).toEqual({ thread: "s0a0a0a0a", length: 3, tools: ["Bash"], first_ref: "s0a0a0a0a:5", last_ref: "s0a0a0a0a:9" });
    expect(out.polling![0]).not.toHaveProperty("refs");
    expect(out.polling![0]).toMatchObject({ first_ref: "main:40", last_ref: "main:55" });
    expect(out.failure_signatures![0]!.first_ref).toBe("s0a0a0a0a:6");
    expect(out.interventions![0]!.ref).toBe("main:30");
    expect(out.outcome.files[0]).toEqual({ path: "src/a.ts", state: "modified", methods: ["native"] });
    expect(out.cache_drops).toEqual([{ ref: "main:20", prev_ref: "main:18", drop: 900, cause: "compaction" }]);
    expect(out.instructions["s0a0a0a0a"]!.duplicates).toEqual([{ kind: "skill", name: "x", count: 2, first_ref: "s0a0a0a0a:2", last_ref: "s0a0a0a0a:5" }]);
  });
  it("step 8: compactions become counts per thread", () => {
    expect(out.compaction_counts).toEqual({ main: 1, s0a0a0a0a: 2 });
    expect(out).not.toHaveProperty("compactions");
  });
});

describe("step 9: list length", () => {
  it("shortens the measure lists and counts the rest in omitted_items; event lists stay whole (0084)", () => {
    const out = shape(diag(), { ...FULL_DIAG, limit: 0 });
    expect(out.repeated_calls).toEqual([]);
    expect(out.context_jumps).toEqual([]);
    expect(out.omitted_items!["repeated_calls"]).toBe(3);
    expect(out.interventions).toHaveLength(1);
    expect(out.failure_runs).toHaveLength(1);
    expect(out.failure_signatures).toHaveLength(1);
    expect(out.polling).toHaveLength(1);
  });
});

describe("lists a format cannot produce (0070)", () => {
  it("are absent when the collector produced no state", () => {
    const out = shape(diag({ outputChars: undefined, contextJumps: undefined, cache: undefined } as Partial<DiagnosticsState>), FULL_DIAG);
    expect(out).not.toHaveProperty("output_by_class");
    expect(out).not.toHaveProperty("context_jumps");
    expect(out).not.toHaveProperty("cache_drops");
  });
  it("interventions are absent when no intervention metric is recorded and none was seen", () => {
    const d = diag({ interventions: { counts: {}, total: 0, items: [] }, notRecorded: ["interrupt", "rejected_call", "mid_turn_message"] });
    expect(shape(d, FULL_DIAG)).not.toHaveProperty("interventions");
    const kept = diag({ interventions: { counts: {}, total: 0, items: [] }, notRecorded: [] });
    expect(shape(kept, FULL_DIAG).interventions).toEqual([]);
  });
  it("a missing state still yields the always-present lists, empty", () => {
    const out = shape(undefined, FULL_DIAG, state(false));
    expect(out.repeated_calls).toEqual([]);
    expect(out.ledger).toEqual({});
    expect(out.outcome).toEqual({ files: [], omitted: 0 });
    expect(out.omitted_items).toBeUndefined();
  });
});
