/**
 * Ordered log of the positions of one thread's compactions, so a
 * deferred fact (group usage, placed at its own position at thread end) finds what lies before it.
 * Positions of one thread arrive in file order; incomparable forms count as "before".
 */
import { comparePos } from "../positions.js";

export class PosLog {
  private readonly items: string[] = [];

  push(pos: string): void {
    this.items.push(pos);
  }

  /** The last logged position at or before `pos`. */
  lastAtOrBefore(pos: string): string | undefined {
    let lo = 0;
    let hi = this.items.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const c = comparePos(this.items[mid] as string, pos);
      if (c === null || c <= 0) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans < 0 ? undefined : this.items[ans];
  }

  /** True when a logged position lies after `a` and at or before `b`. */
  between(a: string, b: string): boolean {
    const last = this.lastAtOrBefore(b);
    if (last === undefined) return false;
    const c = comparePos(a, last);
    return c === null || c < 0;
  }
}
