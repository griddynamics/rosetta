/**
 * Analyzer (stage S4): folds `EntryFacts` into threads, turns, calls, tokens, timing and gaps.
 * Reads facts only, never raw records (FR-TRNS-0030 as reworded, 0039). Retained state per AN
 * section 3.7: open calls, compact call and model-call tuples, turn events. FR-TRNS-0050, 0061,
 * 0062, 0066, 0068, 0069, 0073.
 */
import { negativeDurationMessage, unlinkedThreadMessage } from "../errors.js";
import type { AgentTable, EntryFacts, RawEntry } from "../dialects/types.js";
import type { TokenClasses } from "../output-types.js";
import type { Artifact, Params, Ref, ThreadInfo, Warnings } from "../types.js";
import type { AnalyzerState, GapAnalysis, ThreadAnalysis } from "./analysis-types.js";
import type { Collectors } from "./collect.js";
import { boundPrompt } from "./prompt-bound.js";
import { checkTypes } from "./type-check.js";
import { MAIN_ALIAS, aliasesFor } from "./threads.js";
import { type ThreadData, newThreadData, summarize } from "./thread-data.js";
import { subtreeTotals } from "./diag/delegation.js";
import { callRoleOf } from "./diag/roles.js";
import { failureOf } from "./failed-op.js";
import { CLASSES, type CallRec, type McRec, addClasses, segAt, turnIndexer } from "./turns.js";

export interface AnalyzerOptions {
  params: Params;
  table: AgentTable;
  warnings: Warnings;
  mainId: string;
  threads: readonly ThreadInfo[];
  /** Counting collectors (full profile). Without them only the analysis runs. */
  collectors?: (alias: (nativeId: string) => string) => Collectors;
  /** False (search profile): copies are decided by the caller, nothing else is analyzed. */
  core?: boolean;
}

const ms = (iso: string): number | undefined => {
  const n = Date.parse(iso);
  return Number.isNaN(n) ? undefined : n;
};

export class Analyzer {
  private readonly data = new Map<string, ThreadData>();
  private readonly done: ThreadAnalysis[] = [];
  private readonly links = new Map<string, { parent: string; ref: Ref | null; type?: string }>();
  /** Spawn calls by call id, for threads linked through their sidecar `toolUseId` (FR-TRNS-0050). */
  private readonly spawnCalls = new Map<string, Ref & { type?: string }>();
  private readonly infos: Map<string, ThreadInfo>;
  private readonly allIds: Set<string>;
  private aliases = new Map<string, string>();
  private readonly models = new Set<string>();
  private readonly versions = new Set<string>();
  private cwd?: string;
  private repository?: string;
  private branch?: string;
  private minMs?: number; private minIso?: string; private maxMs?: number; private maxIso?: string;
  private offset?: string;
  private approx = false;
  private readonly col?: Collectors;
  private copiedRecords = 0;
  /** Inter-agent message records by author agent path: the author sent them, wherever the record sits (FR-TRNS-0061, 0085). */
  private readonly authored = new Map<string, number>();
  private readonly agentPaths = new Map<string, string>();
  /** Time of the entry being folded, for its facts that carry none (non-deferred facts only). */
  private entryMs?: number;
  /** True while a deferred fact is folded (it is not at the thread's current place). */
  private inDeferred = false;

  constructor(private readonly o: AnalyzerOptions) {
    this.col = o.collectors?.((id) => this.alias(id));
    this.infos = new Map(o.threads.map((t) => [t.nativeId, t]));
    this.allIds = new Set(this.infos.keys());
    this.relabel();
  }

  alias(id: string): string {
    return id === this.o.mainId ? MAIN_ALIAS : (this.aliases.get(id) ?? aliasesFor([id]).get(id) as string);
  }

  private relabel(): void {
    this.aliases = aliasesFor([...this.allIds].filter((x) => x !== this.o.mainId));
  }

  threadIds(): string[] {
    return [...this.data.keys()];
  }

  private thread(id: string): ThreadData {
    let t = this.data.get(id);
    if (!t) {
      t = newThreadData(id, this.infos.get(id)?.role, this.infos.get(id)?.meta);
      this.data.set(id, t);
      if (!this.allIds.has(id) && id !== this.o.mainId) {
        this.allIds.add(id);
        this.relabel();
      }
    }
    return t;
  }

  /** One record's facts. `entryThread` owns the entry-level bookkeeping. */
  entry(e: RawEntry, entryThread: string, input: readonly EntryFacts[], copy = false): void {
    let facts = input;
    // every record is type-checked: copied history and the search profile (no analysis) included (FR-TRNS-0037)
    checkTypes(this.o.table, this.o.warnings, this.alias(entryThread), e, input);
    if (this.o.core === false) return;
    const et = this.thread(entryThread);
    if (copy) {
      // a copy is addressable (its ref range) but counts nowhere (FR-TRNS-0051)
      et.copied += 1;
      this.copiedRecords += 1;
      et.firstPos ??= e.pos;
      et.lastPos = e.pos;
      return;
    }
    facts = this.once(et, facts);
    this.col?.entry(entryThread, e.pos, facts, e.record);
    let gapDone = false;
    const timed = facts.find((x) => x.time && x.time.approx !== true && x.pos === undefined);
    this.entryMs = timed?.time ? ms(timed.time.iso) : undefined;
    for (const f of facts) {
      const t = f.thread !== undefined ? this.thread(f.thread) : et;
      this.fact(t, f, e.pos, !gapDone && f.pos === undefined);
      if (f.time && f.pos === undefined) gapDone = true;
    }
    et.firstPos ??= e.pos;
    et.lastPos = e.pos;
    et.ev.lastPosBySeg[et.seg] = e.pos;
    this.entryMs = undefined;
  }

  /**
   * The facts as counted: an item-layer call that repeats a direct call (`call.dupOf`) keeps only the artifacts the
   * direct call did not have, so one operation counts once; both stay listed to the sinks (FR-TRNS-0080).
   */
  private once(t: ThreadData, facts: readonly EntryFacts[]): readonly EntryFacts[] {
    const same = (a: Artifact, b: { kind: string; op: string; value: string }): boolean =>
      a.kind === b.kind && (a.op ?? "") === b.op && (a.value === b.value || a.value.endsWith(`/${b.value}`) || b.value.endsWith(`/${a.value}`));
    let out: EntryFacts[] | undefined;
    facts.forEach((f, i) => {
      const c = f.call;
      if (c?.id !== undefined && c.dupOf === undefined && f.artifacts?.length) {
        t.callFiles.set(c.id, f.artifacts.map((a) => ({ kind: a.kind, op: a.op ?? "", value: a.value })));
      }
      const have = c?.dupOf !== undefined ? t.callFiles.get(c.dupOf) : undefined;
      if (have && f.artifacts) {
        out ??= facts.slice();
        out[i] = { ...f, artifacts: f.artifacts.filter((a) => !have.some((b) => same(a, b))) };
      }
    });
    return out ?? facts;
  }

  /** Deferred facts of a thread (`Dialect.endThread`); they carry no entry. */
  deferred(id: string, facts: readonly EntryFacts[]): void {
    if (this.o.core === false) return;
    const t = this.thread(id);
    for (const f of facts) {
      this.fact(t, f, f.pos ?? t.lastPos ?? "", false);
      this.col?.fact(f.thread ?? id, f.pos ?? t.lastPos ?? "", f);
    }
  }

  private fact(t: ThreadData, f: EntryFacts, entryPos: string, gaps: boolean): void {
    if (f.pos === undefined) {
      t.ev.firstPosBySeg[t.seg] ??= entryPos;
      this.factIn(t, f, entryPos, gaps);
      return;
    }
    const saved = t.seg;
    t.seg = segAt(t.ev, t.seg, f.pos);
    this.factIn(t, f, entryPos, gaps);
    t.seg = saved;
  }

  private factIn(t: ThreadData, f: EntryFacts, entryPos: string, gaps: boolean): void {
    const pos = f.pos ?? entryPos;
    const time = f.time ? ms(f.time.iso) : undefined;
    const gapsBefore = t.gaps.length;
    this.inDeferred = f.pos !== undefined;
    if (!this.inDeferred && f.role === "prompt") t.prompts.push({ pos, ...(time !== undefined ? { ms: time } : {}) });
    if (!this.inDeferred) {
      if (f.turn && "start" in f.turn) t.cause = undefined;
      else if (f.result || (f.turn && "injected" in f.turn) || f.role === "injected") t.cause = pos;
    }
    if (f.time) this.noteTime(t, f.time.iso, time, f.time.approx === true, f.time.offset, pos, gaps);
    if (f.session) this.session(t, f.session);
    if (f.turn) this.turn(t, f, pos, time);
    if (f.call) this.call(t, f, pos, time);
    if (f.result) this.result(t, f, pos, time);
    const usage = f.tokens ? this.tokens(t, f, pos) : undefined;
    const counted = usage !== undefined;
    const opens = f.mc ?? f.call?.mc;
    if (!f.tokens && opens !== undefined) this.mc(t, opens);
    if (f.apiError) t.apiErrors += 1;
    if (f.userRecord) t.userRecords = (t.userRecords ?? 0) + 1;
    if (f.message) {
      f.message.dir === "sent" ? (t.sent += 1) : (t.received += 1);
      if (f.message.author !== undefined) this.authored.set(f.message.author, (this.authored.get(f.message.author) ?? 0) + 1);
    }
    if (f.compaction) {
      t.compactions.push({
        pos, ...(f.compaction.pre !== undefined ? { pre: f.compaction.pre } : {}),
        ...(f.compaction.post !== undefined ? { post: f.compaction.post } : {}),
        ...(f.compaction.window !== undefined ? { window: f.compaction.window } : {}),
      });
    }
    const exact = f.time ? (f.time.approx === true ? undefined : time) : f.pos === undefined ? this.entryMs : undefined;
    this.col?.diag.fact({
      thread: t.id, pos, seg: t.seg, f, deferred: f.pos !== undefined, counted, ...(usage ? { usage } : {}),
      ...(f.tokens && t.ev.mcs.get(f.tokens.key)?.cause !== undefined ? { cause: t.ev.mcs.get(f.tokens.key)?.cause as string } : {}),
      ...(exact !== undefined ? { ms: exact } : {}),
      ...(t.gaps.length > gapsBefore ? { gap: t.gaps[t.gaps.length - 1] as GapAnalysis } : {}),
    });
  }

  private noteTime(t: ThreadData, iso: string, n: number | undefined, approx: boolean, off: string | undefined, pos: string, gaps: boolean): void {
    if (approx) this.approx = true;
    if (off !== undefined) this.offset ??= off;
    if (n === undefined) return;
    if (t.minMs === undefined || n < t.minMs) { t.minMs = n; t.minIso = iso; }
    if (t.maxMs === undefined || n > t.maxMs) { t.maxMs = n; t.maxIso = iso; }
    if (this.minMs === undefined || n < this.minMs) { this.minMs = n; this.minIso = iso; }
    if (this.maxMs === undefined || n > this.maxMs) { this.maxMs = n; this.maxIso = iso; }
    if (!gaps || approx) return;
    // gaps follow file order, not time order (FR-TRNS-0069)
    if (t.prev && n - t.prev.ms > this.o.params.gap_seconds * 1000) {
      t.gaps.push({ s: Math.round((n - t.prev.ms) / 100) / 10, from: t.prev.pos, to: pos });
    }
    // the longest step by exact ms (first on ties), and the steps that go back in time (FR-TRNS-0069)
    if (t.prev && n - t.prev.ms > (t.longestStep?.ms ?? 0)) t.longestStep = { ms: n - t.prev.ms, from: t.prev.pos, to: pos };
    if (t.prev && n < t.prev.ms) t.backwardSteps = (t.backwardSteps ?? 0) + 1;
    t.prev = { ms: n, pos };
  }

  private session(t: ThreadData, s: NonNullable<EntryFacts["session"]>): void {
    if (s.cwd !== undefined) this.cwd ??= s.cwd;
    if (s.repository !== undefined) this.repository ??= s.repository;
    if (s.branch !== undefined) this.branch ??= s.branch;
    if (s.version !== undefined) this.versions.add(s.version);
    if (s.model !== undefined) { this.models.add(s.model); t.models.add(s.model); t.curModel = s.model; }
    if (s.effort !== undefined) t.effort ??= s.effort;
    if (s.role !== undefined) t.role ??= s.role;
    if (s.agentPath !== undefined) t.agentPath ??= s.agentPath;
    if (s.created !== undefined) t.created ??= s.created;
  }

  private turn(t: ThreadData, f: EntryFacts, pos: string, time: number | undefined): void {
    const x = f.turn;
    if (!x) return;
    if ("start" in x) {
      t.seg += 1;
      t.ev.starts.push({
        seg: t.seg, pos, prompt: x.start.prompt === undefined ? undefined : boundPrompt(x.start.prompt, this.o.table, this.o.params), fallback: x.start.fallback === true,
        ...(x.start.origin !== undefined ? { origin: x.start.origin } : {}),
        ...(x.start.key !== undefined ? { key: x.start.key } : {}),
        ...(f.time ? { time: f.time.iso } : {}), ...(time !== undefined ? { ms: time } : {}),
      });
      t.ev.lastPosBySeg[t.seg] = pos;
      t.ev.firstPosBySeg[t.seg] = pos;
    } else if ("injected" in x) {
      t.ev.injs.push({ seg: t.seg, label: x.injected });
    } else {
      t.ev.ends.push({
        seg: t.seg, ...(x.end.key !== undefined ? { key: x.end.key } : {}),
        ...(x.end.status !== undefined ? { status: x.end.status } : {}),
        ...(x.end.duration_ms !== undefined ? { durationMs: x.end.duration_ms } : {}),
        ...(time !== undefined ? { ms: time } : {}),
      });
    }
  }

  private call(t: ThreadData, f: EntryFacts, pos: string, time: number | undefined): void {
    const c = f.call;
    if (!c) return;
    const layer = c.tool.layer ?? "call";
    const role = callRoleOf(this.o.table, c);
    const rec: CallRec = {
      seg: t.seg, phase: t.prompts.length, tool: c.tool.name, pos, layer, failed: false, ...(c.mc !== undefined ? { mc: c.mc } : {}),
      ...(role ? { role } : {}),
    };
    t.ev.calls.push(rec);
    t.layerCalls[layer] += 1;
    if (c.id !== undefined) t.open.set(c.id, { call: rec, pos, ...(time !== undefined ? { ms: time } : {}) });
    if (c.spawn && c.id !== undefined) this.spawnCalls.set(c.id, { thread: t.id, pos, ...(c.spawn.type !== undefined ? { type: c.spawn.type } : {}) });
    if (c.mc !== undefined) {
      const m = this.mc(t, c.mc);
      m.calls += 1;
    }
  }

  private result(t: ThreadData, f: EntryFacts, pos: string, time: number | undefined): void {
    const r = f.result;
    if (!r) return;
    const open = r.callId !== undefined ? t.open.get(r.callId) : undefined;
    if (r.callId !== undefined) { t.open.delete(r.callId); t.callFiles.delete(r.callId); }
    if (open && open.ms !== undefined && time !== undefined) {
      if (time >= open.ms) open.call.ms = time - open.ms;
      else {
        this.o.warnings.add({
          code: "anomaly", message: negativeDurationMessage(), key: "negative_duration",
          first_ref: `${this.alias(t.id)}:${pos}`, count: 1,
        });
      }
    }
    if (r.failed) {
      const layer = open?.call.layer ?? "call";
      if (open) open.call.failed = true;
      t.layerFailed[layer] += 1;
    }
    const method = failureOf(r);
    if (method !== undefined) {
      const op = f.call?.dupOf ?? r.callId;
      if (op === undefined || !t.failedOps.has(op)) {
        if (op !== undefined) t.failedOps.add(op);
        if (method === "format") t.failed.format += 1;
        else t.failed.text += 1;
      } else if (open) open.call.opDup = true;
    }
    if (r.spawnLink !== undefined) {
      const type = r.callId !== undefined ? this.spawnCalls.get(r.callId)?.type : undefined;
      this.links.set(r.spawnLink, { parent: t.id, ref: open ? { thread: t.id, pos: open.pos } : null, ...(type !== undefined ? { type } : {}) });
      t.ev.spawns.push({ seg: open?.call.seg ?? t.seg, child: r.spawnLink, phase: open?.call.phase ?? t.prompts.length });
    }
  }

  private mc(t: ThreadData, key: string): McRec {
    let m = t.ev.mcs.get(key);
    if (!m) {
      t.ev.mcs.set(key, (m = { seg: t.seg, phase: t.prompts.length, tokens: {}, calls: 0, ...(!this.inDeferred && t.cause !== undefined ? { cause: t.cause } : {}) }));
      if (!this.inDeferred) t.cause = undefined;
    }
    return m;
  }

  /** The model and classes counted, when this fact was the first usage of its model call. */
  private tokens(t: ThreadData, f: EntryFacts, pos: string): { model: string; classes: TokenClasses } | undefined {
    const k = f.tokens;
    if (!k) return undefined;
    const m = this.mc(t, k.key);
    if (m.tokenized) return undefined; // one model call is counted once
    m.tokenized = true;
    // the call belongs to the prompt phase where its usage is recorded (Codex opens a call before the prompt record of its turn)
    if (!this.inDeferred) m.phase = t.prompts.length;
    const classes: TokenClasses = {};
    for (const c of CLASSES) if (k[c] !== undefined) classes[c] = k[c] as number;
    m.tokens = classes;
    const model = k.model ?? t.curModel ?? "unknown";
    if (k.model !== undefined) t.curModel = k.model;
    t.models.add(model);
    if (model !== "unknown") this.models.add(model);
    addClasses(t.byModel.get(model) ?? t.byModel.set(model, {}).get(model)!, classes);
    if (k.advisor) {
      const key = k.advisor.model ?? "unknown";
      const a = t.advisor.get(key) ?? t.advisor.set(key, { ...(k.advisor.model !== undefined ? { model: k.advisor.model } : {}), calls: 0 }).get(key)!;
      a.calls += k.advisor.calls;
      for (const c of ["input", "output", "cache_read", "cache_write"] as const) if (k.advisor[c] !== undefined) a[c] = (a[c] ?? 0) + (k.advisor[c] as number);
    }
    if (k.context !== undefined && (!t.peak || k.context > t.peak.tokens)) t.peak = { tokens: k.context, pos };
    t.first ??= {
      ...(classes.input !== undefined ? { input: classes.input } : {}),
      ...(classes.cache_read !== undefined ? { cache_read: classes.cache_read } : {}),
      ...(classes.cache_write !== undefined ? { cache_write: classes.cache_write } : {}),
      ...(k.context !== undefined ? { context: k.context } : {}),
    };
    return { model, classes };
  }

  /** Finishes one thread: turn assignment, counts. */
  close(id: string, hasOrigin: boolean): ThreadAnalysis | undefined {
    const t = this.data.get(id);
    if (!t) return undefined;
    this.data.delete(id);
    if (t.agentPath !== undefined) this.agentPaths.set(id, t.agentPath);
    const out = summarize(t, this.alias(id), id === this.o.mainId, hasOrigin);
    this.col?.diag.endThread(out, turnIndexer(t.ev, hasOrigin), hasOrigin);
    this.done.push(out);
    this.col?.endThread(out);
    return out;
  }

  private metaLink(id: string): { parent: string; ref: Ref; type?: string } | undefined {
    const call = this.spawnCalls.get(this.infos.get(id)?.meta?.toolUseId ?? "");
    return call ? { parent: call.thread, ref: { thread: call.thread, pos: call.pos }, ...(call.type !== undefined ? { type: call.type } : {}) } : undefined;
  }

  /** Spawn rows left without a child while the sidecar that links them is off: name the switch (FR-TRNS-0085, 0022). */
  private spawnRowHint(): void {
    const cap = this.o.table.capabilities.spawn_depth;
    if (!this.col || typeof cap !== "object" || this.o.params[cap.switch] === true) return;
    const u = this.col.diag.unlinkedSpawnRows();
    if (u.count === 0 || !this.done.some((t) => !t.isMain && !t.spawnRef)) return;
    this.o.warnings.add({
      code: "unlinked_thread", key: "spawn-row-child", count: u.count, ...(u.first ? { first_ref: `${this.alias(u.first.parent)}:${u.first.pos}` } : {}),
      message: `spawn rows with no linked child (the call's result names no agent id, e.g. a rejected spawn); --${cap.switch.replace(/_/g, "-")} links them through the subagent sidecar`,
    });
  }

  /** Resolves the thread tree and builds the state (FR-TRNS-0050). */
  finish(session?: AnalyzerState["session"]): AnalyzerState {
    for (const t of this.done) {
      if (t.isMain) continue;
      const link = this.links.get(t.nativeId) ?? this.metaLink(t.nativeId);
      const parent = this.infos.get(t.nativeId)?.parent ?? link?.parent;
      if (parent !== undefined) t.parent = parent;
      if (link) t.spawnRef = link.ref;
      if (link?.ref) this.col?.diag.linkChild(link.ref.thread, link.ref.pos, t.nativeId);
      if (link?.type !== undefined) t.role ??= link.type;
      if (parent === undefined) {
        t.parent = this.o.mainId;
        t.unlinked = true;
        this.o.warnings.add({
          code: "unlinked_thread", message: unlinkedThreadMessage(), key: "unlinked", threads: [this.alias(t.nativeId)],
        });
      }
    }
    for (const t of this.done) t.alias = this.alias(t.nativeId);
    this.spawnRowHint();
    // sent = messages the thread authored (its agent path; the main thread is /root), not the calls it made
    if (this.authored.size > 0) {
      for (const t of this.done) t.msgsSent = this.authored.get(this.agentPaths.get(t.nativeId) ?? (t.isMain ? "/root" : "")) ?? 0;
    }
    if (this.col) {
      const sub = subtreeTotals(this.done);
      for (const t of this.done) { const s = sub.get(t.nativeId); if (s) t.subtree = s; }
    }
    return {
      mainId: this.o.mainId, threads: this.done, models: [...this.models], versions: [...this.versions],
      approx: this.approx, ...(this.cwd !== undefined ? { cwd: this.cwd } : {}),
      ...(this.repository !== undefined ? { repository: this.repository } : {}), ...(this.branch !== undefined ? { branch: this.branch } : {}),
      ...(this.minIso !== undefined ? { start: this.minIso } : {}), ...(this.maxIso !== undefined ? { end: this.maxIso } : {}),
      ...(this.minMs !== undefined && this.maxMs !== undefined ? { wallS: Math.round((this.maxMs - this.minMs) / 100) / 10 } : {}),
      ...(this.offset !== undefined ? { startOffset: this.offset } : {}),
      ...(session ? { session } : {}),
      ...(this.col ? this.col.result() : {}),
      copiedRecords: this.copiedRecords,
    };
  }
}
