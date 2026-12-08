/**
 * Iteration 10: not-recorded failure fields named with their reason (FR-TRNS-0070, 0073, 0078, 0109), characters as code points
 * (FR-TRNS-0075), the signature path mask (FR-TRNS-0079), the all-method file totals apart (FR-TRNS-0074, 0102) and the skill
 * names paged like the other aggregate lists (FR-TRNS-0063, 0100).
 */
import { describe, expect, it } from "vitest";
import { failureGaps } from "../../../../src/commands/transcript/engine/recorded.js";
import { shapeFacets, shapeStats } from "../../../../src/commands/transcript/engine/overview-stats.js";
import { shapeDiagnostics, FULL_DIAG } from "../../../../src/commands/transcript/engine/diagnostics-shape.js";
import { DIMENSIONS } from "../../../../src/commands/transcript/engine/stats.js";
import { cpLen } from "../../../../src/commands/transcript/engine/measure.js";
import { normalizeError } from "../../../../src/commands/transcript/engine/diag/signatures.js";
import { newBucket } from "../../../../src/commands/transcript/engine/aggregates.js";
import { aggregatesOf } from "../../../../src/commands/transcript/engine/overview-agg.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { cursorTable } from "../../../../src/commands/transcript/tables/cursor.js";
import { copilotVscodeTable } from "../../../../src/commands/transcript/tables/copilot.js";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { diagTable, runDiag } from "./diag-b/helpers.js";

const counts = {
  threads: 1, turns: 1, prompts: 1, injected: 0, modelCalls: 0, toolCalls: 3, emptyInputCalls: 0, failedCalls: 0, failedTurns: 0, fileReads: 4, fileWrites: 1,
  fileEdits: 0, fileDeletes: 0, distinctFiles: 3, webRequests: 0, mcpCalls: 0, skillsLoaded: 0, hookRuns: 0, subagents: 0, tokens: {},
};

describe("failure fields the format does not record are named with a reason (0109)", () => {
  it("failureGaps: every field for a format with no per-call failure; none for a full one", () => {
    expect(Object.keys(failureGaps(cursorTable, 0, 0)!)).toEqual(["failed_calls", "failure_runs", "failure_signatures", "event_refs.failed_call", "facets.failed_tool"]);
    expect(failureGaps(claudeTable, 0, 0)).toBeUndefined();
  });
  it("failureGaps, failures recorded for some tool kinds: runs never; signatures only when no covered call ran; a failed count above 0 is recorded", () => {
    const none = failureGaps(copilotVscodeTable, 0, 0)!;
    expect(Object.keys(none)).toEqual(["failed_calls", "failure_runs", "failure_signatures", "event_refs.failed_call", "facets.failed_tool"]);
    expect(none.failure_signatures).toMatch(/^not recorded: no mcp tool part in the area; .*\(0 in the area, 0 failed\)$/);
    expect(Object.keys(failureGaps(copilotVscodeTable, 2, 0)!)).toEqual(["failed_calls", "failure_runs"]);
    expect(Object.keys(failureGaps(copilotVscodeTable, 2, 1)!)).toEqual(["failure_runs"]);
  });
  it("stats name the left-out failed_calls and failure_runs; the covered calls come from the calls per tool kind", () => {
    const facets = Object.fromEntries(DIMENSIONS.map((d) => [d, new Map<string, number>()]));
    const st = (failedCalls: number, callsByKind?: Record<string, number>) => ({ counts: { ...counts, failedCalls, ...(callsByKind ? { callsByKind } : {}) }, facets }) as never;
    const vs = shapeStats(st(0, { mcp: 1, read: 2 }), copilotVscodeTable);
    expect(vs).not.toHaveProperty("failed_calls");
    expect(vs).not.toHaveProperty("failure_runs");
    expect(vs.not_recorded?.failed_calls).toContain("(1 in the area, 0 failed)");
    expect(Object.keys(vs.not_recorded!)).toEqual(["failed_calls", "failure_runs"]);
    expect(Object.keys(shapeStats(st(0), cursorTable).not_recorded!)).toEqual(["failed_calls", "failure_runs", "facets.failed_tool"]);
    // no covered call in the area: the failed_tool facet is left out and named
    expect(Object.keys(shapeStats(st(0, { read: 2 }), copilotVscodeTable).not_recorded!)).toEqual(["failed_calls", "failure_runs", "facets.failed_tool"]);
    expect(shapeFacets(st(0, { read: 2 }), copilotVscodeTable, 5, (x) => x)).not.toHaveProperty("failed_tool");
    expect(shapeFacets(st(0, { mcp: 1 }), copilotVscodeTable, 5, (x) => x)).toHaveProperty("failed_tool");
    expect(shapeStats(st(0), claudeTable)).not.toHaveProperty("not_recorded");
  });
  const shape = (d: object) => shapeDiagnostics({
    notRecorded: [], failuresPartial: true,
    signatures: { total: 0, distinct: 0, noText: 0, untracked: 0, items: [], turnItems: [], turnDistinct: 0 },
    eventRefs: { failed_call: { count: 0 }, spawn: { count: 0 } }, ...d,
  } as never, { threads: [] } as never, { alias: (x) => x, inArea: () => true }, FULL_DIAG);
  it("diagnostics, partial format with no covered call: no failure list, no failed_call count of 0; both named in not_recorded", () => {
    const out = shape({ failureGaps: failureGaps(copilotVscodeTable, 0, 0), failureCover: { kinds: ["mcp"], calls: 0, failed: 0 } });
    expect(out).not.toHaveProperty("failure_signatures");
    expect(out).not.toHaveProperty("failure_runs");
    expect(Object.keys(out.event_refs!)).toEqual(["spawn"]);
    expect(Object.keys(out.not_recorded!)).toEqual(["failure_runs", "failure_signatures", "event_refs.failed_call"]);
    expect(out.failures_recorded_for).toEqual({ tool_kinds: ["mcp"], calls: 0, failed: 0 });
  });
  it("diagnostics, partial format with a covered call: an empty signature list means none of those calls failed", () => {
    const out = shape({ failureGaps: failureGaps(copilotVscodeTable, 1, 0), failureCover: { kinds: ["mcp"], calls: 1, failed: 0 } });
    expect(out.failure_signatures).toEqual([]);
    expect(out.event_refs?.failed_call).toEqual({ count: 0 });
    expect(Object.keys(out.not_recorded!)).toEqual(["failure_runs"]);
  });
  it("the collector counts the in-area calls of the covered kinds, call layer only", async () => {
    const table = diagTable([], { failureKinds: ["mcp"] });
    table.capabilities.per_call_failures = "recorded";
    const r = await runDiag([{ type: "prompt", text: "p" }, { type: "call", id: "a", tool: "m1", kind: "mcp" }, { type: "call", id: "b", tool: "Read", kind: "read" }], { table });
    expect(r.state.diag?.failureCover).toEqual({ kinds: ["mcp"], calls: 1, failed: 0 });
    expect(r.state.diag?.failureGaps).toHaveProperty("failure_runs");
    expect(r.state.diag?.failureGaps).not.toHaveProperty("failure_signatures");
  });
});

describe("stats: native counts first, all-method totals apart (0074, 0102)", () => {
  it("the mixed file totals sit under all_methods, after file_scopes", () => {
    const out = shapeStats({ counts: { ...counts, fileScopes: { native: { reads: 1 } } as never }, facets: {} } as never, claudeTable);
    expect(out).not.toHaveProperty("file_reads");
    expect(out.all_methods).toEqual({ file_reads: 4, file_writes: 1, file_edits: 0, file_deletes: 0, distinct_files: 3 });
    const keys = Object.keys(out);
    expect(keys.indexOf("file_scopes")).toBeLessThan(keys.indexOf("all_methods"));
  });
});

describe("characters as code points (0075)", () => {
  it("an astral character counts once; a lone surrogate counts as one", () => {
    expect(cpLen("abc")).toBe(3);
    expect(cpLen("a\u{1F600}b\u{1F680}")).toBe(4);
    expect(cpLen("x\uD800")).toBe(2);
    expect(cpLen("\uDC00😀")).toBe(2);
  });
});

describe("signature path mask (0079)", () => {
  it("a rooted path runs to whitespace, a colon or a quote: a trailing comma is part of it", () => {
    expect(normalizeError("isolated in /w/a/b, use it")).toBe("isolated in <path> use it");
    expect(normalizeError("ls: /tmp/a1: No such file")).toBe("ls: <path>: No such file");
    expect(normalizeError("open '/x/y.txt' failed")).toBe("open '<path>' failed");
  });
});

describe("skill names are paged like the other aggregate lists (0063, 0100)", () => {
  it("a limit keeps that many names from the offset; the rest are counted in omitted_items", () => {
    const b = newBucket();
    b.skillsAvailable = { listings: 1, names: new Set(Array.from({ length: 30 }, (_, i) => `s${i}`)) };
    const params = resolveParams({ subcommand: "extract", agent: "claude", path: "/x", top_n: 5, offset: 10 } as never, "extract");
    const out = aggregatesOf(b, { alias: (x) => x, table: claudeTable, params, hooksRecorded: true });
    expect(out.skills_available.names).toEqual(["s10", "s11", "s12", "s13", "s14"]);
    expect(out.omitted_items?.["skills_available.names"]).toBe(15);
    const whole = aggregatesOf(b, { alias: (x) => x, table: claudeTable, params: resolveParams({ subcommand: "extract", agent: "claude", path: "/x" } as never, "extract"), hooksRecorded: true });
    expect(whole.skills_available.names).toHaveLength(30);
  });
});
