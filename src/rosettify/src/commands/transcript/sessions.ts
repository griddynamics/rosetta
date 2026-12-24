/**
 * stats over several sessions (FR-TRNS-0140): one row per session, and any table of stats with the session in front.
 * Sessions are read one after another; one that cannot be read keeps its row, with the error.
 */
import type { RunEnvelope } from "../../registry/types.js";
import { ok } from "../../shared/envelope.js";
import { fitTables } from "./engine/census/fit.js";
import { asText } from "./engine/census/text.js";
import { type Cell, type FullTable, REQUEST_TABLES, STATS_TABLES, type StatsTable, lateThreads, table } from "./engine/census/tables.js";
import { OUTPUT_CEILING, measure } from "./engine/page.js";
import { TranscriptError } from "./errors.js";
import type { StatsResult, StatsText } from "./output-types.js";
import { type Analyzed, analyze } from "./stats.js";
import { AGENTS, type AgentName, type Params, type Warning } from "./types.js";

/** `codex:/path` names the agent of that session; else it is the agent of the call. */
function target(item: string, agent: AgentName): { agent: AgentName; path: string } {
  const i = item.indexOf(":");
  const a = item.slice(0, i) as AgentName;
  return AGENTS.includes(a) ? { agent: a, path: item.slice(i + 1) } : { agent, path: item };
}

/** Paths without the folder they all share, so rows stay short; full paths when they share none. */
function shorten(paths: readonly string[]): { root: string; names: string[] } {
  const parts = paths.map((p) => p.split("/"));
  let n = 0;
  while (paths.length > 1 && parts.every((x) => x.length > n + 1 && x[n] === parts[0]![n])) n += 1;
  return { root: parts[0]!.slice(0, n).join("/"), names: parts.map((x) => x.slice(n).join("/")) };
}

const COLS = [
  "session", "path", "agent", "error", "models", "start", "wall_s", "wait_user_s", "threads", "late_subagents", "prompts", "model_calls", "tool_calls", "failed", "input", "cache_read", "cache_write", "of_which_1h", "output",
  "context_peak", "wait_only_input", "file_text_chars", "last_text",
];

function sessionRow(n: number, name: string, agent: string, a: Analyzed): Cell[] {
  const s = a.o.builder.stats();
  const threads = [...a.census.threads.values()];
  const uses = threads.flatMap((t) => t.use.uses);
  const main = threads.find((t) => t.id === a.o.state.mainId);
  const peak = Math.max(0, ...a.o.state.threads.map((t) => t.peakContext?.tokens ?? 0));
  const hour = [...a.census.models.values()].reduce((x, m) => x + m.cache_write_1h, 0);
  return [
    n, name, agent, null, a.o.state.models.join("+") || null, a.o.state.start ?? null, s.wall_s ?? null, s.wait_user_s ?? null, s.threads, a.o.state.threads.length > 1 ? lateThreads(a.o.state.threads, a.census).length : null, s.prompts, s.model_calls ?? null, s.tool_calls, s.failed_calls ?? null,
    s.tokens?.input ?? null, s.tokens?.cache_read ?? null, s.tokens?.cache_write ?? null, hour || null, s.tokens?.output ?? null,
    peak || null, uses.length > 0 ? uses.filter((u) => u.calls > 0 && u.waits === u.calls).reduce((x, u) => x + u.ctx, 0) : null,
    threads.reduce((x, t) => x + t.wrote.files, 0), main?.answerText ?? null,
  ];
}

export async function cmdSessions(p: Params): Promise<RunEnvelope<StatsResult | StatsText>> {
  const list = [{ agent: p.agent, path: p.path }, ...(p.also ?? []).map((x) => target(x, p.agent))];
  const { root, names } = shorten(list.map((x) => x.path));
  const want = p.sections && p.sections.length > 0 ? p.sections : ["sessions"];
  const wanted = [...STATS_TABLES, ...REQUEST_TABLES].filter((n) => want.includes(n));
  const objects = want.filter((n) => n === "session" || n === "totals" || n === "time");
  if (objects.length > 0) return new TranscriptError("invalid_parameter", `sections ${objects.join(", ")}: give tables only with sessions; the row of a session holds its totals`).toEnvelope();
  const sessions: Cell[][] = [];
  const merged = new Map<StatsTable, Array<Record<string, Cell>>>();
  const warnings: Warning[] = [];
  for (const [i, t] of list.entries()) {
    const a = await analyze({ ...p, ...t });
    if (!("full" in a)) {
      // the session the caller named first must be readable; a bad one among the others does not lose the rest
      if (list.length === 1) return a;
      sessions.push(COLS.map((c) => (c === "session" ? i + 1 : c === "path" ? names[i]! : c === "agent" ? t.agent : c === "error" ? (a.error ?? "error") : null)));
      continue;
    }
    if (want.includes("sessions")) sessions.push(sessionRow(i + 1, names[i]!, t.agent, a));
    for (const n of wanted) {
      const full = a.full[n];
      const rows = merged.get(n) ?? merged.set(n, []).get(n)!;
      for (const r of full.rows) rows.push({ session: i + 1, ...Object.fromEntries(full.cols.map((c, k) => [c, r[k]!])) });
    }
  }
  const tables: Partial<Record<StatsTable | "sessions", FullTable>> = {};
  if (sessions.length > 0) tables.sessions = table(COLS, sessions);
  for (const [n, rows] of merged) {
    // a session can lack a column another one has
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    tables[n] = { cols, rows: rows.map((r) => cols.map((c) => r[c] ?? null)) };
  }
  const offset = p.offset ?? 0;
  if (offset > 0 && Object.values(tables).every((t) => offset >= t.rows.length)) return new TranscriptError("invalid_parameter", `offset ${offset} is past the last row`).toEnvelope();
  const head = { ...(root !== "" ? { folder: root } : {}) };
  const room = Math.min(p.budget_bytes, OUTPUT_CEILING) - measure(head) - measure(warnings) - 40;
  const out: StatsResult = { ...head, ...fitTables({ tables, room, offset, ...(p.top_n !== undefined ? { cap: p.top_n, exact: true } : {}) }), warnings };
  return ok(p.format === "text" ? { format: "text", text: asText(out) } : out);
}
