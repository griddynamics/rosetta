/**
 * Tool output characters by caller path class, tool, thread and turn (FR-TRNS-0075).
 * Characters as recorded, never token estimates. Opaque values are counted separately.
 * Class of a call: the classes of its file artifacts (`mixed` when several, `none` when no file).
 */
import type { PathClass, Ref } from "../../types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx, PairedCall, TurnOf } from "./context.js";

export interface CharsBreakdown {
  chars: number;
  opaque: number;
  byClass: Record<string, number>;
  byTool: Record<string, number>;
  /** Characters per tool, then per class (FR-TRNS-0075). */
  byToolClass: Record<string, Record<string, number>>;
}

export interface TopResult { chars: number; ref: Ref }

export interface ClassOutput {
  class: string;
  chars: number;
  /** Results counted in the class (refs hold at most `top_n` of them). */
  results: number;
  /** The `top_n` largest results, largest first. */
  top: TopResult[];
  /** First and last result of the class in processing order. */
  first: Ref;
  last: Ref;
}

export interface OutputCharsState {
  chars: number;
  opaque: number;
  /** Count descending by characters. */
  classes: ClassOutput[];
  byTool: Record<string, number>;
  byToolClass: Record<string, Record<string, number>>;
  /** Item-layer results (Codex items), counted apart so an operation is not counted twice (FR-TRNS-0075, 0113). */
  item?: CharsBreakdown & { results: number };
}

/** Glob (`*`, `**`, `?`) over a path, whole-string match; `\` in a path is read as `/`. */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i] as string;
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        // `**/` matches zero or more folders; a trailing or lone `**` matches anything
        if (glob[i + 2] === "/") { out += "(?:.*/)?"; i += 2; }
        else { out += ".*"; i += 1; }
      } else out += "[^/]*";
    } else if (ch === "?") out += "[^/]";
    else out += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

/** Class of one path: first matching item, else `unclassified`. */
export function classifier(items: readonly PathClass[]): (path: string) => string {
  const compiled = items.map((i) => ({ re: globToRegExp(i.pattern.replace(/\\/g, "/")), cls: i.class }));
  return (path) => {
    const p = path.replace(/\\/g, "/");
    for (const c of compiled) if (c.re.test(p)) return c.cls;
    return "unclassified";
  };
}

const empty = (): CharsBreakdown => ({ chars: 0, opaque: 0, byClass: {}, byTool: {}, byToolClass: {} });
const add = (b: CharsBreakdown, cls: string, tool: string, chars: number, opaque: number): void => {
  b.chars += chars;
  b.opaque += opaque;
  if (chars > 0) {
    b.byClass[cls] = (b.byClass[cls] ?? 0) + chars;
    b.byTool[tool] = (b.byTool[tool] ?? 0) + chars;
    const tc = (b.byToolClass[tool] ??= {});
    tc[cls] = (tc[cls] ?? 0) + chars;
  }
};
const merge = (into: CharsBreakdown, from: CharsBreakdown): void => {
  into.chars += from.chars;
  into.opaque += from.opaque;
  for (const [k, v] of Object.entries(from.byClass)) into.byClass[k] = (into.byClass[k] ?? 0) + v;
  for (const [k, v] of Object.entries(from.byTool)) into.byTool[k] = (into.byTool[k] ?? 0) + v;
  for (const [k, m] of Object.entries(from.byToolClass)) {
    const tc = (into.byToolClass[k] ??= {});
    for (const [cls, v] of Object.entries(m)) tc[cls] = (tc[cls] ?? 0) + v;
  }
};

interface ThreadChars { total: CharsBreakdown; bySeg: Map<number, CharsBreakdown> }

export class OutputCharsCollector {
  private readonly classOf: (path: string) => string;
  private readonly threads = new Map<string, ThreadChars>();
  private readonly classes = new Map<string, ClassOutput>();
  private readonly session = empty();
  private item?: CharsBreakdown & { results: number };

  /** `noFile`: class of a call with no file; `none`, or `project` under the shipped default table (every path is then project or instruction). */
  constructor(private readonly enabled: boolean, private readonly topN: number, items: readonly PathClass[], private readonly noFile = "none") {
    this.classOf = classifier(items);
  }

  private callClass(paired: PairedCall | undefined, extraFiles: readonly string[]): string {
    // an item (Codex CommandExecution) is classed by its command's path tokens and its parsed paths together (FR-TRNS-0113)
    const files = new Set(paired?.layer === "item"
      ? [...(paired.classPaths ?? []), ...paired.files, ...extraFiles]
      : paired?.classPaths ?? [...(paired?.files ?? []), ...extraFiles]);
    if (files.size === 0) return this.noFile;
    const classes = new Set([...files].map(this.classOf));
    return classes.size === 1 ? ([...classes][0] as string) : "mixed";
  }

  fact(c: FactCtx): void {
    const r = c.f.result;
    if (!this.enabled || !r || !c.inArea) return;
    if (r.outputChars === undefined && r.opaqueChars === undefined) return;
    const chars = r.outputChars ?? 0;
    const opaque = r.opaqueChars ?? 0;
    const tool = c.paired?.tool ?? "unknown";
    const extra = (c.f.artifacts ?? []).filter((a) => a.kind === "file").map((a) => a.value);
    const cls = this.callClass(c.paired, extra);
    // an item repeats an operation of the call layer: its characters go to the item layer only (FR-TRNS-0113)
    if (c.paired?.layer === "item") {
      this.item ??= { ...empty(), results: 0 };
      this.item.results += 1;
      add(this.item, cls, tool, chars, opaque);
      return;
    }
    let t = this.threads.get(c.thread);
    if (!t) this.threads.set(c.thread, (t = { total: empty(), bySeg: new Map() }));
    let s = t.bySeg.get(c.seg);
    if (!s) t.bySeg.set(c.seg, (s = empty()));
    add(t.total, cls, tool, chars, opaque);
    add(s, cls, tool, chars, opaque);
    add(this.session, cls, tool, chars, opaque);
    if (chars > 0) this.top(cls, chars, { thread: c.thread, pos: c.pos });
  }

  private top(cls: string, chars: number, ref: Ref): void {
    let o = this.classes.get(cls);
    if (!o) this.classes.set(cls, (o = { class: cls, chars: 0, results: 0, top: [], first: ref, last: ref }));
    o.last = ref;
    o.chars += chars;
    o.results += 1;
    const last = o.top[o.top.length - 1];
    if (o.top.length >= this.topN && last && chars <= last.chars) return;
    // first seen wins a tie: insert after every item that is not smaller
    let i = o.top.length;
    while (i > 0 && (o.top[i - 1] as TopResult).chars < chars) i -= 1;
    o.top.splice(i, 0, { chars, ref });
    if (o.top.length > this.topN) o.top.pop();
  }

  endThread(t: ThreadAnalysis, turnOf: TurnOf): void {
    const w = this.threads.get(t.nativeId);
    if (!w) return;
    this.threads.delete(t.nativeId);
    t.outputChars = w.total;
    for (const [seg, b] of w.bySeg) {
      const turn = t.turns[turnOf(seg)];
      if (!turn) continue;
      turn.outputChars ??= empty();
      merge(turn.outputChars, b);
    }
  }

  result(): OutputCharsState | undefined {
    if (!this.enabled) return undefined;
    return {
      chars: this.session.chars, opaque: this.session.opaque, byTool: this.session.byTool, byToolClass: this.session.byToolClass,
      classes: [...this.classes.values()].sort((a, b) => b.chars - a.chars),
      ...(this.item ? { item: this.item } : {}),
    };
  }
}
