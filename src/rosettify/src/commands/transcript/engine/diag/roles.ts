/**
 * Call roles (FR-TRNS-0052). The engine, not the diagnostics, looks tools up in the table:
 * `shell:<verb>` first for a shell command, then the normalized tool name. No row: no role.
 * The registry pairs calls with results once, for every collector.
 */
import type { AgentTable, CallRole, EntryFacts } from "../../dialects/types.js";
import { scriptCalls } from "../../heuristics/code-mode.js";
import type { FactCtx, PairedCall } from "./context.js";

/** Roles in the order a script whose calls have several roles takes them. */
const ROLE_ORDER: readonly CallRole[] = ["ask_user", "wait", "sleep", "status", "plan"];

export function callRoleOf(table: AgentTable, call: NonNullable<EntryFacts["call"]>): CallRole | undefined {
  return callRoleSource(table, call)?.role;
}

/** The role and the tool that gives it: a script call with no role of its own (`call.runs`) takes the first role its calls give. */
export function callRoleSource(table: AgentTable, call: NonNullable<EntryFacts["call"]>): { role: CallRole; tool: string } | undefined {
  if (call.shellVerb !== undefined) {
    const byVerb = table.callRoles[`shell:${call.shellVerb}`];
    if (byVerb) return { role: byVerb, tool: call.tool.name };
  }
  const own = table.callRoles[call.tool.name];
  if (own) return { role: own, tool: call.tool.name };
  if (call.runs === undefined) return undefined;
  let best: { role: CallRole; tool: string } | undefined;
  for (const tool of call.runs) {
    const role = table.callRoles[tool];
    if (role && (best === undefined || ROLE_ORDER.indexOf(role) < ROLE_ORDER.indexOf(best.role))) best = { role, tool };
  }
  return best;
}

const fileValues = (f: EntryFacts): string[] =>
  (f.artifacts ?? []).filter((a) => a.kind === "file").map((a) => a.value);

/** A path token: optional `~`, `.`, `..` or a relative first segment, then one or more `/segment`; unresolved variables never match. */
const PATH_TOKEN = /(?<![\w@.\-+$])(?:~|[\w@.\-+]+)?(?:\/[\w@.\-*+]+)+/g;
const EXPLICIT = ["file_path", "path", "notebook_path", "filePath"];
const COMMAND = ["command", "cmd", "pattern"];
const tokens = (text: string): string[] => [...text.matchAll(PATH_TOKEN)].map((m) => m[0]).filter((t) => t.length > 2);

/**
 * Paths that class a call's output (FR-TRNS-0075): an explicit path field of the input; a skill-load call the skill's
 * SKILL.md; else the path tokens of its
 * `command` or `pattern`; a raw (non-JSON) input is itself the command. Prose fields (prompts, messages, URLs) never class a call.
 * Undefined when the input names no path (the call's file artifacts then decide).
 */
export function classPathsOf(f: EntryFacts): string[] | undefined {
  const key = f.call?.inputKey;
  if (key === undefined) return undefined;
  let input: unknown;
  try { input = JSON.parse(key); } catch { input = key; }
  if (input !== null && typeof input === "object" && !Array.isArray(input)) {
    const o = input as Record<string, unknown>;
    for (const k of EXPLICIT) if (typeof o[k] === "string" && o[k] !== "") return [o[k] as string];
    // a skill-load call is classed as the skill it loads
    if (f.call?.tool.kind === "skill" && typeof (o["skill"] ?? o["name"]) === "string") return [`skills/${String(o["skill"] ?? o["name"])}/SKILL.md`];
    // a command with no path token leaves the call's file artifacts to decide (`cat AGENTS.md`)
    return inputPaths(o);
  }
  const raw = typeof input === "string" ? input : key;
  // a code-mode script is classed by the commands and paths of its tool calls, not by other literals (`workdir`, FR-TRNS-0119)
  const calls = scriptCalls(raw);
  if (calls.length > 0) {
    const out: string[] = [];
    for (const c of calls) out.push(...(inputPaths(c.args) ?? []));
    return out.length > 0 ? out : undefined;
  }
  const all = tokens(raw);
  return all.length > 0 ? all : undefined;
}

/** Paths of one parsed input object: an explicit path field, else the path tokens of its command or pattern. */
function inputPaths(o: Record<string, unknown>): string[] | undefined {
  for (const k of EXPLICIT) if (typeof o[k] === "string" && o[k] !== "") return [o[k] as string];
  for (const k of COMMAND) {
    const v = Array.isArray(o[k]) && o[k].every((x) => typeof x === "string") ? (o[k] as string[]).join(" ") : o[k];
    if (typeof v !== "string") continue;
    const t = tokens(v);
    return t.length > 0 ? t : undefined;
  }
  return undefined;
}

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
      const src = callRoleSource(this.table, f.call);
      if (src) {
        call.role = src.role;
        if (src.tool !== call.tool) call.roleTool = src.tool;
      }
      const cp = classPathsOf(f);
      if (cp !== undefined) call.classPaths = cp;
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
