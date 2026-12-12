/**
 * Call lists of a turn row (FR-TRNS-0062): runs of consecutive calls with one tool name collapse.
 * Failure counts here follow the once-per-operation rule of FR-TRNS-0073: the call and the item of
 * one failing operation are both listed and both keep `failed`, but count once.
 */
import type { CallItem, CollapsedRun } from "../output-types.js";
import type { CallAnalysis } from "./analysis-types.js";

/** Failed operations among listed calls, each once. */
export function failedOperations(calls: readonly CallAnalysis[]): number {
  let n = 0;
  for (const c of calls) if (c.failed && c.opDup !== true) n += 1;
  return n;
}

export function callItems(alias: string, calls: readonly CallAnalysis[], collapseMin: number, failuresRecorded = true): Array<CallItem | CollapsedRun> {
  const out: Array<CallItem | CollapsedRun> = [];
  let i = 0;
  while (i < calls.length) {
    const first = calls[i] as CallAnalysis;
    let j = i + 1;
    while (j < calls.length && (calls[j] as CallAnalysis).tool === first.tool) j++;
    const run = calls.slice(i, j);
    if (run.length >= collapseMin) {
      out.push({
        tool: first.tool, count: run.length, ...(failuresRecorded ? { failed: failedOperations(run) } : {}),
        refs: run.length > 0 && (run[run.length - 1] as CallAnalysis).pos !== first.pos
          ? `${alias}:${first.pos}-${(run[run.length - 1] as CallAnalysis).pos}` : `${alias}:${first.pos}`,
      });
    } else {
      for (const c of run) out.push({ tool: c.tool, ref: `${alias}:${c.pos}`, ...(failuresRecorded && c.failed ? { failed: true } : {}) });
    }
    i = j;
  }
  return out;
}
