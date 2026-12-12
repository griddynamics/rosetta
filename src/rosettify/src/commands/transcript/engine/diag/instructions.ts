/**
 * Instruction-load timeline (FR-TRNS-0087): per thread, the skills, rules, agent definitions and hook
 * contexts a thread received, plus reads of paths whose `path_classes` item has `instruction` true
 * (kind = the class). Characters come from the dialect fact, or from the result of the call that loaded
 * it (0 when none was recorded). A thread keeps at most `MAX_LOADS` loads in the timeline; kind counts
 * are complete. Duplicates and threads with no hook context are the first `top_n` (the rest counted); duplicates keep at most `top_n` refs.
 * Loads are native only: a shell-heuristic read of an instruction file is counted apart (`shellReads`), never a load. One
 * format record that names several rule files (a Claude `instructions` attachment) is one load, its characters summed.
 */
import type { PathClass, Ref } from "../../types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx, PairedCall, TurnOf } from "./context.js";
import { fileRoleOf } from "../../heuristics/artifacts.js";
import { globToRegExp } from "./output-chars.js";
import { TopList } from "./top-list.js";

export interface InstructionLoad { kind: string; name?: string; turn?: number; ref: Ref; chars: number }
export interface InstructionDup { kind: string; name: string; count: number; refs: Ref[]; last: Ref }
export interface InstructionTimeline {
  loads: InstructionLoad[];
  /** Loads per kind, complete. */
  kindCounts: Record<string, number>;
  /** Loads beyond the timeline cap. */
  omitted: number;
  /** Native loads, all kinds (the sum of `kindCounts`). */
  total: number;
  /** Shell-heuristic reads of instruction files: counted here, never loads. */
  shellReads: number;
  /** The first `top_n` duplicates, most repeated first. */
  duplicates: InstructionDup[];
  /** Duplicates found, kept or not. */
  duplicatesTotal: number;
}
export interface InstructionsState {
  /** Native thread id to timeline; a thread that loaded nothing has none. */
  threads: Map<string, InstructionTimeline>;
  /** Threads with no hook_context load (only when the format records hook context). */
  noHookContext?: string[];
  /** Threads without a hook_context load, kept or not. */
  noHookTotal?: number;
  /** Native thread id to whether a hook_context load was recorded there (only when the format records hook context). */
  hookContext?: Map<string, boolean>;
}

export const MAX_LOADS = 500;
const MAX_DISTINCT = 5000;

interface Work {
  loads: Array<InstructionLoad & { seg: number }>;
  kindCounts: Record<string, number>;
  omitted: number;
  shellReads: number;
  /** Entry key of the last format rule load, and that load: rule files of one record join it. */
  ruleEntry?: string;
  ruleLoad?: InstructionLoad;
  dups: Map<string, { kind: string; name: string; count: number; refs: Ref[]; last: Ref }>;
}

export class InstructionCollector {
  private readonly work = new Map<string, Work>();
  private readonly done = new Map<string, InstructionTimeline>();
  private readonly seen = new Set<string>();
  private readonly withHook = new Set<string>();
  private readonly pending = new WeakMap<PairedCall, InstructionLoad[]>();
  private readonly classes: Array<{ re: RegExp; cls: string; instruction: boolean }>;

  /** `defaultTable`: the shipped `path_classes` table, whose classes repeat the skill and rule loads of FR-TRNS-0082. */
  constructor(private readonly topN: number, private readonly hookContext: boolean, items: readonly PathClass[], private readonly defaultTable = false) {
    this.classes = items.map((i) => ({ re: globToRegExp(i.pattern.replace(/\\/g, "/")), cls: i.class, instruction: i.instruction === true }));
  }

  private classOf(path: string): string | undefined {
    const p = path.replace(/\\/g, "/");
    const hit = this.classes.find((x) => x.re.test(p));
    return hit?.instruction ? hit.cls : undefined;
  }

  fact(c: FactCtx): void {
    if (!c.inArea) return;
    this.seen.add(c.thread);
    this.answer(c);
    const f = c.f;
    const found = new Map<string, { kind: string; name?: string; chars?: number; record?: true }>();
    const put = (kind: string, name: string | undefined, chars?: number, record?: true): void => {
      const k = `${kind}\0${name ?? ""}`;
      const prev = found.get(k);
      if (!prev) found.set(k, { kind, ...(name !== undefined ? { name } : {}), ...(chars !== undefined ? { chars } : {}), ...(record ? { record } : {}) });
      else if (prev.chars === undefined && chars !== undefined) prev.chars = chars;
    };
    if (f.instruction) put(f.instruction.kind, f.instruction.name, f.instruction.chars, f.instruction.kind === "rule" ? true : undefined);
    if (f.skill?.state === "loaded") for (const n of f.skill.names ?? (f.skill.name !== undefined ? [f.skill.name] : [])) put("skill", n);
    if (f.rule) put("rule", f.rule.path, undefined, true);
    let shell = 0;
    for (const a of f.artifacts ?? []) {
      // a shell-heuristic read is no load (FR-TRNS-0087): counted apart, once per instruction file
      if (a.method === "shell-heuristic") {
        if (a.kind === "file" && a.op === "read" && (fileRoleOf(a.value) !== undefined || this.classOf(a.value) !== undefined)) shell += 1;
        continue;
      }
      if (a.kind === "skill" || a.kind === "rule") put(a.kind, a.value);
      else if (a.kind === "file" && a.op === "read") {
        // under the default table a skill or rule file read is one load, the FR-TRNS-0082 one, not also a class read
        if (this.defaultTable && fileRoleOf(a.value) !== undefined) continue;
        const cls = this.classOf(a.value);
        if (cls !== undefined) put(cls, a.value);
      }
    }
    if (shell > 0) this.workOf(c.thread).shellReads += shell;
    if (found.size === 0) return;
    const own = f.result?.outputChars;
    const entry = `${c.thread}\0${c.f.pos ?? c.pos}`;
    for (const x of found.values()) {
      const w = this.workOf(c.thread);
      // the next rule file of the same record (an attachment naming several files) joins the record's one load
      if (x.record && x.kind === "rule" && w.ruleEntry === entry) {
        if (w.ruleLoad) w.ruleLoad.chars += x.chars ?? 0;
        continue;
      }
      const known = x.chars ?? own;
      const load = this.load(c, x.kind, x.name, known ?? 0);
      if (x.record && x.kind === "rule") {
        w.ruleEntry = entry;
        w.ruleLoad = load;
      }
      if (load && known === undefined && c.call) {
        const l = this.pending.get(c.call) ?? [];
        l.push(load);
        this.pending.set(c.call, l);
      }
    }
  }

  private workOf(thread: string): Work {
    let w = this.work.get(thread);
    if (!w) this.work.set(thread, (w = { loads: [], kindCounts: {}, omitted: 0, shellReads: 0, dups: new Map() }));
    return w;
  }

  private load(c: FactCtx, kind: string, name: string | undefined, chars: number): InstructionLoad | undefined {
    const w = this.workOf(c.thread);
    const ref: Ref = { thread: c.thread, pos: c.f.pos ?? c.pos };
    w.kindCounts[kind] = (w.kindCounts[kind] ?? 0) + 1;
    if (kind === "hook_context") this.withHook.add(c.thread);
    if (name !== undefined) {
      const k = `${kind}\0${name}`;
      const d = w.dups.get(k);
      if (d) { d.count += 1; d.last = ref; if (d.refs.length < this.topN) d.refs.push(ref); } else if (w.dups.size < MAX_DISTINCT) w.dups.set(k, { kind, name, count: 1, refs: [ref], last: ref });
    }
    if (w.loads.length >= MAX_LOADS) { w.omitted += 1; return undefined; }
    const l = { kind, ...(name !== undefined ? { name } : {}), ref, chars, seg: c.seg } as InstructionLoad & { seg: number };
    w.loads.push(l);
    return l;
  }

  /** A result answering a call that opened loads (result in a later fact) fills their characters. */
  private answer(c: FactCtx): void {
    if (!c.f.result || !c.paired || c.paired === c.call) return;
    const l = this.pending.get(c.paired);
    if (l) for (const x of l) x.chars = c.f.result.outputChars ?? 0;
  }

  endThread(t: ThreadAnalysis, turnOf: TurnOf): void {
    const w = this.work.get(t.nativeId);
    if (!w) return;
    this.work.delete(t.nativeId);
    const loads: InstructionLoad[] = w.loads.map(({ seg, ...l }) => {
      const turn = turnOf(seg);
      return turn >= 0 ? { ...l, turn } : l;
    });
    const dups = new TopList<InstructionDup>(this.topN, (x) => x.count);
    for (const d of w.dups.values()) if (d.count >= 2) dups.push(d);
    const total = Object.values(w.kindCounts).reduce((a, n) => a + n, 0);
    this.done.set(t.nativeId, { loads, kindCounts: w.kindCounts, omitted: w.omitted, total, shellReads: w.shellReads, duplicates: dups.items, duplicatesTotal: dups.total });
  }

  result(): InstructionsState {
    const noHookAll = this.hookContext ? [...this.seen].filter((t) => !this.withHook.has(t)) : undefined;
    const noHook = noHookAll?.slice(0, this.topN);
    const hookContext = this.hookContext ? new Map([...this.seen].map((t) => [t, this.withHook.has(t)] as const)) : undefined;
    return { threads: this.done, ...(noHook ? { noHookContext: noHook, noHookTotal: noHookAll!.length } : {}), ...(hookContext ? { hookContext } : {}) };
  }
}
