/**
 * Outcome (FR-TRNS-0088): file ops replayed in order into a net set, last op wins. A path is `created`
 * when its first write or create came on a path not read or edited before, otherwise `modified`; a
 * last op of delete or move (source) makes it `deleted`. An `append` changes a path, so it makes one `modified` (it does not create). A move's target arrives as a `create` artifact.
 * Only facts in the area are replayed. Tracking is capped (`MAX_PATHS` paths mutated, as many read);
 * ops on paths beyond it count in `untracked`.
 */
import type { Ref } from "../../types.js";
import type { FactCtx } from "./context.js";

export interface OutcomeFile { path: string; state: "created" | "modified" | "deleted"; methods: string[]; ref: Ref }
export interface OutcomeState {
  files: OutcomeFile[];
  omitted: number;
  created: number; modified: number; deleted: number;
  untracked: number;
}

export const MAX_PATHS = 50000;

interface Rec { origin: "created" | "modified"; deleted: boolean; methods: Set<string>; ref: Ref }

export class OutcomeCollector {
  private readonly net = new Map<string, Rec>();
  private readonly read = new Set<string>();
  private untracked = 0;

  constructor(private readonly topN: number) {}

  fact(c: FactCtx): void {
    if (!c.inArea || !c.f.artifacts) return;
    const done = new Set<string>();
    for (const a of c.f.artifacts) {
      if (a.kind !== "file" || a.op === undefined) continue;
      const k = `${a.op}\0${a.value}`;
      if (done.has(k)) { this.method(a.value, a.method); continue; }
      done.add(k);
      this.op(a.value, a.op, a.method, { thread: c.thread, pos: c.f.pos ?? c.pos });
    }
  }

  private method(path: string, m: string): void {
    this.net.get(path)?.methods.add(m);
  }

  private op(path: string, op: string, method: string, ref: Ref): void {
    if (op === "read" || op === "copy") {
      if (!this.net.has(path) && this.read.size < MAX_PATHS) this.read.add(path);
      else if (!this.net.has(path)) this.untracked += 1;
      return;
    }
    if (op !== "write" && op !== "create" && op !== "edit" && op !== "append" && op !== "delete" && op !== "move") return;
    let r = this.net.get(path);
    if (!r) {
      if (this.net.size >= MAX_PATHS) { this.untracked += 1; return; }
      const wrote = op === "write" || op === "create";
      r = { origin: wrote && !this.read.has(path) ? "created" : "modified", deleted: false, methods: new Set(), ref };
      this.net.set(path, r);
      this.read.delete(path);
    }
    r.methods.add(method);
    r.ref = ref;
    r.deleted = op === "delete" || op === "move";
  }

  result(): OutcomeState {
    const files: OutcomeFile[] = [];
    let created = 0, modified = 0, deleted = 0;
    for (const [path, r] of this.net) {
      const state = r.deleted ? "deleted" : r.origin;
      if (state === "created") created += 1; else if (state === "modified") modified += 1; else deleted += 1;
      if (files.length < this.topN) files.push({ path, state, methods: [...r.methods], ref: r.ref });
    }
    return { files, omitted: this.net.size - files.length, created, modified, deleted, untracked: this.untracked };
  }
}
