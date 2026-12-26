/**
 * The census of a session (FR-TRNS-0130 to 0134): one pass that counts whatever the records name. A tool, hook, record
 * type, attachment type or field no table lists is counted under its own name. Runs beside the collectors of extract,
 * fed with the same facts (copied history excluded, area applied), plus the raw record.
 */
import { writtenText } from "../../dialects/context-text.js";
import type { Dialect, EntryFacts } from "../../dialects/types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import { bareSkill } from "../aggregates.js";
import type { FactCtx } from "../diag/context.js";
import { failureOf } from "../failed-op.js";
import { shellVerbOf, sleepsInLoop } from "../../dialects/claude-content.js";
import { cpLen } from "../measure.js";
import { ContextUse } from "./context-use.js";
import type { Event, EventList, Kept } from "./events.js";
import { Inventory } from "./inventory.js";
import { type Passage, SharedTexts, ThreadRepeats, headOf } from "./repeats.js";

const KEEP_LARGEST = 200;
const MAX_FILES = 20_000;
const MAX_FAILED = 5_000;
const MIN_GAP_S = 60;
const WRITES = new Set(["write", "append", "edit", "create"]);
/** Characters of a timeline line. */
const LINE = 160;
const LABEL_KEYS = ["description", "file_path", "filePath", "path", "skill", "summary", "title", "task_name", "query", "url", "pattern", "command", "cmd"];
const TITLE_KEYS = ["description", "title", "task_name", "name", "summary", "agent_name", "nickname"];

/** Statements that only set the scene for the command that follows. */
const SETUP = new Set(["cd", "set", "export", "source", ".", "unset", "pushd", "ulimit", "umask", "true"]);

const NOT_VERBS = new Set([...SETUP, "for", "while", "until", "if", "then", "else", "elif", "fi", "do", "done", "case", "esac", "in", "function", "x"]);

/** First command of a shell line that does work: `cd`, `export`, variable assignments and comments before it are skipped. */
export function workVerb(cmd: string): string | undefined {
  const first = allVerbs(cmd)[0];
  if (first !== undefined) return first;
  let last: string | undefined;
  // only the head of the line decides; quoted text with separators can end the scan early, never crash it
  for (const part of cmd.slice(0, 2000).split(/&&|\|\||[;\n]/).slice(0, 12)) {
    if (/^\s*(#|$)/.test(part)) continue;
    const v = shellVerbOf(part);
    if (v === undefined) continue;
    last ??= v;
    if (!SETUP.has(v)) return v;
  }
  return last;
}

/** Every command a shell line runs, first or not: heredoc bodies and quoted text are no commands. */
export function allVerbs(cmd: string): string[] {
  const bare = cmd.slice(0, 20_000).replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?(?:\n\2(?=\s|$)|$)/g, "\n").replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, "x");
  const out = new Set<string>();
  for (const part of bare.split(/&&|\|\||[;\n|&(){}]/)) {
    const v = shellVerbOf(part.replace(/^\s*(?:then|do|else|if|while|until|time|exec|nohup|!)\s+/, ""));
    if (v !== undefined && /^[A-Za-z][\w.+-]*$/.test(v) && !NOT_VERBS.has(v)) out.add(v);
  }
  return [...out];
}

/** The command line of a shell call's input: a string, or an argv whose last element is the line. */
function commandOf(input: Record<string, unknown>): string | undefined {
  const v = input["command"] ?? input["cmd"];
  const line = Array.isArray(v) ? v[v.length - 1] : v;
  return typeof line === "string" ? line : undefined;
}

export interface ModelRow { model: string; threads: Set<string>; calls: number; input: number; cache_read: number; cache_write: number; cache_write_1h: number; output: number; reasoning: number; /** Token classes the format recorded at least once. */ known: Set<string> }
export interface At { thread: string; pos: string }
export interface ToolRow { tool: string; kind: string; server?: string; calls: number; failed: number; threads: Set<string>; inChars: number; outChars: number; ms: number; maxMs: number; at: At }
export interface VerbRow { verb: string; calls: number; /** Calls that run it anywhere in the line, and their whole time. */ inCalls: number; inMs: number; failed: number; outChars: number; ms: number; at: At }
export interface HookRow { event: string; name: string; command: string; runs: number; failed: number; ms: number; chars: number; at: At }
export interface SkillRow { skill: string; loads: number; reads: number; chars: number; threads: Set<string>; at: At }
export interface FillRow { source: string; texts: number; chars: number; repeated: number; tokens: number; replay: number; at?: At }
/** One instruction the agent was given: a skill, a rule file, hook context, an agent definition. */
export interface InstructionRow { name: string; source: string; loads: number; chars: number; tokens: number; replay: number; threads: Set<string>; at: At }
export interface FileRow { path: string; calls: number; reads: number; writes: number; threads: Set<string>; at: At }
export interface WaitRow { tool: string; role: string; calls: number; ms: number; maxMs: number; outChars: number; timedOut: number; at: At }
export interface LargeRow extends At { dir: "result" | "input" | "message"; what: string; chars: number; label: string }

/** One line of the timeline: a prompt, a text of the model, a call or a failed result. */
export interface TimelineRow extends At { ms?: number; kind: "prompt" | "text" | "call" | "error"; what: string }
/** One model response with its token classes. */
export interface ResponseRow extends At { ms?: number; model: string; input?: number; cache_read?: number; cache_write?: number; cache_write_1h?: number; output?: number }
/** Token classes of the responses of one thread and model whose context reaches `from` tokens and no further step. */
export interface ClassRow { thread: string; model: string; from: number; responses: number; input?: number; cache_read?: number; cache_write?: number; cache_write_1h?: number; output?: number }
/** A text one agent sent to another: a spawn prompt or a message. */
export interface SentRow extends At { tool: string; to: string; callId?: string; child?: string; text: string }
/** Tables built only when the call names them: they grow with the session, not with its variety. */
export interface OnRequest {
  timeline?: boolean; responses?: boolean; agent_prompts?: boolean;
  /** List of `lookup --what`. */
  events?: EventList;
  token_classes?: boolean;
  /** Context sizes that split `token_classes`. */
  steps?: readonly number[];
}

export interface GapRow { s: number; from: string; to: string }
export interface PromptRow { pos: string; iso?: string; chars: number; after?: string; starts: string }

export interface ThreadCensus {
  id: string;
  use: ContextUse;
  title?: string;
  task?: string;
  repeated: number;
  entered: number;
  prompts: PromptRow[];
  /** Idle time over MIN_GAP_S, against the latest time seen: a record that carries an older time (a queued message) opens no gap. */
  gaps: GapRow[];
  /** Characters the model wrote where the log shows them: texts and call inputs (thinking is not among them). */
  wrote: { texts: number; inputs: number; /** Inputs of calls that write files (edit tools, patches, shell writes): the size of what the agent built. */ files: number };
  /** Latest time of a record of the thread. */
  lastMs?: number;
  /** Its last call or text. */
  lastWhat?: { pos: string; what: string };
  /** Last assistant text so far: the answer a next prompt reacts to. */
  answer?: string;
  /** Its first words. */
  answerText?: string;
}

interface OpenCall { /** Instruction files the call reads. */ reads?: string; tool: ToolRow; /** Its row of `lookup --what`, completed by the result. */ event?: Kept; wait?: WaitRow; verb?: VerbRow; ran?: VerbRow[]; label: string; ms?: number; pos: string }
interface Live { /** Time of the record being read. */ now?: number; latest?: { ms: number; pos: string }; t: ThreadCensus; repeats: ThreadRepeats; open: Map<string, OpenCall> }

const get = <V>(m: Map<string, V>, k: string, make: () => V): V => {
  let v = m.get(k);
  if (v === undefined) m.set(k, (v = make()));
  return v;
};

function parsed(inputKey: string | undefined): Record<string, unknown> {
  if (inputKey === undefined || !inputKey.startsWith("{")) return {};
  try { return JSON.parse(inputKey) as Record<string, unknown>; } catch { return {}; }
}

const pick = (o: Record<string, unknown>, keys: readonly string[]): string | undefined => {
  for (const k of keys) if (typeof o[k] === "string" && o[k] !== "") return o[k] as string;
  return undefined;
};

/** The longest string of an input: the prompt or message of a spawn, whatever the tool calls it. */
const longest = (input: Record<string, unknown>): string => Object.values(input).filter((v): v is string => typeof v === "string").sort((a, b) => b.length - a.length)[0] ?? "";

/** Keeps the largest rows without holding every call: trimmed when twice the kept number is reached. */
class Largest {
  private rows: LargeRow[] = [];
  add(r: LargeRow): void {
    this.rows.push(r);
    if (this.rows.length >= KEEP_LARGEST * 2) this.rows = this.sorted();
  }
  sorted(): LargeRow[] { return this.rows.sort((a, b) => b.chars - a.chars).slice(0, KEEP_LARGEST); }
}

export class Census {
  readonly models = new Map<string, ModelRow>();
  readonly tools = new Map<string, ToolRow>();
  readonly verbs = new Map<string, VerbRow>();
  readonly hooks = new Map<string, HookRow>();
  readonly skills = new Map<string, SkillRow>();
  readonly fill = new Map<string, FillRow>();
  readonly files = new Map<string, FileRow>();
  readonly instructions = new Map<string, InstructionRow>();
  /** Characters of the prompt a subagent was started with. */
  readonly briefs = new Map<string, number>();
  /** Threads whose spawn call asked for the background. */
  readonly background = new Map<string, boolean>();
  /** Times of the entries at a position the caller named, by thread id and position (aliases are final only at the end). */
  readonly refTimes = new Map<string, number>();
  readonly waits = new Map<string, WaitRow>();
  /** Texts the model got, and call inputs it wrote. */
  readonly largest = { got: new Largest(), wrote: new Largest() };
  readonly shared = new SharedTexts();
  readonly passages: Passage[] = [];
  readonly threads = new Map<string, ThreadCensus>();
  readonly titles = new Map<string, string>();
  /** Label of the failed call by the ref of its result, for the first failure of each error. */
  readonly failed = new Map<string, string>();
  readonly inventory: Inventory;
  /** Threads whose lines were too many to compare all of them. */
  readonly cappedThreads: string[] = [];
  private lastHook?: At & { row: HookRow };
  private readonly spawns = new Map<string, { title: string; brief: number; background?: boolean }>();
  private readonly live = new Map<string, Live>();

  readonly timeline: TimelineRow[] = [];
  readonly responses: ResponseRow[] = [];
  readonly sent: SentRow[] = [];
  readonly classes = new Map<string, ClassRow>();

  constructor(private readonly dialect: Pick<Dialect, "table" | "contextTexts">, private readonly on: OnRequest = {}, private readonly timed: readonly string[] = []) {
    this.inventory = new Inventory(dialect.table);
  }

  get textsCovered(): boolean { return this.dialect.contextTexts !== undefined; }

  private of(thread: string): Live {
    return get(this.live, thread, () => {
      const t: ThreadCensus = { id: thread, use: new ContextUse(), repeated: 0, entered: 0, prompts: [], gaps: [], wrote: { texts: 0, inputs: 0, files: 0 } };
      this.threads.set(thread, t);
      return { t, repeats: new ThreadRepeats(), open: new Map() };
    });
  }

  /** One in-area record, before its facts are folded. */
  record(thread: string, pos: string, facts: readonly EntryFacts[], record: unknown): void {
    this.inventory.record(thread, pos, facts, record);
    const l = this.of(thread);
    if (facts.some((f) => f.assistantText)) this.written = { thread, pos, text: writtenText(record) };
    const time = facts.find((f) => f.time && f.time.approx !== true && f.pos === undefined)?.time;
    const ms = time ? Date.parse(time.iso) : NaN;
    if (!Number.isNaN(ms) && (!l.latest || ms >= l.latest.ms)) {
      if (l.latest && ms - l.latest.ms > MIN_GAP_S * 1000) l.t.gaps.push({ s: Math.round((ms - l.latest.ms) / 100) / 10, from: l.latest.pos, to: pos });
      l.latest = { ms, pos };
      l.t.lastMs = ms;
    }
    l.now = Number.isNaN(ms) ? l.latest?.ms : ms;
    if (l.now !== undefined && this.timed.some((r) => r.endsWith(`:${pos}`))) this.refTimes.set(`${thread}\0${pos}`, l.now);
    if (this.on.events?.wants("record")) {
      const d = (facts[0]?.discriminators ?? []).map((x) => x[1]);
      const type = d.length > 0 ? d : [facts[0]?.type ?? "unknown"];
      this.event(l, { thread, pos }, { kinds: ["record"], names: [type.join("/"), ...type], text: JSON.stringify(record) ?? "" });
    }
    for (const x of this.dialect.contextTexts?.(record, facts) ?? []) {
      const call = x.callId !== undefined ? l.open.get(x.callId) : undefined;
      // a record that holds the call and its result together: the call is among its own facts
      const own = x.callId !== undefined && !call ? facts.find((f) => f.call?.id === x.callId)?.call?.tool.name : undefined;
      const source = x.callId !== undefined ? `result:${call?.tool.tool ?? own ?? "(unknown call)"}` : (x.source ?? sourceOf(facts));
      const chars = cpLen(x.text);
      const { repeated, key } = l.repeats.add(pos, source, x.text);
      this.shared.add(thread, pos, source, x.text, key);
      const row = this.fillRow(source);
      row.texts += 1; row.chars += chars; row.repeated += repeated;
      l.t.entered += chars; l.t.repeated += repeated;
      const part = call ? (call.reads ?? "") : instructionOf(facts);
      l.t.use.enter(source, chars, pos, call?.label ?? source, part);
      if (part !== "") {
        const i = get(this.instructions, `${source}\0${part}`, () => ({ name: part, source, loads: 0, chars: 0, tokens: 0, replay: 0, threads: new Set<string>(), at: { thread, pos } }));
        i.loads += 1; i.chars += chars; i.threads.add(thread);
      }
      if (source === "prompt") {
        const starts = headOf(x.text.replace(/<[^>]{1,60}>/g, " "), 140);
        const iso = facts.find((f) => f.time)?.time?.iso;
        l.t.task ??= starts.slice(0, 90);
        if (this.on.timeline) this.timeline.push({ thread, pos, kind: "prompt", what: headOf(x.text.replace(/<[^>]{1,60}>/g, " "), LINE), ...(Number.isNaN(ms) ? {} : { ms }) });
        l.t.prompts.push({ pos, chars, starts, ...(iso !== undefined ? { iso } : {}), ...(l.t.answer !== undefined ? { after: l.t.answer } : {}) });
      }
      if (this.on.events) {
        const names = [source.replace(/^[a-z]+:/, ""), source];
        const peer = facts.find((f) => f.message?.dir === "received")?.message?.peer;
        const kinds: Event["kinds"] = x.callId !== undefined ? ["result"] : source === "prompt" ? ["prompt"] : facts.some((f) => f.message) ? ["message", "injected"] : ["injected"];
        this.event(l, { thread, pos }, { kinds, names: peer !== undefined ? [peer, ...names] : names, text: x.text, out_chars: chars });
      }
      row.at ??= { thread, pos };
      if (x.callId === undefined && chars >= 1000) this.largest.got.add({ thread, pos, dir: "message", what: source, chars, label: headOf(x.text) });
    }
  }

  /** What the model wrote in the record being read; the fact alone holds only its size. */
  private written?: { thread: string; pos: string; text: string };

  private event(l: Live, at: At, e: Omit<Event, "thread" | "pos">, ms?: number, searched?: string): Kept | undefined {
    const time = ms ?? l.now;
    return this.on.events?.push({ ...at, ...(time !== undefined ? { ms: time } : {}), ...e }, searched);
  }

  private line(c: FactCtx, at: At, kind: TimelineRow["kind"], what: string): void {
    if (this.on.timeline) this.timeline.push({ ...at, kind, what, ...(c.ms !== undefined ? { ms: c.ms } : {}) });
  }

  private fillRow(source: string): FillRow {
    return get(this.fill, source, () => ({ source, texts: 0, chars: 0, repeated: 0, tokens: 0, replay: 0 }));
  }

  /** One fact, paired with its call by the diagnostics registry. Only facts inside the area count. */
  fact(c: FactCtx): void {
    const { f, thread } = c;
    this.title(f);
    if (!c.inArea) return;
    const pos = f.pos ?? c.pos;
    const at = { thread, pos };
    const l = this.of(thread);
    if (f.assistantText) { l.t.wrote.texts += f.assistantText.chars; l.t.answer = pos; 
      const text = this.written?.pos === pos && this.written.thread === thread ? this.written.text : "";
      l.t.lastWhat = { pos, what: headOf(`text: ${text}`) };
      l.t.answerText = headOf(text);
      this.line(c, at, "text", headOf(text, LINE));
      this.event(l, at, { kinds: ["text"], names: ["text"], text, out_chars: f.assistantText.chars }, c.ms);
    }
    if (f.call) this.call(c, l, at);
    else if (f.mc !== undefined) l.t.use.seen(f.mc, c.ms);
    if (f.result) this.result(c, l, at);
    if (f.tokens && c.counted) {
      const k = f.tokens.request ?? f.tokens;
      const name = c.usage?.model ?? "unknown";
      const m = get(this.models, name, () => ({ model: name, threads: new Set<string>(), calls: 0, input: 0, cache_read: 0, cache_write: 0, cache_write_1h: 0, output: 0, reasoning: 0, known: new Set<string>() }));
      m.threads.add(thread); m.calls += 1; m.cache_write_1h += f.tokens.cache_write_1h ?? 0;
      for (const x of ["input", "cache_read", "cache_write", "output", "reasoning"] as const) { const v = f.tokens[x]; if (v !== undefined) { m[x] += v; m.known.add(x); } }
      const t = f.tokens;
      const context = t.context ?? (k.input ?? 0) + (k.cache_read ?? 0) + (k.cache_write ?? 0);
      if (this.on.token_classes) {
        const from = Math.max(0, ...(this.on.steps ?? []).filter((x) => x <= context));
        const r = get(this.classes, `${thread}\0${name}\0${from}`, (): ClassRow => ({ thread, model: name, from, responses: 0 }));
        r.responses += 1;
        for (const x of ["input", "cache_read", "cache_write", "cache_write_1h", "output"] as const) if (t[x] !== undefined) r[x] = (r[x] ?? 0) + t[x];
      }
      this.event(l, at, {
        kinds: ["response"], names: [name], text: "",
        tokens: { input: t.input, cache_read: t.cache_read, cache_write: t.cache_write, cache_write_1h: t.cache_write_1h, output: t.output, context } as NonNullable<Event["tokens"]>,
      }, l.t.use.startOf(t.key));
      if (this.on.responses) {
        const begun = l.t.use.startOf(t.key);
        this.responses.push({
          ...at, model: name, ...(begun !== undefined ? { ms: begun } : {}),
          ...(t.input !== undefined ? { input: t.input } : {}), ...(t.cache_read !== undefined ? { cache_read: t.cache_read } : {}),
          ...(t.cache_write !== undefined ? { cache_write: t.cache_write } : {}), ...(t.cache_write_1h !== undefined ? { cache_write_1h: t.cache_write_1h } : {}), ...(t.output !== undefined ? { output: t.output } : {}),
        });
      }
      const ctx = f.tokens.context ?? (k.input === undefined && k.cache_read === undefined ? undefined : (k.input ?? 0) + (k.cache_read ?? 0) + (k.cache_write ?? 0));
      if (ctx !== undefined) l.t.use.usage(f.tokens.key, pos, { ctx, cacheRead: k.cache_read ?? 0, cacheWrite: k.cache_write ?? 0, out: f.tokens.output ?? 0 });
    }
    if (f.hook && f.hook.phase !== "start") {
      const h = this.hookRow(f.hook.event, f.hook.name ?? "", f.hook.command ?? "", at);
      h.runs += 1;
      this.lastHook = { ...at, row: h };
      if (f.hook.ok === false) h.failed += 1;
      h.ms += f.hook.duration_ms ?? 0;
      this.event(l, at, { kinds: ["hook"], names: [f.hook.name ?? f.hook.event, f.hook.event, f.hook.command ?? ""], text: f.hook.command ?? "", ...(f.hook.duration_ms !== undefined ? { s: f.hook.duration_ms / 1000 } : {}), ...(f.hook.ok === false ? { failed: true as const } : {}) }, c.ms);
    }
    if (f.instruction?.kind === "hook_context") this.hookContext(f.instruction, at);
    if (f.skill?.state === "loaded") {
      const s = this.skillRow(f.skill.name ?? "(unnamed)", at);
      s.loads += 1;
      s.threads.add(thread);
      this.event(l, at, { kinds: ["skill"], names: [s.skill, f.skill.name ?? ""], text: "loaded" }, c.ms);
    }
    if (f.instruction?.kind === "skill") this.skillRow(f.instruction.name ?? "(unnamed)", at).chars += f.instruction.chars;
    if (f.turn && "end" in f.turn && f.turn.end.errorText !== undefined) this.event(l, at, { kinds: ["error"], names: ["turn"], text: f.turn.end.errorText, failed: true }, c.ms);
    if (f.compaction) this.event(l, at, { kinds: ["compaction"], names: ["compaction"], text: `context ${f.compaction.pre ?? "?"} -> ${f.compaction.post ?? "?"} tokens` }, c.ms);
    if (f.intervention) this.event(l, at, { kinds: ["intervention"], names: [f.intervention.kind], text: `found by ${f.intervention.method}` }, c.ms);
    for (const a of f.artifacts ?? []) {
      if (a.kind === "skill" && !/[{}*$]/.test(a.value)) { const s = this.skillRow(a.value, at); s.reads += 1; s.threads.add(thread); this.event(l, at, { kinds: ["skill"], names: [s.skill], text: "skill file read" }, c.ms); }
      if (a.kind === "file" && this.on.events) {
        this.event(l, at, { kinds: ["file"], names: [a.value, a.value.split(/[\\/]/).pop()!, a.op ?? ""], text: `${a.op ?? "used"} by ${f.call?.tool.name ?? "the format"}${a.method === "shell-heuristic" ? " (shell heuristic)" : ""}` }, c.ms);
      }
      if (a.kind !== "file" || a.value === "." || (this.files.size >= MAX_FILES && !this.files.has(a.value))) continue;
      const r = get(this.files, a.value, () => ({ path: a.value, calls: 0, reads: 0, writes: 0, threads: new Set<string>(), at }));
      r.calls += 1;
      if (a.op === "read") r.reads += a.n ?? 1;
      else if (a.op !== undefined && a.op !== "list" && a.op !== "search") r.writes += 1;
      r.threads.add(thread);
    }
  }

  /** Names a subagent by its spawn call, also when that call lies outside the area. */
  private title(f: EntryFacts): void {
    const id = f.call?.id ?? f.result?.callId;
    if (id === undefined) return;
    if (f.call?.tool.kind === "spawn") {
      const input = parsed(f.call.inputKey);
      this.spawns.set(id, { title: headOf(pick(input, TITLE_KEYS) ?? ""), brief: longest(input).length, ...(typeof input["run_in_background"] === "boolean" ? { background: input["run_in_background"] } : {}) });
    }
    const s = f.result?.spawnLink !== undefined ? this.spawns.get(id) : undefined;
    if (!s) return;
    if (s.title !== "") this.titles.set(f.result!.spawnLink!, s.title);
    this.briefs.set(f.result!.spawnLink!, s.brief);
    if (s.background !== undefined) this.background.set(f.result!.spawnLink!, s.background);
  }

  private skillRow(raw: string, at: At): SkillRow {
    const skill = bareSkill(raw);
    return get(this.skills, skill, () => ({ skill, loads: 0, reads: 0, chars: 0, threads: new Set<string>(), at }));
  }

  private hookRow(event: string, name: string, command: string, at: At): HookRow {
    return get(this.hooks, `${event}\0${name}\0${command}`, () => ({ event, name, command, runs: 0, failed: 0, ms: 0, chars: 0, at }));
  }

  /** Injected text goes to the hook of that name; several commands under one name cannot be told apart in the log. */
  private hookContext(i: NonNullable<EntryFacts["instruction"]>, at: At): void {
    const name = i.name ?? "";
    const same = this.lastHook && this.lastHook.thread === at.thread && this.lastHook.pos === at.pos ? this.lastHook.row : undefined;
    const row = name === "" ? same : [...this.hooks.values()].find((h) => h.name === name);
    (row ?? this.hookRow(name.split(":")[0] || "(hook)", name, "", at)).chars += i.chars;
  }

  private call(c: FactCtx, l: Live, at: At): void {
    const call = c.f.call!;
    const { tool } = call;
    const item = tool.layer === "item";
    const input = parsed(call.inputKey);
    const label = headOf(`${tool.name}: ${pick(input, LABEL_KEYS) ?? call.inputKey ?? ""}`);
    const row = get(this.tools, `${tool.layer}\0${tool.name}`, () => ({
      tool: tool.name, kind: item ? `item:${tool.kind}` : tool.kind, ...(tool.kind === "mcp" && tool.ns !== undefined ? { server: tool.ns } : {}),
      calls: 0, failed: 0, threads: new Set<string>(), inChars: 0, outChars: 0, ms: 0, maxMs: 0, at,
    }));
    if (!item) this.line(c, at, "call", headOf(`${tool.name}: ${pick(input, LABEL_KEYS) ?? call.inputKey ?? ""}`, LINE));
    if (this.on.agent_prompts && (tool.kind === "spawn" || tool.kind === "message")) {
      // the longest string of the input is the prompt or message, whatever the tool calls it
      const text = longest(input);
      this.sent.push({ ...at, tool: tool.name, to: call.to ?? pick(input, TITLE_KEYS) ?? "", text, ...(call.id !== undefined ? { callId: call.id } : {}) });
    }
    const inChars = call.inputKey !== undefined ? cpLen(call.inputKey) : 0;
    if (!item) {
      l.t.wrote.inputs += inChars;
      if (tool.kind === "write" || tool.kind === "edit" || c.f.artifacts?.some((a) => a.kind === "file" && WRITES.has(a.op ?? ""))) l.t.wrote.files += inChars;
    }
    row.calls += 1; row.inChars += inChars; row.threads.add(c.thread);
    let verb: VerbRow | undefined;
    const line = tool.kind === "shell" && call.dupOf === undefined ? commandOf(input) : undefined;
    // a loop that sleeps is a wait whatever comes first; the dialect already found it
    const name = line === undefined ? undefined : sleepsInLoop(line) ? "sleep" : workVerb(line);
    if (name !== undefined) {
      verb = this.verbRow(name, at);
      verb.calls += 1;
    }
    const ran = line === undefined ? [] : [...new Set([...(name !== undefined ? [name] : []), ...allVerbs(line)])].map((v) => this.verbRow(v, at));
    for (const v of ran) v.inCalls += 1;
    if (inChars >= 1000 && !item) this.largest.wrote.add({ ...at, dir: "input", what: tool.name, chars: inChars, label });
    const role = c.call?.role ?? (name !== undefined ? this.dialect.table.callRoles[`shell:${name}`] : undefined);
    const waits = (role === "wait" || role === "sleep") && !item ? this.waitRow(tool.name, role, at) : undefined;
    if (waits) waits.calls += 1;
    if (!item) l.t.lastWhat = { pos: at.pos, what: label };
    let event: Kept | undefined;
    if (!item && this.on.events) {
      const kinds: Event["kinds"] = [...(tool.kind === "mcp" ? ["mcp" as const] : []), ...(tool.kind === "spawn" ? ["spawn" as const] : []), ...(tool.kind === "message" ? ["message" as const] : []), ...(waits ? ["wait" as const] : []), "tool"];
      const names = [tool.name, tool.ns, call.to, call.spawn?.type, tool.kind === "spawn" ? pick(input, TITLE_KEYS) : undefined, ...ran.map((v) => v.verb)].filter((x): x is string => x !== undefined);
      const what = pick(input, LABEL_KEYS);
      const long = longest(input);
      event = this.event(l, at, { kinds, names, text: what === undefined ? (call.inputKey ?? "") : long !== what && long !== "" ? `${what} | ${long}` : what, in_chars: inChars }, c.ms, call.inputKey);
    }
    if (call.id !== undefined) {
      const reads = named((c.f.artifacts ?? []).filter((a) => a.kind === "skill" || a.kind === "rule").map((a) => a.value));
      l.open.set(call.id, { tool: row, ...(event ? { event } : {}), ...(reads !== "" ? { reads } : {}), ...(waits ? { wait: waits } : {}), label, pos: at.pos, ...(verb ? { verb } : {}), ...(ran.length > 0 ? { ran } : {}), ...(c.ms !== undefined ? { ms: c.ms } : {}) });
    }
    if (call.mc !== undefined) l.t.use.seen(call.mc, c.ms, { wait: waits !== undefined, label });
  }

  private verbRow(verb: string, at: At): VerbRow {
    return get(this.verbs, verb, () => ({ verb, calls: 0, inCalls: 0, inMs: 0, failed: 0, outChars: 0, ms: 0, at }));
  }

  private waitRow(tool: string, role: string, at: At): WaitRow {
    return get(this.waits, `${tool}\0${role}`, () => ({ tool, role, calls: 0, ms: 0, maxMs: 0, outChars: 0, timedOut: 0, at }));
  }

  private result(c: FactCtx, l: Live, at: At): void {
    const r = c.f.result!;
    const o = r.callId !== undefined ? l.open.get(r.callId) : undefined;
    if (!o) return;
    l.open.delete(r.callId!);
    const chars = r.outputChars ?? 0;
    const failed = failureOf(r) !== undefined || (o.tool.kind.startsWith("item:") && r.failed !== undefined) ? 1 : 0;
    const ms = c.ms !== undefined && o.ms !== undefined && c.ms > o.ms ? c.ms - o.ms : 0;
    for (const x of o.verb ? [o.tool, o.verb] : [o.tool]) { x.outChars += chars; x.failed += failed; x.ms += ms; }
    if (failed && !o.tool.kind.startsWith("item:")) this.line(c, at, "error", headOf(`${o.tool.tool}: ${r.errorText ?? "failed"} | ${o.label}`, LINE));
    for (const v of o.ran ?? []) v.inMs += ms;
    if (o.event) { o.event.out_chars = chars; if (ms > 0) o.event.s = ms / 1000; if (failed) o.event.failed = true; }
    if (failed && !o.tool.kind.startsWith("item:")) this.event(l, at, { kinds: ["error"], names: [o.tool.tool], text: `${r.errorText ?? "failed"} | ${o.label}`, failed: true }, c.ms);
    if (r.spawnLink !== undefined) for (const s of this.sent) if (s.callId === r.callId && s.thread === c.thread) s.child = r.spawnLink;
    if (failed && this.failed.size < MAX_FAILED) this.failed.set(`${at.thread}\0${at.pos}`, o.label);
    o.tool.maxMs = Math.max(o.tool.maxMs, ms);
    if (chars >= 1000 && !o.tool.kind.startsWith("item:")) this.largest.got.add({ ...at, dir: "result", what: o.tool.tool, chars, label: o.label });
    const w = o.wait;
    if (w) {
      w.ms += ms; w.maxMs = Math.max(w.maxMs, ms); w.outChars += chars;
      if (r.timedOut) w.timedOut += 1;
    }
  }

  endThread(t: ThreadAnalysis): void {
    const l = this.live.get(t.nativeId);
    if (!l) return;
    this.live.delete(t.nativeId);
    l.t.use.close();
    for (const [key, tokens] of l.t.use.fill) {
      const row = this.fillRow(key.split("\0")[0]!);
      const i = this.instructions.get(key);
      for (const x of i ? [row, i] : [row]) { x.tokens += tokens; x.replay += l.t.use.replay.get(key) ?? 0; }
    }
    for (const p of l.repeats.passages(t.nativeId)) this.passages.push(p);
    if (l.repeats.capped) this.cappedThreads.push(t.nativeId);
  }
}

/** One name for the instructions a text holds: few by name, many by their number. */
function named(names: string[]): string {
  const all = [...new Set(names)];
  return all.length > 2 ? `${all[0]} + ${all.length - 1} more` : all.join(" + ");
}

const instructionOf = (facts: readonly EntryFacts[]): string => named(facts.flatMap((f) => (f.instruction ? [f.instruction.name ?? f.instruction.kind] : [])));

/** Source of a text that answers no call: what the dialect says the record is. */
function sourceOf(facts: readonly EntryFacts[]): string {
  for (const f of facts) if (f.turn && "injected" in f.turn) return `injected:${f.turn.injected}`;
  if (facts.some((f) => f.role === "prompt")) return "prompt";
  const m = facts.find((f) => f.message);
  return m ? "message:agent" : `${facts[0]?.type ?? "unknown"} record`;
}
