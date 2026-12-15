/**
 * Repetition signals (FR-TRNS-0078): identical calls, failure runs, rewritten files, polling loops.
 * Only facts in the area count. Identical calls are keyed by a 64-bit hash of tool + collapsed input
 * (no input text is kept); a key holds a ref until its second use, then count and at most `top_n` refs.
 * Counting is on the call layer; item-layer facts of the same operation are skipped.
 */
import { failureOf } from "../failed-op.js";
import type { Ref } from "../../types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx, PairedCall } from "./context.js";
import { TopList, hash64 } from "./top-list.js";
import { isDirToken } from "../aggregates.js";
import { countedShellOp } from "../../heuristics/shell.js";

export interface RepeatedCall { tool: string; thread: string; count: number; refs: Ref[]; last: Ref }
export interface FailureRun { thread: string; length: number; tools: string[]; first: string; last: string }
export interface RewrittenFile { path: string; count: number; refs: Ref[]; last: Ref }
export interface PollingRun {
  thread: string; count: number; roles: string[]; tools: Record<string, number>; timeoutsMs: number[]; timedOut?: number; first: string; last: string;
}

export interface RepetitionState {
  repeated: { total: number; items: RepeatedCall[] };
  failureRuns: { total: number; items: FailureRun[] };
  rewritten: { total: number; items: RewrittenFile[] };
  /** `calls` = calls inside loops of 2 or more. */
  polling: { total: number; calls: number; items: PollingRun[]; byTool: Record<string, number>; byThread: Record<string, number> };
  /** The first call with a recorded input, in processing order: the top of a session where no call repeats (FR-TRNS-0108). */
  firstCall?: { thread: string; tool: string; pos: string };
}

interface Seen { tool: string; count: number; refs: string[]; last: string }
interface Run { length: number; tools: Set<string>; first: string; last: string }
interface Poll { thread: string; count: number; roles: Set<string>; tools: Map<string, number>; timeouts: Set<number>; timedOut: number; first: string; last: string; listed?: true }
interface ThreadRep {
  calls: Map<string, string | Seen>;
  run?: Run;
  poll?: Poll;
  polls: Poll[];
}

const WRITE_OPS = new Set(["write", "create", "edit"]);

export class RepetitionCollector {
  private readonly threads = new Map<string, ThreadRep>();
  private readonly files = new Map<string, string | { thread: string; count: number; refs: Ref[]; last: Ref }>();
  private readonly pollOf = new WeakMap<PairedCall, Poll>();
  /** Written paths of a call until its result arrives (thread and call position). */
  private readonly callWrites = new Map<string, Set<string>>();
  private readonly repeated: TopList<RepeatedCall>;
  private readonly runs: TopList<FailureRun>;
  private readonly polling: TopList<PollingRun>;
  private pollingCalls = 0;
  private readonly pollByTool = new Map<string, number>();
  private readonly pollByThread = new Map<string, number>();

  constructor(private readonly topN: number) {
    this.repeated = new TopList(topN, (x) => x.count);
    this.runs = new TopList(topN, (x) => x.length);
    this.polling = new TopList(topN, (x) => x.count);
  }

  private of(thread: string): ThreadRep {
    let t = this.threads.get(thread);
    if (!t) this.threads.set(thread, (t = { calls: new Map(), polls: [] }));
    return t;
  }

  fact(c: FactCtx): void {
    if (!c.inArea) return;
    if (c.f.artifacts) this.rewrites(c);
    const call = c.call;
    if (call && call.layer === "call" && c.f.call) this.call(c, call);
    const r = c.f.result;
    if (r && c.paired?.layer !== "item") this.onResult(c);
  }

  private call(c: FactCtx, call: PairedCall): void {
    const t = this.of(c.thread);
    const k = c.f.call?.inputKey;
    if (k !== undefined) {
      this.firstCall ??= { thread: c.thread, tool: call.tool, pos: c.pos };
      const key = hash64(`${call.tool}\0${k}`);
      const prev = t.calls.get(key);
      if (prev === undefined) t.calls.set(key, c.pos);
      else if (typeof prev === "string") t.calls.set(key, { tool: call.tool, count: 2, refs: [prev, c.pos], last: c.pos });
      else {
        prev.count += 1;
        prev.last = c.pos;
        if (prev.refs.length < this.topN) prev.refs.push(c.pos);
      }
    }
    if (call.role === "wait" || call.role === "sleep" || call.role === "status") {
      let p = t.poll;
      if (!p) t.poll = p = { thread: c.thread, count: 0, roles: new Set(), tools: new Map(), timeouts: new Set(), timedOut: 0, first: c.pos, last: c.pos };
      p.count += 1;
      p.last = c.pos;
      p.roles.add(call.role);
      const tool = call.roleTool ?? call.tool;
      p.tools.set(tool, (p.tools.get(tool) ?? 0) + 1);
      const to = c.f.call?.timeoutMs;
      if (to !== undefined) p.timeouts.add(to);
      this.pollOf.set(call, p);
      // a run of 2 is a loop; a sleep call is one on its own (it waits to check again, FR-TRNS-0116)
      if (!p.listed && (p.count >= 2 || call.role === "sleep")) {
        p.listed = true;
        t.polls.push(p);
      }
    } else t.poll = undefined;
  }

  private onResult(c: FactCtx): void {
    const t = this.of(c.thread);
    const p = c.paired ? this.pollOf.get(c.paired) : undefined;
    if (p && c.f.result?.timedOut) p.timedOut += 1;
    if (failureOf(c.f.result) !== undefined) {
      const run = (t.run ??= { length: 0, tools: new Set(), first: c.pos, last: c.pos });
      run.length += 1;
      run.last = c.pos;
      run.tools.add(c.paired?.tool ?? "unknown");
    } else this.closeRun(c.thread, t);
  }

  private closeRun(thread: string, t: ThreadRep): void {
    const r = t.run;
    t.run = undefined;
    if (r && r.length >= 2) this.runs.push({ thread, length: r.length, tools: [...r.tools], first: r.first, last: r.last });
  }

  private rewrites(c: FactCtx): void {
    // a result that names written files (Claude bashEditDiff) is the same operation as its call: one count, at the call's ref
    const callKey = c.paired && !c.f.call ? `${c.paired.thread}\0${c.paired.pos}` : undefined;
    const counted = callKey !== undefined ? this.callWrites.get(callKey) : undefined;
    if (callKey !== undefined) this.callWrites.delete(callKey);
    const seen = new Set<string>();
    for (const a of c.f.artifacts ?? []) {
      // shell-heuristic create is mkdir, touch, cp or mv; a directory token is no file (FR-TRNS-0078, 0102)
      if (a.kind !== "file" || a.op === undefined || !WRITE_OPS.has(a.op) || seen.has(a.value)) continue;
      // shell: only `>`, tee and `sed -i` file operands (no append, interpreter or fetch output, no directory or glob)
      if ((a.method === "shell-heuristic" && !countedShellOp(a)) || isDirToken(a.value) || counted?.has(a.value)) continue;
      seen.add(a.value);
      const ref: Ref = callKey !== undefined ? { thread: c.paired!.thread, pos: c.paired!.pos } : { thread: c.thread, pos: c.f.pos ?? c.pos };
      const prev = this.files.get(a.value);
      if (prev === undefined) this.files.set(a.value, c.thread + "\0" + ref.pos);
      else if (typeof prev === "string") {
        const [th, pos] = prev.split("\0") as [string, string];
        this.files.set(a.value, { thread: th, count: 2, refs: [{ thread: th, pos }, ref], last: ref });
      } else {
        prev.count += 1;
        prev.last = ref;
        if (prev.refs.length < this.topN) prev.refs.push(ref);
      }
    }
    if (c.call && c.f.call?.id !== undefined && seen.size > 0) this.callWrites.set(`${c.thread}\0${c.call.pos}`, seen);
  }

  endThread(t: ThreadAnalysis): void {
    const w = this.threads.get(t.nativeId);
    if (!w) return;
    this.threads.delete(t.nativeId);
    this.closeRun(t.nativeId, w);
    for (const [, v] of w.calls) {
      if (typeof v !== "string") this.repeated.push({ tool: v.tool, thread: t.nativeId, count: v.count, refs: v.refs.map((pos) => ({ thread: t.nativeId, pos })), last: { thread: t.nativeId, pos: v.last } });
    }
    for (const p of w.polls) {
      this.pollingCalls += p.count;
      this.pollByThread.set(p.thread, (this.pollByThread.get(p.thread) ?? 0) + p.count);
      for (const [tool, n] of p.tools) this.pollByTool.set(tool, (this.pollByTool.get(tool) ?? 0) + n);
      this.polling.push({
        thread: p.thread, count: p.count, roles: [...p.roles], tools: Object.fromEntries(p.tools), timeoutsMs: [...p.timeouts].sort((a, b) => a - b),
        ...(p.timedOut > 0 ? { timedOut: p.timedOut } : {}), first: p.first, last: p.last,
      });
    }
  }

  private firstCall?: { thread: string; tool: string; pos: string };

  result(): RepetitionState {
    const rewritten = new TopList<RewrittenFile>(this.topN, (x) => x.count);
    for (const [path, v] of this.files) if (typeof v !== "string") rewritten.push({ path, count: v.count, refs: v.refs, last: v.last });
    return {
      repeated: { total: this.repeated.total, items: this.repeated.items },
      ...(this.firstCall ? { firstCall: this.firstCall } : {}),
      failureRuns: { total: this.runs.total, items: this.runs.items },
      rewritten: { total: rewritten.total, items: rewritten.items },
      polling: {
        total: this.polling.total, calls: this.pollingCalls, items: this.polling.items,
        byTool: Object.fromEntries(this.pollByTool), byThread: Object.fromEntries(this.pollByThread),
      },
    };
  }
}
