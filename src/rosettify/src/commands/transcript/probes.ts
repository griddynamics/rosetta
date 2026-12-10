/**
 * Probe input (FR-TRNS-0097): load a probe list from a JSON file or an inline JSON string (or take a list as given),
 * validate it, and name the roles a filter may use. Probes are caller data: nothing here knows a probe name or pattern.
 */
import fs from "node:fs";
import path from "node:path";
import type { CallRole } from "./dialects/types.js";
import { parseArea } from "./engine/area.js";
import { compileQuery } from "./engine/search.js";
import { TranscriptError, invalidPath, invalidProbe, pathNotFound, tooManyProbes } from "./errors.js";
import type { Role, TranscriptProbe } from "./types.js";

export const MAX_PROBES = 200;

export const ENTRY_ROLES = [
  "prompt", "injected", "model_call", "tool_call", "tool_result", "message", "hook", "compaction", "spawn", "metadata",
] as const satisfies readonly Role[];
export const CALL_ROLES = ["wait", "sleep", "status", "ask_user", "plan"] as const satisfies readonly CallRole[];
/** Event roles (FR-TRNS-0084): the kinds of `diagnostics.event_refs`; `lookup --role <kind>` lists every event of the kind. */
export const EVENT_ROLES = ["interrupt", "rejected_call", "mid_turn_message", "failed_call", "skill_load", "spawn_call", "file_write"] as const;
export const KNOWN_ROLES_TEXT = [...ENTRY_ROLES, ...EVENT_ROLES, ...CALL_ROLES].join(", ");

export const isEntryRole = (r: string): boolean => (ENTRY_ROLES as readonly string[]).includes(r);
export const isCallRole = (r: string): boolean => (CALL_ROLES as readonly string[]).includes(r);
export const isEventRole = (r: string): boolean => (EVENT_ROLES as readonly string[]).includes(r);
export const isKnownRole = (r: string): boolean => isEntryRole(r) || isEventRole(r) || isCallRole(r);

const FIELDS = ["id", "pattern", "regex", "tool", "role", "area", "kind", "min", "max", "before", "after", "order_scope"] as const;

export type ProbeLoad = { probes?: TranscriptProbe[]; error?: TranscriptError };

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Validates one raw item; a string is the reason it is malformed. */
function checkItem(raw: unknown, n: number): TranscriptProbe | { who: string; reason: string } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { who: `probe ${n}`, reason: "must be an object" };
  const o = raw as Record<string, unknown>;
  const who = typeof o["id"] === "string" && o["id"].length > 0 ? o["id"] : `probe ${n}`;
  const bad = (reason: string) => ({ who, reason });
  if (typeof o["id"] !== "string" || o["id"].length === 0) return bad("id must be a non-empty string");
  if (typeof o["pattern"] !== "string" || o["pattern"].length === 0) return bad("pattern must be a non-empty string");
  for (const k of Object.keys(o)) if (!(FIELDS as readonly string[]).includes(k)) return bad(`${k} is not a probe field | valid: ${FIELDS.join(", ")}`);
  if (o["regex"] !== undefined && typeof o["regex"] !== "boolean") return bad("regex must be a boolean");
  for (const k of ["tool", "role", "kind", "before", "after"] as const) {
    if (o[k] !== undefined && (typeof o[k] !== "string" || o[k] === "")) return bad(`${k} must be a non-empty string`);
  }
  if (typeof o["role"] === "string" && !isKnownRole(o["role"])) return bad(`role ${o["role"]} is not an entry role or a call role | valid: ${KNOWN_ROLES_TEXT}`);
  for (const k of ["min", "max"] as const) if (o[k] !== undefined && !isCount(o[k])) return bad(`${k} must be a non-negative integer`);
  if (typeof o["min"] === "number" && typeof o["max"] === "number" && o["min"] > o["max"]) return bad("min is greater than max");
  if (o["before"] !== undefined && o["after"] !== undefined) return bad("before and after cannot both be given");
  if (o["order_scope"] !== undefined && o["order_scope"] !== "session" && o["order_scope"] !== "thread") return bad("order_scope must be session or thread");
  if (o["area"] !== undefined) {
    const a = o["area"];
    if (!(typeof a === "string" || (Array.isArray(a) && a.every((x) => typeof x === "string")))) return bad("area must be a string or a string list");
    const parsed = parseArea(a as string | string[]);
    if (parsed instanceof TranscriptError) return bad(`area: ${parsed.detail}`);
  }
  if (o["regex"] === true) {
    try {
      compileQuery(o["pattern"], true);
    } catch (e) {
      return bad(`pattern is not a valid regular expression: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return o as unknown as TranscriptProbe;
}

/** Name of a probe on an ordering cycle (a probe that must come before another one), or undefined. */
function cycleOf(list: readonly TranscriptProbe[]): string | undefined {
  const next = new Map<string, string[]>();
  for (const p of list) {
    if (p.before !== undefined) next.set(p.id, [...(next.get(p.id) ?? []), p.before]);
    if (p.after !== undefined) next.set(p.after, [...(next.get(p.after) ?? []), p.id]);
  }
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): string | undefined => {
    if (state.get(id) === 2) return undefined;
    if (state.get(id) === 1) return id;
    state.set(id, 1);
    for (const n of next.get(id) ?? []) {
      const c = visit(n);
      if (c !== undefined) return c;
    }
    state.set(id, 2);
    return undefined;
  };
  for (const p of list) {
    const c = visit(p.id);
    if (c !== undefined) return c;
  }
  return undefined;
}

/** Reads `probes` (a list, inline JSON, or a file path) and validates it (FR-TRNS-0097). An absent or empty list gives no probes. */
export function loadProbes(input: unknown): ProbeLoad {
  if (input === undefined || input === null || input === "") return {};
  let value: unknown = input;
  if (typeof input === "string") {
    const text = input.trim();
    let raw = text;
    if (!text.startsWith("[")) {
      const file = path.resolve(text);
      try {
        raw = fs.readFileSync(file, "utf8");
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") return { error: pathNotFound("probes", text) };
        return { error: invalidPath("probes", text, e instanceof Error ? e.message : String(e)) };
      }
    }
    try {
      value = JSON.parse(raw);
    } catch {
      return { error: invalidProbe("probes", "is not valid JSON; give a JSON list of probes") };
    }
  }
  if (!Array.isArray(value)) return { error: invalidProbe("probes", "must be a list of probes") };
  if (value.length > MAX_PROBES) return { error: tooManyProbes(value.length, MAX_PROBES) };
  if (value.length === 0) return {};
  const list: TranscriptProbe[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const r = checkItem(value[i], i + 1);
    if ("who" in r) return { error: invalidProbe(r.who, r.reason) };
    if (ids.has(r.id)) return { error: invalidProbe(r.id, "is used by more than one probe") };
    ids.add(r.id);
    list.push(r);
  }
  for (const p of list) {
    const other = p.before ?? p.after;
    if (other !== undefined && !ids.has(other)) return { error: invalidProbe(p.id, `names ${other} in ${p.before !== undefined ? "before" : "after"}, which is not a probe id`) };
  }
  const cyc = cycleOf(list);
  if (cyc !== undefined) return { error: invalidProbe(cyc, "is on an ordering cycle") };
  return { probes: list };
}
