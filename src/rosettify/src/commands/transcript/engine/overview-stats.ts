/** `stats` and `facets` of the extract result (FR-TRNS-0074): shapes the counts, omits what the format does not record (0070). */
import type { FacetItem, TranscriptStats } from "../output-types.js";
import { DIMENSIONS, type Dimension, type StatsState, facetItems, statsAvailability } from "./stats.js";
import type { AgentTable } from "../dialects/types.js";
import { failuresShown } from "./recorded.js";

/**
 * Intervention counts: every kind the table records is listed, 0 when none happened (FR-TRNS-0070);
 * a kind the format does not record is left out. No recorded kind and no event: absent.
 */
function interventionCounts(counts: Record<string, number> | undefined, t: AgentTable): { interventions?: Record<string, number> } {
  const kinds: Array<[string, boolean]> = [
    ["interrupt", t.capabilities.interrupt === "recorded"], ["rejected_call", t.capabilities.rejected_call === "recorded"],
    ["mid_turn_message", t.capabilities.mid_turn_message === "recorded"],
    ["user_question", Object.values(t.callRoles).includes("ask_user")],
  ];
  const out: Record<string, number> = {};
  for (const [k, on] of kinds) if (on) out[k] = 0;
  Object.assign(out, counts);
  return Object.keys(out).length > 0 ? { interventions: out } : {};
}

export function shapeStats(s: StatsState, table: AgentTable): TranscriptStats {
  const c = s.counts;
  const has = statsAvailability(table).stats;
  const opt = <K extends string, V>(k: K, field: string, v: V | undefined): { [P in K]?: V } =>
    (v !== undefined && has(field) ? { [k]: v } : {}) as { [P in K]?: V };
  return {
    threads: c.threads, turns: c.turns, prompts: c.prompts, injected: c.injected,
    ...opt("model_calls", "model_calls", c.modelCalls), tool_calls: c.toolCalls,
    ...opt("failed_calls", "failed_calls", failuresShown(table, c.failedCalls) ? c.failedCalls : undefined), ...opt("failed_turns", "failed_turns", c.failedTurns),
    file_reads: c.fileReads, file_writes: c.fileWrites, file_edits: c.fileEdits, file_deletes: c.fileDeletes,
    distinct_files: c.distinctFiles, web_requests: c.webRequests, mcp_calls: c.mcpCalls, skills_loaded: c.skillsLoaded,
    ...opt("hook_runs", "hook_runs", c.hookRuns), subagents: c.subagents, ...opt("tokens", "tokens", c.tokens),
    ...(c.advisor ? { advisor_tokens: c.advisor } : {}),
    ...opt("wall_s", "wall_s", c.wallS),
    ...(c.activeS !== undefined ? { active_s: c.activeS } : {}), ...(c.waitUserS !== undefined ? { wait_user_s: c.waitUserS } : {}),
    ...opt("tool_output_chars", "tool_output_chars", c.toolOutputChars),
    ...(c.repeatedCalls !== undefined ? { repeated_calls: c.repeatedCalls } : {}),
    // partial per-call failures: failure runs are not recorded either (FR-TRNS-0073)
    ...(table.failureKinds ? {} : opt("failure_runs", "failure_runs", c.failureRuns)),
    ...(c.rewrittenFiles !== undefined ? { rewritten_files: c.rewrittenFiles } : {}),
    ...(c.pollingCalls !== undefined ? { polling_calls: c.pollingCalls } : {}),
    ...(interventionCounts(c.interventions, table)),
    ...(c.ledgerItems !== undefined ? { ledger_items: c.ledgerItems, ledger_completed: c.ledgerCompleted ?? 0, ledger_open_at_end: c.ledgerOpenAtEnd ?? 0 } : {}),
    ...(c.filesCreated !== undefined ? { files_created: c.filesCreated, files_modified: c.filesModified ?? 0, files_deleted: c.filesDeleted ?? 0 } : {}),
  };
}

/** Facets of the recorded dimensions; `thread` values are aliased. */
export function shapeFacets(s: StatsState, table: AgentTable, topN: number, alias: (nativeId: string) => string): Record<string, FacetItem[]> {
  const has = statsAvailability(table).facet;
  const out: Record<string, FacetItem[]> = {};
  for (const d of DIMENSIONS as readonly Dimension[]) {
    if (has(d)) out[d] = facetItems(s.facets[d], topN, d === "thread" ? alias : undefined);
  }
  return out;
}
