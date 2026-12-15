/**
 * One definition of a failed call for every count (FR-TRNS-0073, 0079, 0084, 0117): stats `failed_calls`, thread rows,
 * `event_refs.failed_call`, lookup role `failed_call` and failure runs. A result counts when it failed or when items of
 * its call failed (Codex `CommandExecution` items of an `exec` call); an item whose failure its direct call counts does not.
 */
import type { EntryFacts } from "../dialects/types.js";

type Result = NonNullable<EntryFacts["result"]>;

/** The method a counted failure is reported under, or undefined when the result counts no failure. */
export function failureOf(r: Result | undefined): "format" | "text-heuristic" | undefined {
  if (!r || r.countedBy !== undefined) return undefined;
  // the failed items the call counts are recorded failures: the call's own text check is only a heuristic
  if ((r.itemFailures ?? 0) > 0) return "format";
  return r.failed?.method;
}

/** Operations already counted, per thread: the call and the item of one operation count once. */
export class FailedOps {
  private readonly seen = new Set<string>();

  /** True when the fact counts a failure not counted before. */
  fresh(thread: string, f: EntryFacts): boolean {
    if (failureOf(f.result) === undefined) return false;
    const op = f.call?.dupOf ?? f.result?.callId;
    if (op === undefined) return true;
    const key = `${thread}\0${op}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    return true;
  }
}
