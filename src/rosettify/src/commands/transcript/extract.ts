/**
 * extract delegate: session overview (FR-TRNS-0056, 0060-0065, 0071, 0072, 0074). Opens the session, runs the
 * engine over it, then lets the budget build the sections asked for (uncut part first, cut steps restored while it fits).
 */
import type { ExtractResult, FileRead } from "./output-types.js";
import type { RunEnvelope } from "../../registry/types.js";
import { ok } from "../../shared/envelope.js";
import type { Dialect, Metric, SwitchName } from "./dialects/types.js";
import { checkAliases, parseArea } from "./engine/area.js";
import { fitToBudget } from "./engine/budget.js";
import { OUTPUT_CEILING } from "./engine/page.js";
import type { AnalyzerState } from "./engine/analysis-types.js";
import type { Census } from "./engine/census/census.js";
import { DIAG_METRICS } from "./engine/diag/index.js";
import { OverviewBuilder, effectiveTable } from "./engine/overview.js";
import { runEngine } from "./engine/run.js";
import { everyThread, reportNotRecorded } from "./engine/stats.js";
import { WarningSink } from "./engine/warnings.js";
import { TranscriptError, notRecordedMessage } from "./errors.js";
import { openSession } from "./session/files.js";
import type { AreaItem, Params } from "./types.js";

const SWITCHES: readonly SwitchName[] = ["include_sqlite", "include_subagent_meta", "include_tool_results", "include_workspace_meta"];

/** Metrics the overview omits from its rows or diagnostics lists when the format does not record them. */
const ROW_METRICS: readonly Metric[] = [
  "tokens", "model", "model_calls", "per_call_input", "per_call_context", "timestamps", "hooks", "per_call_failures",
  "tool_durations", "tool_output_chars", "time_breakdown", "cache_reuse", "assistant_text", "messages", "api_errors", "turn_status",
  ...DIAG_METRICS,
];

/** Values only a switch supplies: reported when the table names that switch (copilot, cursor), never for agents without them. */
const SWITCH_ONLY_METRICS: readonly Metric[] = ["session_name", "summary", "client", "workspace_folder", "context_pct", "tool_results",
  "spawn_depth", "finished", "request_shape", "persisted_output",
];

export interface Overview {
  builder: OverviewBuilder;
  warnings: WarningSink;
  state: AnalyzerState;
  files: FileRead[];
}

/** One analyzed session, ready to be shaped: the common part of extract and stats. `census` builds the collector once the dialect is known. */
export async function openOverview(p: Params, census?: (d: Dialect) => Census): Promise<Overview | RunEnvelope<never>> {
  const s = await openSession(p);
  if (s instanceof TranscriptError) return s.toEnvelope();
  const { resolved, discovered } = s;
  let area: AreaItem[] | undefined;
  if (p.area && p.area.length > 0) {
    const parsed = parseArea(p.area);
    if (parsed instanceof TranscriptError) return parsed.toEnvelope();
    area = parsed;
  }
  const warnings = new WarningSink();
  for (const w of discovered.warnings) warnings.add({ ...w, key: w.message });
  const out = await runEngine({
    dialect: resolved.dialect, session: discovered, params: p, warnings, ...(area ? { area } : {}), ...(census ? { census: census(resolved.dialect) } : {}),
  });
  const aliases = out.state.threads.map((t) => t.alias);
  if (area) {
    const bad = checkAliases(area, new Set(aliases));
    if (bad) return bad.toEnvelope();
    // a range narrows the diagnostics a thread row carries to that range: the row leaves them out, and says so
    const whole = new Set(area.filter((it) => it.from === undefined).map((it) => it.alias));
    const narrowed = [...new Set(area.map((it) => it.alias))].filter((a) => !whole.has(a));
    if (narrowed.length > 0 && (!p.sections || p.sections.length === 0 || p.sections.includes("threads"))) {
      warnings.add({
        code: "anomaly", key: "area_range_thread_fields", threads: narrowed,
        message: `thread rows of ${narrowed.join(", ")} leave out time, output_chars and cache_read_share: the area names a range, and those are counted over the whole thread; name the thread alone (area ${narrowed[0]}) to get them`,
      });
    }
  }
  const table = effectiveTable(resolved.dialect.table, p, discovered.sqlite);
  const gated = SWITCH_ONLY_METRICS.filter((m) => typeof table.capabilities[m] === "object");
  // include_sqlite is left out of the active set on purpose: what it did not supply is still reported, with the real reason
  const sqliteOn = p.include_sqlite === true
    ? new Map([["include_sqlite", discovered.sqlite ? "include_sqlite is on but the database holds no value" : "include_sqlite is on but the database was unavailable (see sqlite_unavailable)"]])
    : undefined;
  reportNotRecorded(table, warnings, aliases, new Set(SWITCHES.filter((n) => n !== "include_sqlite" && p[n] === true)), [...ROW_METRICS, ...gated], sqliteOn);
  // a format that records times, but this session holds none (cursor without <timestamp> tags): start and end are omitted
  if (table.capabilities.timestamps === "recorded" && out.state.start === undefined) {
    warnings.add({ code: "not_recorded", message: notRecordedMessage("timestamps", "the session holds no timestamp"), key: "timestamps", ...everyThread(aliases) });
  }
  const builder = new OverviewBuilder({
    state: out.state, files: out.files, params: p, table, sessionId: resolved.sessionId, dialectId: resolved.dialect.id,
    ...(discovered.sqlite ? { sqlite: discovered.sqlite } : {}), ...(discovered.workspace ? { workspace: discovered.workspace } : {}),
    ...(discovered.header ? { header: discovered.header } : {}), ...(area ? { area } : {}),
  });
  return { builder, warnings, state: out.state, files: out.files };
}

export async function cmdExtract(p: Params): Promise<RunEnvelope<ExtractResult>> {
  const o = await openOverview(p);
  if (!("builder" in o)) return o;
  const { builder, warnings } = o;
  // the budget builds the uncut part and restores cut steps while the result fits (FR-TRNS-0065, 0071)
  // no output is over the ceiling: a larger budget_bytes is lowered to it (FR-TRNS-0100)
  if (p.budget_bytes > OUTPUT_CEILING) warnings.add({ code: "budget_clamped", message: `budget_bytes ${p.budget_bytes} lowered to the output ceiling ${OUTPUT_CEILING}`, key: "budget_clamped" });
  const fit = fitToBudget({ builder, sections: p.sections, budgetBytes: Math.min(p.budget_bytes, OUTPUT_CEILING), warnings: warnings.list(), ...(p.area && p.area.length > 0 ? { area: p.area.join(",") } : {}) });
  return ok(fit.result);
}
