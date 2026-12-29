/**
 * Aggregate state (FR-TRNS-0063, 0082, 0083): per session and per thread, counts with the first
 * `top_n` refs of each item (cap at collection, AN section 3.7). Native refs; aliases and the
 * top_n item cut are applied when S6a shapes the output. Counts come from facts only (0039).
 */
import type { EntryFacts } from "../dialects/types.js";
import type { Candidate } from "../heuristics/candidates.js";
import type { Artifact, Ref } from "../types.js";
import { countedShellOp, shellSourceOf } from "../heuristics/shell.js";
import { failureOf } from "./failed-op.js";

/** A skill name without its plugin namespace (`rosetta:hitl` = `hitl`): a Skill call and a read of the skill's file name one skill (FR-TRNS-0121). */
export const bareSkill = (name: string): string => name.slice(name.lastIndexOf(":") + 1);

export interface Counted { count: number; refs: Ref[] }
export interface FileItem extends Counted { path: string; op: string; methods: string[]; readChars?: number; shared?: true }
/** `failed` counts per layer; `opFailed` counts an operation once when an item repeats a direct call. */
export interface ToolItem extends Counted { tool: string; layer?: "call" | "item"; failed: number; opFailed: number; kind?: string }
export interface SkillItem extends Counted { name: string; methods: string[] }
export interface RuleItem extends Counted { path: string; methods: string[] }
export interface HookItem extends Counted { event: string; name?: string; runs: number; failed: number; durationMs?: number }
export interface WebItem extends Counted { kind: "url" | "query"; value: string }
export interface McpItem extends Counted { server: string; tool: string; failed: number }
export interface SpawnItem extends Counted { child?: string; type?: string; model?: string; args: Record<string, unknown>; promptWords?: number; mode?: string }
/** A regex-heuristic candidate (FR-TRNS-0080): counted apart, once per entry, never merged into exact counts. */
export interface CandidateItem extends Counted { kind: Candidate["kind"]; value: string; source: Candidate["source"] }
/**
 * File scope (FR-TRNS-0102): the method that found a file operation, except that a format artifact of a tool the table names
 * (Codex parsed_cmd and FileChange items) counts as native. Groups: read; written (write, append, edit, and create except
 * shell-heuristic create, which is mkdir, touch, cp or mv); deleted.
 */
export type FileScope = "native" | "format" | "patch" | "shell";
export type FileGroup = "read" | "written" | "deleted";
export interface ScopedFile extends Counted { scope: FileScope; group: FileGroup; path: string; ops: string[]; threads?: Set<string> }
/** Directory tokens are no written file: `.`, `..` and paths ending in a separator. */
export const isDirToken = (p: string): boolean => p === "." || p === ".." || /[\\/]$/.test(p);
export function scopeOf(a: Artifact, toolRaw: string | undefined, nativeTools: readonly string[] | undefined): FileScope {
  if (a.method === "shell-heuristic") return "shell";
  if (a.method === "format" && toolRaw !== undefined && nativeTools?.includes(toolRaw) === true) return "native";
  return a.method;
}
export function groupOf(op: string | undefined, scope: FileScope, path: string): FileGroup | undefined {
  if (op === "read") return "read";
  if (op === "delete") return "deleted";
  if (op === "write" || op === "append" || op === "edit" || (op === "create" && scope !== "shell")) return isDirToken(path) ? undefined : "written";
  return undefined;
}
/** Distinct candidates kept with refs for the session and for one thread; the distinct rest are counted in `candidatesUntracked`. */
export const MAX_CANDIDATES = 5000;
export const MAX_THREAD_CANDIDATES = 500;
/** Distinct candidates counted past the cap (no refs kept); a count beyond it is a lower bound. */
export const MAX_UNTRACKED = 200_000;
/** Skill listings seen in a scope: how many, and (session scope only) the distinct names across them. A listing is never copied per scope or per thread. */
export interface AvailableSkills { listings: number; names?: Set<string> }

/** The aggregates of one scope (the session or one thread). Lists are Map values in first-seen order. */
export interface AggBucket {
  files: Map<string, FileItem>;
  tools: Map<string, ToolItem>;
  skillsLoaded: Map<string, SkillItem>;
  skillsAvailable: AvailableSkills;
  rules: Map<string, RuleItem>;
  hooks: Map<string, HookItem>;
  web: Map<string, WebItem>;
  mcp: Map<string, McpItem>;
  spawns: SpawnItem[];
  candidates: Map<string, CandidateItem>;
  /** File operations by scope and group (FR-TRNS-0102); key `<scope>\0<group>\0<path>`. */
  scoped: Map<string, ScopedFile>;
  /** Shell file operands per source group (`cat|head|tail`, `sed -n`, `>`, `tee`, `sed -i`, `>>|tee -a`, ...): path to operations (FR-TRNS-0102). */
  shellSources: Map<string, Map<string, number>>;
  /** Distinct candidates past the cap (count only). */
  candidatesUntracked: number;
  candidatesOver?: Set<string>;
  injected: Map<string, number>;
  messages: { sent: number; received: number; peers: Map<string, { sent: number; received: number }> };
  toolOutputChars?: number;
  /** Failed operations, each counted once: an item repeating a direct call shares its operation, an item without one is its own (FR-TRNS-0073). */
  failedOps: number;
}

export const newBucket = (): AggBucket => ({
  files: new Map(), tools: new Map(), skillsLoaded: new Map(), skillsAvailable: { listings: 0 }, rules: new Map(),
  hooks: new Map(), web: new Map(), mcp: new Map(), spawns: [], candidates: new Map(), scoped: new Map(), shellSources: new Map(), candidatesUntracked: 0, injected: new Map(),
  messages: { sent: 0, received: 0, peers: new Map() }, failedOps: 0,
});

export interface AggregateState {
  session: AggBucket;
  threads: Map<string, AggBucket>;
}

const NO_METHODS: string[] = [];

/** Methods of an item: a short list, not a Set (a Set costs several times more per item). */
function addMethod<T extends { methods: string[] }>(it: T, m: string): void {
  // a new array of exact size: a pushed-to array reserves room for 16 more elements, which most items never use
  if (!it.methods.includes(m)) it.methods = it.methods.length === 0 ? [m] : it.methods.concat(m);
}

/** Items of a map, count descending, ties in first-seen order (stable sort). */
export function ranked<T extends Counted>(m: Iterable<T>): T[] {
  return [...m].sort((a, b) => b.count - a.count);
}

interface OpenCall {
  items: ToolItem[];
  mcp: McpItem[];
  spawns: SpawnItem[];
  /** One entry per read artifact: its item in every scope. */
  reads: FileItem[][];
}

const WEB_KINDS = new Set(["websearch", "fetch"]);
const FILE_COUNTED_OPS = new Set(["read", "write", "append", "edit", "delete", "create"]);

export class Aggregator {
  readonly session = newBucket();
  private readonly byThread = new Map<string, AggBucket>();
  private readonly open = new Map<string, OpenCall>();
  private readonly failedOps = new Set<string>();

  constructor(private readonly topN: number, private readonly nativeTools?: readonly string[]) {}

  private bucketOf(thread: string): AggBucket {
    let b = this.byThread.get(thread);
    if (!b) this.byThread.set(thread, (b = newBucket()));
    return b;
  }

  private scopes(thread: string): AggBucket[] {
    return [this.session, this.bucketOf(thread)];
  }

  private touch<T extends Counted>(map: Map<string, T>, key: string, make: () => T, ref: Ref, by = 1): T {
    let it = map.get(key);
    if (!it) map.set(key, (it = make()));
    it.count += by;
    // refs grow by exact-size copies (at most top_n of them): a pushed-to array reserves room for 16 more elements per item
    if (it.refs.length < this.topN) it.refs = it.refs.length === 0 ? [ref] : it.refs.concat(ref);
    return it;
  }

  /** Folds one fact that is in scope (in area, not copied). */
  fact(thread: string, pos: string, f: EntryFacts): void {
    const ref: Ref = { thread, pos };
    const scopes = this.scopes(thread);
    const open: OpenCall = { items: [], mcp: [], spawns: [], reads: [] };
    const c = f.call;
    if (c) {
      const layer = c.tool.layer;
      for (const b of scopes) {
        open.items.push(this.touch(b.tools, `${c.tool.name}\0${layer ?? ""}`, () => ({
          tool: c.tool.name, ...(layer ? { layer } : {}), kind: c.tool.kind, failed: 0, opFailed: 0, count: 0, refs: [],
        }), ref));
        if (c.tool.kind === "mcp") {
          const server = c.tool.ns ?? "unknown";
          open.mcp.push(this.touch(b.mcp, `${server}\0${c.tool.name}`, () => ({
            server, tool: c.tool.name, failed: 0, count: 0, refs: [],
          }), ref));
        }
        if (c.spawn) {
          const row: SpawnItem = {
            count: 1, refs: [ref], args: c.spawn.args,
            ...(c.spawn.type !== undefined ? { type: c.spawn.type } : {}),
            ...(c.spawn.model !== undefined ? { model: c.spawn.model } : {}),
            ...(c.spawn.promptWords !== undefined ? { promptWords: c.spawn.promptWords } : {}),
            ...(c.spawn.mode !== undefined ? { mode: c.spawn.mode } : {}),
          };
          b.spawns.push(row);
          open.spawns.push(row);
        }
      }
    }
    if (f.artifacts) this.artifacts(ref, f.artifacts, scopes, open, c?.tool.kind, c?.tool.raw);
    if (c?.id !== undefined) this.open.set(c.id, open);
    if (f.result) this.result(thread, f, scopes);
    if (f.skill) {
      for (const b of scopes) {
        if (f.skill.state === "loaded" && f.skill.name !== undefined) this.skillLoaded(b, f.skill.name, "native", ref);
        else if (f.skill.state === "available" && f.skill.names) {
          b.skillsAvailable.listings += 1;
          if (b === this.session) {
            const set = (b.skillsAvailable.names ??= new Set<string>());
            for (const n of f.skill.names) set.add(bareSkill(n));
          }
        }
      }
    }
    if (f.rule) for (const b of scopes) this.rule(b, f.rule.path, "native", ref);
    if (f.hook && f.hook.phase !== "start") {
      for (const b of scopes) {
        const h = this.touch(b.hooks, `${f.hook.event}\0${f.hook.name ?? ""}`, () => ({
          event: f.hook!.event, ...(f.hook!.name !== undefined ? { name: f.hook!.name } : {}),
          runs: 0, failed: 0, count: 0, refs: [],
        }), ref);
        h.runs += 1;
        if (f.hook.ok === false) h.failed += 1;
        if (f.hook.duration_ms !== undefined) h.durationMs = (h.durationMs ?? 0) + f.hook.duration_ms;
      }
    }
    if (f.turn && "injected" in f.turn) {
      for (const b of scopes) b.injected.set(f.turn.injected, (b.injected.get(f.turn.injected) ?? 0) + 1);
    }
    if (f.message) {
      for (const b of scopes) {
        const dir = f.message!.dir;
        b.messages[dir] += 1;
        const peer = f.message!.peer;
        if (peer !== undefined) {
          const p = b.messages.peers.get(peer) ?? { sent: 0, received: 0 };
          p[dir] += 1;
          b.messages.peers.set(peer, p);
        }
      }
    }
  }

  /** Regex-heuristic candidates of one entry (already deduped per entry); one count per entry. */
  candidates(thread: string, pos: string, list: readonly Candidate[]): void {
    const ref: Ref = { thread, pos };
    const keys = list.map((c) => `${c.kind}\0${c.source}\0${c.value}`);
    for (const b of this.scopes(thread)) {
      list.forEach((c, i) => {
        const key = keys[i]!;
        if (!b.candidates.has(key) && b.candidates.size >= (b === this.session ? MAX_CANDIDATES : MAX_THREAD_CANDIDATES)) {
          // distinct candidates past the cap are counted once each, without refs
          const over = (b.candidatesOver ??= new Set());
          if (over.size < MAX_UNTRACKED) over.add(key);
          b.candidatesUntracked = over.size;
          return;
        }
        this.touch(b.candidates, key, () => ({ kind: c.kind, value: c.value, source: c.source, count: 0, refs: [] }), ref);
      });
    }
  }

  private skillLoaded(b: AggBucket, raw: string, method: string, ref: Ref): void {
    const name = bareSkill(raw);
    addMethod(this.touch(b.skillsLoaded, name, () => ({ name, methods: NO_METHODS, count: 0, refs: [] }), ref), method);
  }

  private rule(b: AggBucket, path: string, method: string, ref: Ref): void {
    addMethod(this.touch(b.rules, path, () => ({ path, methods: NO_METHODS, count: 0, refs: [] }), ref), method);
  }

  private artifacts(
    ref: Ref, list: readonly Artifact[], scopes: AggBucket[], open: OpenCall, toolKind: string | undefined, toolRaw?: string,
  ): void {
    const shellReads = list.filter((a) => a.kind === "file" && a.op === "read" && a.method === "shell-heuristic").length;
    for (const a of list) {
      const readItems: FileItem[] = [];
      // the shell scope counts only file operands of read verbs and of `>`, tee, `sed -i` (and rm); other shell sources stay in the all-method totals (FR-TRNS-0102)
      const scope = a.kind === "file" && (a.method !== "shell-heuristic" || countedShellOp(a)) ? scopeOf(a, toolRaw, this.nativeTools) : undefined;
      const group = scope !== undefined ? groupOf(a.op, scope, a.value) : undefined;
      for (const b of scopes) {
        if (a.kind === "file") {
          const op = a.op ?? "unspecified";
          const it = this.touch(b.files, `${op}\0${a.value}`, () => ({
            path: a.value, op, methods: NO_METHODS, count: 0, refs: [],
          }), ref, a.n ?? 1);
          if (scope !== undefined && group !== undefined) {
            const sf = this.touch(b.scoped, `${scope}\0${group}\0${a.value}`, () => ({ scope, group, path: a.value, ops: NO_METHODS, count: 0, refs: [] }), ref, a.n ?? 1);
            if (!sf.ops.includes(op)) sf.ops = sf.ops.length === 0 ? [op] : sf.ops.concat(op);
            // the session scope keeps which threads read a file natively (cross-thread reads, FR-TRNS-0085)
            if (b === this.session && group === "read") (sf.threads ??= new Set()).add(ref.thread);
          }
          const src = a.method === "shell-heuristic" ? shellSourceOf(a) : undefined;
          if (src !== undefined) {
            const m = b.shellSources.get(src) ?? b.shellSources.set(src, new Map()).get(src)!;
            m.set(a.value, (m.get(a.value) ?? 0) + 1);
          }
          addMethod(it, a.method);
          if (a.shared || (op === "read" && shellReads > 1)) it.shared = true;
          if (op === "read") readItems.push(it);
        } else if (a.kind === "url" || (a.kind === "query" && toolKind !== undefined && WEB_KINDS.has(toolKind))) {
          const kind = a.kind;
          this.touch(b.web, `${kind}\0${a.value}`, () => ({ kind, value: a.value, count: 0, refs: [] }), ref);
        } else if (a.kind === "skill") this.skillLoaded(b, a.value, a.method, ref);
        else if (a.kind === "rule") this.rule(b, a.value, a.method, ref);
      }
      if (readItems.length > 0) open.reads.push(readItems);
    }
  }

  private result(thread: string, f: EntryFacts, threadScopes: AggBucket[]): void {
    const r = f.result;
    const dupOf = f.call?.dupOf;
    if (!r) return;
    const o = r.callId !== undefined ? this.open.get(r.callId) : undefined;
    if (r.callId !== undefined) this.open.delete(r.callId);
    // item-layer output (Codex items) repeats an operation of the call layer: it is reported on its own (FR-TRNS-0113)
    const itemLayer = f.call?.tool.layer === "item";
    if (r.outputChars !== undefined && !itemLayer) {
      for (const b of threadScopes) b.toolOutputChars = (b.toolOutputChars ?? 0) + r.outputChars;
    }
    if (r.failed && o) {
      for (const t of o.items) t.failed += 1;
      for (const m of o.mcp) m.failed += 1;
    }
    if (failureOf(r) !== undefined) {
      // one count per operation, whatever the layer, with or without an open call (same rule as the thread rows)
      const op = dupOf ?? r.callId;
      const key = op === undefined ? undefined : `${thread}\0${op}`;
      const fresh = key === undefined || !this.failedOps.has(key);
      if (key !== undefined) this.failedOps.add(key);
      if (fresh) for (const b of threadScopes) b.failedOps += 1;
      if (o && fresh) for (const t of (dupOf !== undefined ? this.open.get(dupOf)?.items : undefined) ?? o.items) t.opFailed += 1;
    }
    if (!o) return;
    if (r.spawnLink !== undefined) for (const sp of o.spawns) sp.child = r.spawnLink;
    if (r.outputChars !== undefined && !itemLayer && o.reads.length === 1) {
      for (const it of o.reads[0] as FileItem[]) it.readChars = (it.readChars ?? 0) + r.outputChars;
    }
  }

  state(): AggregateState {
    return { session: this.session, threads: this.byThread };
  }
}

export { FILE_COUNTED_OPS };
