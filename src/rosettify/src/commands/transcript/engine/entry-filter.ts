/**
 * The entry filters of lookup and probes: record type (`kind`), normalized tool name (`tool`), entry role or call role
 * (`role`; FR-TRNS-0036, 0052, 0096). A tool result belongs to the call it answers, so it carries that call's tool and call
 * role. The call index is kept only when a filter needs it.
 */
import type { AgentTable, CallRole, EntryFacts } from "../dialects/types.js";
import type { RawEntry } from "../dialects/types.js";
import { callRoleOf } from "./diag/roles.js";
import { FailedOps } from "./failed-op.js";

export interface EntryFilterSpec {
  kind?: string | undefined;
  tool?: string | undefined;
  role?: string | undefined;
}

export interface EntryInfo {
  type: string;
  /** Entry roles of the entry's own facts plus the call roles of its call or of the call its result answers. */
  roles: ReadonlySet<string>;
  tools: ReadonlySet<string>;
  /** Paths the entry writes, appends, edits or creates, by any method (role `file_write`, FR-TRNS-0123). */
  written?: string[];
}

interface CallInfo {
  tool: string;
  role?: CallRole;
  /** The call spawns a subagent (tool kind `spawn`): the entry also has the entry role `spawn` (FR-TRNS-0036). */
  spawn?: true;
  layer: "call" | "item";
}

const WRITE_OPS: ReadonlySet<string> = new Set(["write", "append", "edit", "create"]);
const own = (f: EntryFacts, e: RawEntry): boolean => f.pos === undefined || f.pos === e.pos;
const NONE: ReadonlySet<string> = new Set();

export class EntryDescriber {
  private readonly calls = new Map<string, CallInfo>();
  private readonly failed = new FailedOps();

  /** `withCalls`: some filter uses `tool` or `role`. */
  constructor(private readonly table: AgentTable, private readonly withCalls: boolean) {}

  describe(e: RawEntry, facts: readonly EntryFacts[]): EntryInfo {
    const rec = e.record as { type?: unknown } | null;
    const type = facts[0]?.type ?? (rec && typeof rec === "object" && typeof rec.type === "string" ? rec.type : "unknown");
    if (!this.withCalls) return { type, roles: NONE, tools: NONE };
    const roles = new Set<string>();
    const tools = new Set<string>();
    const written: string[] = [];
    for (const f of facts) {
      if (!own(f, e)) continue;
      if (f.role !== undefined) roles.add(f.role);
      let call: CallInfo | undefined;
      if (f.call) {
        call = { tool: f.call.tool.name, layer: f.call.tool.layer ?? "call" };
        const r = callRoleOf(this.table, f.call);
        if (r) call.role = r;
        if (f.call.tool.kind === "spawn") call.spawn = true;
        if (f.call.id !== undefined) this.calls.set(f.call.id, call);
      }
      if (f.result) {
        const answered = f.result.callId !== undefined ? this.calls.get(f.result.callId) : undefined;
        call = answered ?? call;
      }
      // event roles: the entries `diagnostics.event_refs` counts (FR-TRNS-0084)
      if (f.intervention) roles.add(f.intervention.kind);
      if (this.failed.fresh(e.thread ?? "", f)) roles.add("failed_call");
      // a load fact of Claude and Copilot CLI sits at the Skill call (not at its own entry), so the call entry is the event there
      if (f.skill?.state === "loaded" && own(f, e) && f.pos === undefined) roles.add("skill_load");
      if (f.call?.tool.kind === "skill") roles.add("skill_load");
      if (f.call?.tool.kind === "spawn") roles.add("spawn_call");
      // a file written by any method, a shell redirect or heredoc included (FR-TRNS-0123)
      for (const a of f.artifacts ?? []) {
        if (a.kind !== "file" || a.op === undefined || !WRITE_OPS.has(a.op)) continue;
        roles.add("file_write");
        written.push(a.value);
      }
      if (call) {
        tools.add(call.tool);
        if (call.role) roles.add(call.role);
        if (call.spawn) roles.add("spawn");
      }
    }
    return { type, roles, tools, ...(written.length > 0 ? { written } : {}) };
  }
}

export const needsCalls = (spec: EntryFilterSpec): boolean => spec.tool !== undefined || spec.role !== undefined;

export function acceptsEntry(info: EntryInfo, spec: EntryFilterSpec): boolean {
  if (spec.kind !== undefined && info.type !== spec.kind) return false;
  if (spec.tool !== undefined && !info.tools.has(spec.tool)) return false;
  if (spec.role !== undefined && !info.roles.has(spec.role)) return false;
  return true;
}
