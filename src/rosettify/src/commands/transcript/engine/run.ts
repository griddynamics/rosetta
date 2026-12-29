/**
 * The ONE engine driver (stages S2-S6; S0-S1 come from the session modules). Processing order,
 * thread scope, thread end, session end, sinks. No agent-name branches: all agent knowledge is in
 * the dialect and its table. FR-TRNS-0030, 0036, 0037, 0039, 0051.
 */
import type { Dialect, EntryFacts, RawEntry, SessionState, ThreadState } from "../dialects/types.js";
import type { FileRead } from "../output-types.js";
import type { AreaItem, Params, SessionFiles, Warnings } from "../types.js";
import type { AnalyzerState, ThreadAnalysis } from "./analysis-types.js";
import { Analyzer } from "./analyzer.js";
import { areaFilter } from "./area-filter.js";
import { Collectors } from "./collect.js";
import type { Census } from "./census/census.js";
import { applyHeapMode } from "./heap-mode.js";
import { type CopyMark, CopyIndex } from "./copies.js";
import { processingOrder } from "./order.js";

/**
 * What the run computes. `full` (extract): analysis, aggregates, stats and facets, copies.
 * `index` (dig pass 1): analysis (pairing, thread flags, positions) and copies, no counting.
 * `search` (lookup): copies and positions only, no analysis.
 */
export type Profile = "full" | "index" | "search";

export interface AnalyzerView {
  alias(nativeId: string): string;
}

export interface Sink {
  /**
   * Called for every fact of every entry in scope; "stop" ends the run after this entry. `copy` is
   * set when the record is copied history (owner ref when known): copies reach sinks, not counts.
   */
  onEntry?(e: RawEntry, f: EntryFacts, v: AnalyzerView, copy?: CopyMark): void | "stop";
  onThreadEnd?(t: ThreadAnalysis): void;
  /**
   * Called ONCE per entry in scope after its facts, also when it has none. `owner` is the native id of the
   * thread holding the entry. dig and lookup build on this; `onEntry` fires once per fact.
   */
  onRecord?(e: RawEntry, facts: readonly EntryFacts[], v: AnalyzerView, owner: string, copy?: CopyMark): void | "stop";
}

export interface EngineSpec {
  dialect: Dialect;
  session: SessionFiles;
  params: Params;
  /** The one warning sink of this call: shared with discovery and the dialect. */
  warnings: Warnings;
  /** Native thread ids to analyze; default all. */
  scope?: ReadonlySet<string>;
  profile?: Profile;
  /** Parsed `area`: stats, facets and aggregates cover only it (FR-TRNS-0072). */
  area?: readonly AreaItem[];
  /** Copy index; default membership only. dig passes `{keep: "ref", watch: K}`. */
  copies?: CopyIndex;
  sinks?: readonly Sink[];
  /** Census of `stats`; full profile only (FR-TRNS-0130). */
  census?: Census;
}

export interface EngineOutcome {
  state: AnalyzerState;
  files: FileRead[];
  stopped: boolean;
}

/** Native id of the main thread: the owner of the file of kind `main`. */
export function mainThreadOf(s: SessionFiles): string {
  const f = s.files.find((x) => x.kind === "main") ?? s.files[0];
  const owner = f ? (f.thread ?? s.threads.find((t) => t.files.includes(f.index))?.nativeId) : undefined;
  return owner ?? s.threads[0]?.nativeId ?? "main";
}

export async function runEngine(spec: EngineSpec): Promise<EngineOutcome> {
  applyHeapMode();
  const { dialect, session, params, warnings } = spec;
  const mainId = mainThreadOf(session);
  const order = processingOrder(session.threads, mainId);
  const profile = spec.profile ?? "full";
  const copies = spec.copies ?? new CopyIndex();
  const parents = new Map(session.threads.map((t) => [t.nativeId, t.parent]));
  const inArea = areaFilter(spec.area);
  const analyzer = new Analyzer({
    params, table: dialect.table, warnings, mainId, threads: session.threads, core: profile !== "search",
    ...(profile === "full" ? { collectors: (alias: (id: string) => string) => new Collectors(params.top_n, inArea, alias, dialect.table, params, spec.census) } : {}),
  });
  const view: AnalyzerView = { alias: (id) => analyzer.alias(id) };
  const sinks = spec.sinks ?? [];
  const inScope = (id: string): boolean => !spec.scope || spec.scope.has(id);

  const fileOwner = new Map<number, string>();
  const threadFiles = new Map<string, number[]>();
  for (const t of session.threads) {
    threadFiles.set(t.nativeId, t.files);
    for (const fi of t.files) if (!fileOwner.has(fi)) fileOwner.set(fi, t.nativeId);
  }
  const states = new Map<string, ThreadState>();
  const stateOf = (id: string): ThreadState => {
    let st = states.get(id);
    if (!st) states.set(id, (st = { nativeId: id, flags: {}, priv: undefined }));
    return st;
  };
  const readDone = new Set<number>();
  const ended = new Set<string>();
  let stopped = false;

  const endThread = (id: string): void => {
    ended.add(id);
    const st = stateOf(id);
    analyzer.deferred(id, dialect.endThread(st));
    const t = analyzer.close(id, st.flags["hasOrigin"] === true);
    if (t) for (const s of sinks) s.onThreadEnd?.(t);
  };

  const readFile = async (fi: number): Promise<void> => {
    const f = session.files.find((x) => x.index === fi);
    if (!f) return;
    for await (const e of dialect.read(f, warnings)) {
      const owner = e.thread ?? fileOwner.get(fi) ?? mainId;
      if (!inScope(owner)) continue;
      const facts = dialect.facts(e, stateOf(owner));
      const copy = copies.decide(owner, e.pos, facts, parents.get(owner));
      // the dialect reads this at its next call: its deferred facts must not point into copied history
      stateOf(owner).flags["copied"] = copy !== undefined;
      analyzer.entry(e, owner, facts, copy !== undefined);
      for (const fact of facts) for (const s of sinks) if (s.onEntry?.(e, fact, view, copy) === "stop") stopped = true;
      for (const s of sinks) if (s.onRecord?.(e, facts, view, owner, copy) === "stop") stopped = true;
      if (stopped) break;
    }
    readDone.add(fi);
    // a thread ends once all its files are read (inline threads: at end of their file)
    for (const id of analyzer.threadIds()) {
      if (ended.has(id)) continue;
      const files = threadFiles.get(id) ?? [fi];
      if (files.every((x) => readDone.has(x))) endThread(id);
    }
  };

  for (const t of order) {
    if (stopped) break;
    if (!inScope(t.nativeId)) continue;
    for (const fi of t.files) if (!readDone.has(fi) && !stopped) await readFile(fi);
  }
  for (const id of analyzer.threadIds()) if (!ended.has(id)) endThread(id);

  const sessionState: SessionState = { threads: states, priv: undefined };
  const sessionFacts = dialect.endSession?.(sessionState);
  copies.warn(warnings, (id) => analyzer.alias(id));
  return {
    state: analyzer.finish(sessionFacts),
    files: session.files.map((f) => ({ path: f.path, bytes: f.bytes, lines: f.lines ?? 0 })),
    stopped,
  };
}
