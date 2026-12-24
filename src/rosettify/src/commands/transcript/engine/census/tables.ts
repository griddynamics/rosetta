/** The tables of `stats` (FR-TRNS-0130 to 0134): complete rows, most important first; `fit.ts` decides how many are shown. */
import type { TranscriptStats } from "../../output-types.js";
import type { AnalyzerState, ThreadAnalysis } from "../analysis-types.js";
import type { At, Census, ThreadCensus, ToolRow } from "./census.js";
import { comparePos } from "../positions.js";
import type { FieldRow } from "./inventory.js";

export type Cell = string | number | boolean | null;
export interface FullTable { cols: string[]; rows: Cell[][] }

export const STATS_TABLES = [
  "attention", "threads", "roles", "models", "prompts", "tools", "mcp", "shell", "skills", "hooks", "context_sources", "instructions", "context_growth", "context_jumps",
  "cache_rewrites", "waits", "largest_texts", "largest_inputs", "repeats", "shared_texts", "files", "errors", "records", "names_offered", "fields",
] as const;
/** Tables given only when `sections` names them: one row per event, so they are as long as the session. */
export const REQUEST_TABLES = ["timeline", "responses", "token_classes", "agent_prompts", "thread_state"] as const;
export type StatsTable = (typeof STATS_TABLES)[number] | (typeof REQUEST_TABLES)[number];
/** Every section of `stats`: the three objects, then the tables. */
export const STATS_SECTIONS = ["session", "totals", "time", ...STATS_TABLES, ...REQUEST_TABLES] as const;

const sec = (ms: number): number => Math.round(ms / 100) / 10;
const num = (n: number | undefined): number | null => (n === undefined ? null : Math.round(n));
const inputOf = (t: { input?: number; cache_read?: number; cache_write?: number }): number => (t.input ?? 0) + (t.cache_read ?? 0) + (t.cache_write ?? 0);
const totalIn = (t: ThreadAnalysis): number => t.tokens.reduce((n, u) => n + inputOf(u), 0);
/** Input is recorded: a format can give output tokens only (Copilot CLI). */
const hasIn = (t: ThreadAnalysis): boolean => t.tokens.some((u) => u.input !== undefined || u.cache_read !== undefined);
const totalOut = (t: ThreadAnalysis): number => t.tokens.reduce((n, u) => n + (u.output ?? 0), 0);
const by = <T>(f: (x: T) => number) => (a: T, b: T): number => f(b) - f(a);

/** Drops the columns no row fills: a value the format does not record is absent, never 0 (FR-TRNS-0070). */
export function table(cols: string[], rows: Cell[][]): FullTable {
  const keep = cols.map((_, i) => rows.length === 0 || rows.some((r) => r[i] !== null && r[i] !== ""));
  return { cols: cols.filter((_, i) => keep[i]), rows: rows.map((r) => r.filter((_, i) => keep[i])) };
}

function valuesOf(f: FieldRow): string {
  if (f.values && f.values.size > 0) {
    const all = [...f.values].sort((a, b) => b[1] - a[1]).map(([v, n]) => `${v || '""'} (${n})`);
    let s = "";
    for (const [i, v] of all.entries()) {
      if (s.length + v.length > 140) return `${s}, +${all.length - i} more`;
      s += (s ? ", " : "") + v;
    }
    return s;
  }
  if (f.kind === "number") return f.min === f.max ? `number ${f.min}` : `number ${f.min}..${f.max}`;
  return f.kind || "empty";
}

export interface TablesInput {
  census: Census;
  state: AnalyzerState;
  alias: (id: string) => string;
  failuresRecorded: boolean;
  timesRecorded: boolean;
  outputRecorded: boolean;
  /** Threads named by `area`; absent = all. */
  named?: ReadonlySet<string>;
}

const beginOf = (t: ThreadAnalysis, x: ThreadCensus | undefined): number | undefined => (t.isMain ? undefined : x?.use.uses[0]?.ms) ?? (t.start !== undefined ? Date.parse(t.start) : undefined);

export function buildTables(i: TablesInput): Record<StatsTable, FullTable> {
  const { census: c, state } = i;
  const ref = (a: At | undefined): string | null => (a ? `${i.alias(a.thread)}:${a.pos}` : null);
  const fail = (n: number): number | null => (i.failuresRecorded ? n : null);
  const time = (ms: number): number | null => (i.timesRecorded ? sec(ms) : null);
  const threads = state.threads.filter((t) => !i.named || i.named.has(t.alias)).sort((a, b) => Number(b.isMain) - Number(a.isMain) || totalIn(b) - totalIn(a) || b.toolCalls - a.toolCalls);
  const of = (t: ThreadAnalysis): ThreadCensus | undefined => c.threads.get(t.nativeId);
  const start = state.start !== undefined ? Date.parse(state.start) : undefined;
  const byInput = [...threads].sort(by(totalIn));
  const uses = byInput.flatMap((t) => { const x = of(t); return x && x.use.uses.length > 0 ? [{ t, x }] : []; });

  const threadRows = threads.map((t): Cell[] => {
    const x = of(t);
    const u = x?.use.uses ?? [];
    const has = t.tokens.length > 0;
    const begin = beginOf(t, x);
    return [
      t.alias, t.nativeId, t.parent !== undefined ? i.alias(t.parent) : null, t.role ?? t.meta?.agentType ?? null,
      c.titles.get(t.nativeId) ?? t.meta?.description ?? x?.task ?? null, t.models.filter((m) => m !== "unknown").join("+") || null,
      c.briefs.get(t.nativeId) ?? null,
      // a subagent's log can open with older forwarded records: its work starts at its first model call
      begin !== undefined && start !== undefined ? sec(begin - start) : null, begin !== undefined && t.end !== undefined ? sec(Date.parse(t.end) - begin) : null,
      has ? t.modelCalls : null, t.toolCalls, fail(t.failedCalls.count),
      u[0]?.ctx ?? null, u[u.length - 1]?.ctx ?? null, t.peakContext?.tokens ?? null, hasIn(t) ? totalIn(t) : null, has ? totalOut(t) : null,
      x?.wrote.files ?? null, x && c.textsCovered ? x.repeated : null, t.lastText ? `${t.alias}:${t.lastText.pos}` : null,
    ];
  });

  const roles = new Map<string, { n: number; mc: number; calls: number; first: number; inp: number; out: number; models: Set<string> }>();
  for (const t of threads) {
    const k = t.isMain ? "(main thread)" : (t.role ?? t.meta?.agentType ?? "(no role recorded)");
    const r = roles.get(k) ?? roles.set(k, { n: 0, mc: 0, calls: 0, first: 0, inp: 0, out: 0, models: new Set() }).get(k)!;
    r.n += 1; r.mc += t.modelCalls; r.calls += t.toolCalls; r.first += of(t)?.use.uses[0]?.ctx ?? 0; r.inp += totalIn(t); r.out += totalOut(t);
    for (const u of t.tokens) r.models.add(u.model);
  }
  const anyTokens = c.models.size > 0;
  const anyIn = threads.some(hasIn);

  const tools = [...c.tools.values()].sort((a, b) => Number(a.kind.startsWith("item:")) - Number(b.kind.startsWith("item:")) || b.calls - a.calls);
  const servers = new Map<string, { tools: number; row: Pick<ToolRow, "calls" | "failed" | "outChars" | "ms" | "at"> }>();
  for (const t of tools) {
    if (t.server === undefined) continue;
    const s = servers.get(t.server);
    if (!s) servers.set(t.server, { tools: 1, row: { calls: t.calls, failed: t.failed, outChars: t.outChars, ms: t.ms, at: t.at } });
    else { s.tools += 1; s.row.calls += t.calls; s.row.failed += t.failed; s.row.outChars += t.outChars; s.row.ms += t.ms; }
  }

  const all = <T extends { t: ThreadAnalysis }>(list: T[], f: (t: ThreadAnalysis, x: ThreadCensus) => Cell[][]): Cell[][] => list.flatMap((r) => f(r.t, of(r.t)!));
  const rewrites = all(uses, (t, x) => x.use.rewrites.map((r) => [`${t.alias}:${r.pos}`, r.ms !== undefined && start !== undefined ? sec(r.ms - start) : null, r.write, r.read, r.gapS ?? null, r.after ?? null])).sort(by((r) => r[2] as number));
  const jumps = all(uses, (t, x) => x.use.jumps.map((r) => [`${t.alias}:${r.pos}`, r.increase, r.cause !== undefined ? `${t.alias}:${r.cause}` : null, r.label ?? null])).sort(by((r) => r[1] as number));
  const allInput = [...c.fill.values()].reduce((n, f) => n + f.replay, 0);
  const cost = (f: { tokens: number; replay: number }): Cell[] => (anyIn ? [num(f.tokens), num(f.replay), `${Math.round((1000 * f.replay) / (allInput || 1)) / 10}%`] : [null, null, null]);
  const at = (ms: number | undefined): number | null => (ms !== undefined && start !== undefined ? sec(ms - start) : null);
  const end = Math.max(0, ...[...c.threads.values()].map((x) => x.lastMs ?? 0)) || undefined;
  const inOrder = <T extends { ms?: number }>(list: T[]): T[] => (list.every((x) => x.ms !== undefined) ? [...list].sort((a, b) => a.ms! - b.ms!) : list);
  const sg = state.diag?.signatures;
  const sig = sg ? [...sg.items, ...sg.turnItems].sort(by((e) => e.count)) : [];
  const out = (n: number): number | null => (i.outputRecorded ? n : null);

  return {
    attention: table(["what", "count", "size", "first_ref", "see"], attention(i, threads, c)),
    timeline: table(["ref", "at_s", "kind", "what"], inOrder(c.timeline).map((x) => [ref(x), at(x.ms), x.kind, x.what])),
    responses: table(["ref", "at_s", "model", "input", "cache_read", "cache_write", "of_which_1h", "output"],
      inOrder(c.responses).map((x) => [ref(x), at(x.ms), x.model, x.input ?? null, x.cache_read ?? null, x.cache_write ?? null, x.cache_write_1h ?? null, x.output ?? null])),
    token_classes: table(["thread", "model", "from_context", "responses", "input", "cache_read", "cache_write", "of_which_1h", "output"],
      [...c.classes.values()].sort((a, b) => inputOf(b) - inputOf(a)).map((x) => [i.alias(x.thread), x.model, x.from, x.responses, x.input ?? null, x.cache_read ?? null, x.cache_write ?? null, x.cache_write_1h ?? null, x.output ?? null])),
    agent_prompts: table(["ref", "tool", "to", "thread", "chars", "text"], c.sent.map((x) => [
      ref(x), x.tool, x.to.slice(0, 90), x.child !== undefined ? i.alias(x.child) : null, x.text.length, x.text.length > SENT_CHARS ? `${x.text.slice(0, SENT_CHARS)} ...(cut; dig the ref with --level full)` : x.text,
    ])),
    thread_state: table(["thread", "title", "background", "first_input", "first_cache_read", "first_cache_write", "model_s", "tool_s", "wait_subagents_s", "wait_user_s", "wait_parent_s", "last_at_s", "silent_s_at_end", "last_ref", "last_what"], threads.map((t) => {
      const x = of(t);
      return [
        t.alias, c.titles.get(t.nativeId) ?? null, c.background.get(t.nativeId) ?? null, t.firstCall?.input ?? null, t.firstCall?.cache_read ?? null, t.firstCall?.cache_write ?? null,
        t.time?.model_s ?? null, t.time?.tool_s ?? null, t.time?.wait_subagents_s ?? null, t.isMain ? (t.time?.wait_user_s ?? null) : null, t.isMain ? null : (t.time?.wait_parent_s ?? null),
        at(x?.lastMs), x?.lastMs !== undefined && end !== undefined ? sec(end - x.lastMs) : null, x?.lastWhat ? `${t.alias}:${x.lastWhat.pos}` : null, x?.lastWhat?.what ?? null,
      ];
    })),
    threads: table(["thread", "id", "parent", "role", "title", "model", "brief_chars", "start_s", "span_s", "model_calls", "tool_calls", "failed", "context_first", "context_last", "context_peak", "input_total", "output", "file_text_chars", "repeated_chars", "last_text"], threadRows),
    roles: table(["role", "threads", "models", "model_calls", "tool_calls", "context_first_sum", "input_total", "output"],
      [...roles].sort(by(([, r]) => r.inp || r.calls)).map(([k, r]) => [k, r.n, [...r.models].join("+") || null, anyTokens ? r.mc : null, r.calls, anyIn ? r.first : null, anyIn ? r.inp : null, anyTokens ? r.out : null])),
    models: table(["model", "threads", "calls_with_usage", "input", "cache_read", "cache_write", "of_which_1h", "output", "reasoning"],
      [...c.models.values()].sort((a, b) => inputOf(b) - inputOf(a) || b.output - a.output).map((m) => {
        const v = (k: "input" | "cache_read" | "cache_write" | "output" | "reasoning"): number | null => (m.known.has(k) ? m[k] : null);
        return [m.model, m.threads.size, m.calls, v("input"), v("cache_read"), v("cache_write"), m.cache_write_1h || null, v("output"), v("reasoning")];
      })),
    // the main thread's prompts, or those of the threads asked for: a subagent's first prompt is its task
    prompts: table(["ref", "at_s", "chars", "answer_before", "starts_with"], threads.filter((t) => t.isMain || i.named !== undefined).flatMap((t) => (of(t)?.prompts ?? []).map((p): Cell[] => [
      `${t.alias}:${p.pos}`, p.iso !== undefined && start !== undefined ? sec(Date.parse(p.iso) - start) : null, p.chars, p.after !== undefined ? `${t.alias}:${p.after}` : null, p.starts,
    ]))),
    tools: table(["tool", "kind", "calls", "failed", "threads", "input_chars", "result_chars", "time_s", "max_s", "first_ref"],
      tools.map((t) => [t.tool, t.kind, t.calls, fail(t.failed), t.threads.size, t.inChars, out(t.outChars), time(t.ms), time(t.maxMs), ref(t.at)])),
    mcp: table(["server", "tools_used", "calls", "failed", "result_chars", "time_s", "first_ref"],
      [...servers].sort(by(([, s]) => s.row.calls)).map(([k, s]) => [k, s.tools, s.row.calls, fail(s.row.failed), out(s.row.outChars), time(s.row.ms), ref(s.row.at)])),
    shell: table(["command", "calls", "in_calls", "time_s_in_calls", "failed", "result_chars", "time_s", "first_ref"],
      [...c.verbs.values()].sort((a, b) => b.calls - a.calls || b.inCalls - a.inCalls).map((v) => [v.verb.slice(0, 60), v.calls, v.inCalls, time(v.inMs), fail(v.failed), out(v.outChars), time(v.ms), ref(v.at)])),
    skills: table(["skill", "loads", "file_reads", "threads", "chars", "first_ref"],
      [...c.skills.values()].sort((a, b) => b.loads + b.reads - a.loads - a.reads || b.chars - a.chars).map((s) => [s.skill, s.loads, s.reads, s.threads.size, s.chars, ref(s.at)])),
    hooks: table(["event", "name", "command", "runs", "failed", "time_s", "context_chars", "first_ref"],
      [...c.hooks.values()].sort((a, b) => b.runs - a.runs || b.chars - a.chars).map((h) => [h.event, h.name || null, h.command.replace(/\s+/g, " ").slice(-110) || null, h.runs, h.failed, h.ms > 0 ? sec(h.ms) : null, h.chars, ref(h.at)])),
    context_sources: table(["source", "texts", "chars", "repeated_chars", "tokens_est", "input_est", "input_share", "first_ref"],
      [...c.fill.values()].sort((a, b) => b.replay - a.replay || b.chars - a.chars).map((f) => [f.source, f.texts || null, f.chars || null, f.texts ? f.repeated : null, ...cost(f), ref(f.at)])),
    instructions: table(["instruction", "source", "loads", "threads", "chars", "tokens_est", "input_est", "input_share", "first_ref"],
      [...c.instructions.values()].sort((a, b) => b.replay - a.replay || b.chars - a.chars).map((x) => [x.name, x.source, x.loads, x.threads.size, x.chars, ...cost(x), ref(x.at)])),
    context_growth: table(["thread", "timeline", "input_total", "wait_only_calls", "wait_only_input", "compactions"], uses.map(({ t, x }) => {
      const w = x.use.uses.filter((u) => u.calls > 0 && u.waits === u.calls);
      return [t.alias, x.use.timeline(beginOf(t, x)), totalIn(t), w.length, w.reduce((n, u) => n + u.ctx, 0), t.compactions.length];
    })),
    context_jumps: table(["ref", "increase", "largest_text_ref", "largest_text"], jumps),
    cache_rewrites: table(["ref", "at_s", "cache_write", "cache_read", "s_since_previous_call", "previous_call"], rewrites),
    waits: table(["tool", "role", "calls", "blocked_s", "max_s", "timed_out", "result_chars", "first_ref"],
      [...c.waits.values()].sort(by((w) => w.ms || w.calls)).map((w) => [w.tool, w.role, w.calls, time(w.ms), time(w.maxMs), w.timedOut, out(w.outChars), ref(w.at)])),
    largest_texts: table(["ref", "type", "from", "chars", "what"], c.largest.got.sorted().map((l) => [ref(l), l.dir, l.what, l.chars, l.label])),
    largest_inputs: table(["ref", "tool", "chars", "what"], c.largest.wrote.sorted().map((l) => [ref(l), l.what, l.chars, l.label])),
    repeats: table(["times", "chars_each", "first_source", "last_source", "first_ref", "last_ref", "starts_with"],
      c.passages.sort(by((p) => p.chars * (p.times - 1))).map((p) => [p.times, p.chars, p.source, p.lastSource === p.source ? null : p.lastSource, ref({ thread: p.thread, pos: p.first }), ref({ thread: p.thread, pos: p.last }), p.starts])),
    shared_texts: table(["threads", "copies", "chars_each", "source", "first_ref", "starts_with"], c.shared.rows().map((s) => [s.threads, s.copies, s.chars, s.source, ref(s), s.starts])),
    files: table(["path", "calls", "reads", "writes", "threads", "first_ref"],
      [...c.files.values()].sort(by((f) => f.calls)).map((f) => [f.path, f.calls, f.reads, f.writes, f.threads.size, ref(f.at)])),
    errors: table(["error", "count", "threads", "first_call", "first_ref", "last_ref"], sig.map((s) => [s.signature, s.count, s.threads.length, c.failed.get(`${s.firstRef.thread}\0${s.firstRef.pos}`) ?? null, ref(s.firstRef), ref(s.lastRef)])),
    records: table(["type", "subtype", "count", "in_format_table", "first_ref"],
      [...c.inventory.records.values()].sort(by((r) => r.count)).map((r) => [r.type, r.subtype || null, r.count, r.listed ? "yes" : "no", ref(r)])),
    names_offered: table(["list", "records", "names", "names_sample"],
      [...c.inventory.names.values()].sort(by((n) => n.names.size)).map((n) => [n.list, n.records, n.names.size, sample([...n.names])])),
    fields: table(["field", "records", "values"],
      [...c.inventory.fields.values()].sort((a, b) => Number(!a.values) - Number(!b.values) || depth(a) - depth(b) || b.records - a.records).map((f) => [f.field, f.records, valuesOf(f)])),
  };
}

/** Characters of one sent prompt; longer ones are read with dig. */
const SENT_CHARS = 8_000;
/** A pause after which the usual cache lifetime (5 minutes) has passed. */
const PAUSE_S = 300;

/** Subagents that wrote after the last record of the main thread. */
export function lateThreads(threads: readonly ThreadAnalysis[], c: Census): ThreadAnalysis[] {
  const main = threads.find((t) => t.isMain);
  const end = main ? c.threads.get(main.nativeId)?.lastMs : undefined;
  return end === undefined ? [] : threads.filter((t) => !t.isMain && (c.threads.get(t.nativeId)?.lastMs ?? 0) > end + 1000);
}

/** Things that often mean waste or a broken run: heuristics that point at a table, never verdicts (FR-TRNS-0137). */
function attention(i: TablesInput, threads: ThreadAnalysis[], c: Census): Cell[][] {
  const out: Cell[][] = [];
  const uses = threads.flatMap((t) => (c.threads.get(t.nativeId)?.use.uses ?? []).map((u) => ({ t, u })));
  const input = uses.reduce((n, x) => n + x.u.ctx, 0);
  const late = lateThreads(threads, c);
  if (late.length > 0) {
    out.push(["subagents still writing after the main thread's last record (main ended first, or the session is still running)", late.length, null, `${late[0]!.alias}:${late[0]!.lastPos ?? ""}`, "threads"]);
  }
  const waits = uses.filter((x) => x.u.calls > 0 && x.u.waits === x.u.calls);
  const waited = waits.reduce((n, x) => n + x.u.ctx, 0);
  if (waits.length > 0) out.push(["model calls that only waited; size = context they replayed", waits.length, `${waited} tokens, ${Math.round((100 * waited) / input)}% of all input`, `${waits[0]!.t.alias}:${waits[0]!.u.pos}`, "waits, context_growth"]);
  const re = threads.flatMap((t) => (c.threads.get(t.nativeId)?.use.rewrites ?? []).filter((r) => (r.gapS ?? 0) >= PAUSE_S).map((r) => ({ t, r })));
  if (re.length > 0) out.push([`cache rewritten after a pause of ${PAUSE_S} s or more`, re.length, `${re.reduce((n, x) => n + x.r.write, 0)} tokens written again`, `${re[0]!.t.alias}:${re[0]!.r.pos}`, "cache_rewrites"]);
  const p = [...c.passages].sort(by((x) => x.chars * (x.times - 1)))[0];
  const repeated = threads.reduce((n, t) => n + (c.threads.get(t.nativeId)?.repeated ?? 0), 0);
  if (p) out.push(["text a thread got again", c.passages.length, `${repeated} chars`, `${i.alias(p.thread)}:${p.first}`, "repeats"]);
  const files = [...c.files.values()].filter((f) => f.reads > 0 && f.threads.size > 1).sort(by((f) => f.threads.size));
  if (files[0]) out.push(["files read by several threads", files.length, `up to ${files[0].threads.size} threads`, `${i.alias(files[0].at.thread)}:${files[0].at.pos}`, "files, shared_texts"]);
  return out;
}

const depth = (f: FieldRow): number => f.field.split(".").length;
function sample(names: string[]): string {
  let s = "";
  for (const n of names) { if (s.length + n.length > 160) return `${s}, ...`; s += (s ? ", " : "") + n; }
  return s;
}

/** The fields of the extract section `stats` that orient; the same names give the same numbers there. */
const TOTALS = [
  "threads", "subagents", "turns", "prompts", "injected", "model_calls", "tool_calls", "failed_calls", "failed_turns", "tokens", "token_split", "advisor_tokens",
  "web_requests", "mcp_calls", "skills_loaded", "hook_runs", "tool_output_chars", "repeated_calls", "polling_calls", "interventions",
  "files_created", "files_modified", "files_deleted", "not_recorded",
] as const satisfies ReadonlyArray<keyof TranscriptStats>;

export function totalsOf(s: TranscriptStats, i: TablesInput): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of TOTALS) if (s[k] !== undefined) out[k] = s[k];
  if (i.census.textsCovered) {
    const own = [...i.census.threads.values()];
    const offered = i.state.aggregates?.session.skillsAvailable.names?.size;
    if (offered !== undefined) out["skills_offered"] = offered;
    out["written_chars"] = { texts: own.reduce((n, t) => n + t.wrote.texts, 0), call_inputs: own.reduce((n, t) => n + t.wrote.inputs, 0), file_text: own.reduce((n, t) => n + t.wrote.files, 0) };
    out["context_text_chars"] = own.reduce((n, t) => n + t.entered, 0);
    out["repeated_text_chars"] = own.reduce((n, t) => n + t.repeated, 0);
  }
  return out;
}

export function timeOf(i: TablesInput): Record<string, unknown> {
  const { state, alias, named } = i;
  const sum = (list: ThreadAnalysis[]): Record<string, number> | undefined => {
    const out: Record<string, number> = {};
    for (const t of list) for (const [k, v] of Object.entries(t.time ?? {})) if (typeof v === "number") out[k] = Math.round(((out[k] ?? 0) + v) * 10) / 10;
    return Object.keys(out).length > 0 ? out : undefined;
  };
  const threads = state.threads.filter((t) => !named || named.has(t.alias));
  const main = sum(threads.filter((t) => t.isMain));
  const subs = sum(threads.filter((t) => !t.isMain));
  // records forwarded from the parent open a subagent's log: the time before its first model call is not its own
  if (subs) { delete subs["unexplained_s"]; delete subs["active_s"]; }
  const gaps = threads.flatMap((t) => {
    const x = i.census.threads.get(t.nativeId);
    return (x?.gaps ?? []).filter((g) => t.isMain || (comparePos(g.to, x?.use.uses[0]?.pos ?? "0") ?? 1) > 0).map((g) => ({ s: g.s, from: `${alias(t.nativeId)}:${g.from}`, to: `${alias(t.nativeId)}:${g.to}` }));
  }).sort(by((g) => g.s));
  return {
    ...(state.start !== undefined ? { start: state.start } : {}), ...(state.end !== undefined ? { end: state.end } : {}), ...(state.wallS !== undefined ? { wall_s: state.wallS } : {}),
    ...(main ? { main } : {}), ...(subs ? { subagents_sum: subs } : {}), ...(gaps.length > 0 ? { gaps_over_60s: gaps.length, longest_gaps: gaps.slice(0, 5) } : {}),
  };
}
