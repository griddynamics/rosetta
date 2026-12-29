/**
 * What the log itself holds (FR-TRNS-0131): record types, field names with their values, and lists of names (tools, skills,
 * servers, agent types offered). Read from the raw records only: nothing here depends on a list of known names.
 */
import type { AgentTable, EntryFacts } from "../../dialects/types.js";

const MAX_DEPTH = 3;
const MAX_FIELDS = 3_000;
const MAX_VALUES = 12;
const MAX_NAMES = 2_000;
const VALUE_CHARS = 60;
const KEY = /^[A-Za-z_][\w-]{0,40}$/;
const ID = /^(?=.*\d)[0-9a-zA-Z_:.-]{16,}$/;
const HEX_ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$|^[0-9a-f]{12,}$/i;
const TIME = /^\d{4}-\d\d-\d\d[T ]\d\d:/;
const NAME = /^(?![/~])[\w@:.\-/]+(?: [\w@:.\-/]+){0,2}$/;

export interface RecordRow { type: string; subtype: string; count: number; listed: boolean; thread: string; pos: string }
/** `values` is kept while the field has few distinct short values; `kind` then says what they are when it has not. */
export interface FieldRow { field: string; records: number; values?: Map<string, number>; kind: string; min?: number; max?: number }
export interface NamesRow { list: string; records: number; names: Set<string> }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Model text and call data are content, not environment: their inner fields are not listed. */
const DATA = new Set(["tool_call", "tool_result", "model_call"]);

export class Inventory {
  readonly records = new Map<string, RecordRow>();
  readonly fields = new Map<string, FieldRow>();
  readonly names = new Map<string, NamesRow>();

  constructor(private readonly table: AgentTable) {}

  record(thread: string, pos: string, facts: readonly EntryFacts[], record: unknown): void {
    const disc = facts[0]?.discriminators ?? [];
    const known = (d: readonly [string, string]): boolean => this.table.knownTypes[d[0]]?.[d[1]] !== undefined;
    const type = disc[0]?.[1] ?? facts[0]?.type ?? "unknown";
    const subtype = disc.slice(1).map((d) => d[1]).join("+");
    const k = `${type}\0${subtype}`;
    const row = this.records.get(k);
    if (row) row.count += 1;
    else this.records.set(k, { type, subtype, count: 1, listed: disc.length > 0 && disc.every(known), thread, pos });
    if (!isObj(record)) return;
    const data = facts.some((f) => f.role !== undefined && DATA.has(f.role));
    const seen = new Set<string>();
    this.walk(record, "", 1, seen);
    if (!data) this.lists(record, subtype || type, 1);
  }

  private walk(o: Record<string, unknown>, at: string, depth: number, seen: Set<string>): void {
    for (const [key, v] of Object.entries(o)) {
      const path = at + (KEY.test(key) ? key : "*");
      if (isObj(v) && depth < MAX_DEPTH) { this.walk(v, `${path}.`, depth + 1, seen); continue; }
      const once = !seen.has(path);
      seen.add(path);
      this.field(path, v, once);
    }
  }

  private field(path: string, v: unknown, once: boolean): void {
    let f = this.fields.get(path);
    if (!f) {
      if (this.fields.size >= MAX_FIELDS) return;
      this.fields.set(path, (f = { field: path, records: 0, kind: "", values: new Map() }));
    }
    if (once) f.records += 1;
    if (v === null || v === undefined) return;
    if (typeof v === "number") {
      f.kind = "number";
      f.min = Math.min(f.min ?? v, v);
      f.max = Math.max(f.max ?? v, v);
      delete f.values;
      return;
    }
    if (typeof v === "object") { f.kind = Array.isArray(v) ? "list" : "object"; delete f.values; return; }
    const s = String(v);
    if (!f.values) return;
    if (TIME.test(s)) { f.kind = "time"; delete f.values; return; }
    if (HEX_ID.test(s) || (ID.test(s) && !s.includes("claude") && !/^[a-z]+(-[\w.]+)+$/i.test(s))) { f.kind = "id"; delete f.values; return; }
    if (s.length > VALUE_CHARS || s.includes("\n")) { f.kind = "text"; delete f.values; return; }
    const n = f.values.get(s);
    if (n === undefined && f.values.size >= MAX_VALUES) { f.kind = "varies"; delete f.values; return; }
    f.values.set(n === undefined ? Buffer.from(s).toString() : s, (n ?? 0) + 1);
  }

  /** Lists of names: strings, or objects with a `name`. */
  private lists(o: Record<string, unknown>, at: string, depth: number): void {
    for (const [key, v] of Object.entries(o)) {
      if (!KEY.test(key)) continue;
      if (isObj(v)) { if (depth < MAX_DEPTH + 1) this.lists(v, `${at}.${key}`, depth + 1); continue; }
      if (!Array.isArray(v) || v.length === 0) continue;
      const names = v.map((x) => (typeof x === "string" ? x : isObj(x) && typeof x["name"] === "string" ? x["name"] : undefined));
      if (!names.every((n): n is string => n !== undefined && n.length <= VALUE_CHARS && NAME.test(n) && !HEX_ID.test(n))) continue;
      const list = `${at}.${key}`;
      let r = this.names.get(list);
      if (!r) this.names.set(list, (r = { list, records: 0, names: new Set() }));
      r.records += 1;
      for (const n of names) if (r.names.size < MAX_NAMES) r.names.add(n);
    }
  }
}
