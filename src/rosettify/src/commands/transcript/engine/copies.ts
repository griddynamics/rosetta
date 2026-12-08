/**
 * Copied history (FR-TRNS-0051). Owner first: threads are processed main first, then by (start,
 * native id), ancestors before descendants; the first thread that holds a key owns it, later
 * holders are copies. Memory per AN section 3.7: extract and lookup keep membership only (key to
 * thread), dig keeps key to owning ref for the watched key set K only.
 */
import { copiedHistoryMessage } from "../errors.js";
import type { EntryFacts } from "../dialects/types.js";
import type { Ref, Warnings } from "../types.js";

export interface CopyMark {
  /** Owning record; the owner thread is native id. Undefined when the owner cannot be named. */
  owner?: Ref;
  method: "key" | "heuristic";
}

export interface CopyIndexOptions {
  /** `thread`: membership only. `ref`: also the owning position (dig). */
  keep?: "thread" | "ref";
  /** When set, only these keys are tracked (dig: the keys K of the in-area thread). */
  watch?: ReadonlySet<string>;
}

interface Holder { thread: string; pos?: string }

export class CopyIndex {
  private readonly held = new Map<string, Holder>();
  private readonly keep: "thread" | "ref";
  private readonly watch?: ReadonlySet<string>;
  private copied = 0;
  private firstRef?: { thread: string; pos: string };
  private readonly threads = new Set<string>();

  constructor(o: CopyIndexOptions = {}) {
    this.keep = o.keep ?? "thread";
    if (o.watch) this.watch = o.watch;
  }

  /** The owning ref of a key, when held and the index keeps refs. */
  ownerOf(key: string): Ref | undefined {
    const h = this.held.get(key);
    return h?.pos !== undefined ? { thread: h.thread, pos: h.pos } : undefined;
  }

  size(): number {
    return this.held.size;
  }

  private claim(thread: string, key: string, pos: string): CopyMark | undefined {
    if (this.watch && !this.watch.has(key)) return undefined;
    const h = this.held.get(key);
    if (!h) {
      this.held.set(key, this.keep === "ref" ? { thread, pos } : { thread });
      return undefined;
    }
    if (h.thread === thread) return undefined;
    return { method: "key", ...(h.pos !== undefined ? { owner: { thread: h.thread, pos: h.pos } } : {}) };
  }

  /**
   * The copy decision of one record from the facts it produced: a dialect `copied` mark (heuristic)
   * or the first `copyKey`. `parent` is the thread's parent for heuristic marks without an owner.
   */
  decide(thread: string, pos: string, facts: readonly EntryFacts[], parent?: string): CopyMark | undefined {
    let mark: CopyMark | undefined;
    for (const f of facts) {
      if (f.copied) {
        const owner = f.copied.ownerless ? undefined : (f.copied.owner ?? parent);
        mark = { method: "heuristic", ...(owner !== undefined ? { owner: { thread: owner, pos } } : {}) };
        break;
      }
      if (f.copyKey !== undefined) {
        mark = this.claim(thread, f.copyKey, pos);
        break;
      }
    }
    if (mark) {
      this.copied += 1;
      this.threads.add(thread);
      this.firstRef ??= { thread, pos };
    }
    return mark;
  }

  count(): number {
    return this.copied;
  }

  /** One `copied_history` warning when anything was copied; `alias` formats native ids. */
  warn(w: Warnings, alias: (nativeId: string) => string): void {
    if (this.copied === 0 || !this.firstRef) return;
    w.add({
      code: "copied_history", message: copiedHistoryMessage(), key: "copied_history", count: this.copied,
      first_ref: `${alias(this.firstRef.thread)}:${this.firstRef.pos}`, threads: [...this.threads].map(alias),
    });
  }
}
