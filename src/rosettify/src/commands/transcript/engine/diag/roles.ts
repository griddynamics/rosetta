/**
 * Call roles (FR-TRNS-0052). The engine, not the diagnostics, looks tools up in the table:
 * `shell:<verb>` first for a shell command, then the normalized tool name. No row: no role.
 * The registry pairs calls with results once, for every collector.
 */
import type { AgentTable, CallRole, EntryFacts } from "../../dialects/types.js";
import type { FactCtx, PairedCall } from "./context.js";

export function callRoleOf(table: AgentTable, call: NonNullable<EntryFacts["call"]>): CallRole | undefined {
  if (call.shellVerb !== undefined) {
    const byVerb = table.callRoles[`shell:${call.shellVerb}`];
    if (byVerb) return byVerb;
  }
  return table.callRoles[call.tool.name];
}

const fileValues = (f: EntryFacts): string[] =>
  (f.artifacts ?? []).filter((a) => a.kind === "file").map((a) => a.value);

/** Open calls per thread (only unanswered ones are kept). */
export class CallRegistry {
  private readonly open = new Map<string, Map<string, PairedCall>>();

  constructor(private readonly table: AgentTable) {}

  /** Registers the call of a fact and finds the call its result answers. */
  attach(c: FactCtx): void {
    const f = c.f;
    if (f.call) {
      const call: PairedCall = {
        tool: f.call.tool.name, layer: f.call.tool.layer ?? "call", thread: c.thread, pos: c.pos, seg: c.seg, files: fileValues(f),
        ...(c.ms !== undefined ? { ms: c.ms } : {}),
      };
      const role = callRoleOf(this.table, f.call);
      if (role) call.role = role;
      c.call = call;
      if (f.call.id !== undefined) this.of(c.thread).set(f.call.id, call);
      // the files of an item belong to the direct call it was matched to, so that call's output is classed by them
      const owner = f.call.filesOf !== undefined ? this.of(c.thread).get(f.call.filesOf) : undefined;
      if (owner) for (const v of call.files) if (!owner.files.includes(v)) owner.files.push(v);
    }
    const id = f.result?.callId;
    if (id !== undefined) c.paired = this.of(c.thread).get(id);
    else if (f.result && c.call) c.paired = c.call;
  }

  /** Called after every collector saw the fact. */
  release(c: FactCtx): void {
    const id = c.f.result?.callId;
    if (id !== undefined) this.open.get(c.thread)?.delete(id);
  }

  endThread(thread: string): void {
    this.open.delete(thread);
  }

  private of(thread: string): Map<string, PairedCall> {
    let m = this.open.get(thread);
    if (!m) this.open.set(thread, (m = new Map()));
    return m;
  }
}
