/**
 * dig pass 1 (FR-TRNS-0090-0092, 0051.AC3, 0043): reads the area's threads and the threads that precede them in
 * processing order (copy owners), each file up to the byte length fixed when the pass starts, and records for every
 * entry of the area its place (file, line, byte offset) and the facts pass 2 puts beside the record: type, role, tool,
 * artifacts, partner ref, owning ref of copied history. Entries are kept per area item, each entry under the first
 * item holding it, so overlapping items yield it once in item order.
 */
import * as fs from "node:fs";
import type { Artifact, AreaItem, Params, SessionFiles, Warnings } from "../types.js";
import type { Dialect, EntryFacts, RawEntry } from "../dialects/types.js";
import type { TranscriptError } from "../errors.js";
import { AreaMatcher } from "./area-match.js";
import { areaScope } from "./area-scope.js";
import { type CopyMark, CopyIndex } from "./copies.js";
import { runEngine, type Sink } from "./run.js";
import { checkTypes } from "./type-check.js";

export interface IndexEntry {
  thread: string;
  alias: string;
  pos: string;
  file: number;
  line: number;
  offset: number;
  type: string;
  role?: string;
  tool?: string;
  artifacts?: Artifact[];
  persisted?: { path: string; size?: number };
  copied?: string;
  copiedUnowned?: true;
  copiedHeuristic?: true;
  /** Call ids the entry issues and result ids it answers; resolved to `partner` after the read. */
  callIds: string[];
  resultIds: string[];
  partner?: string;
}

export interface DigIndex {
  /** Entries per area item, physical order. */
  groups: IndexEntry[][];
  missing: string[];
  /** Last position seen per native thread id (the end of a whole-thread item). */
  lastPos: Map<string, string>;
  /** Byte length of each file fixed at the start of the pass; pass 2 never reads past it (D11). */
  ends: Map<number, number>;
  /** The session with those lengths as read windows. */
  session: SessionFiles;
  aliasOf: (nativeId: string) => string;
}

export interface IndexSpec {
  dialect: Dialect;
  session: SessionFiles;
  params: Params;
  items: readonly AreaItem[];
  warnings: Warnings;
  /** Per-group cap: more entries than the budget can ever return are not kept. */
  cap: number;
}

const own = (f: EntryFacts, e: RawEntry): boolean => f.pos === undefined || f.pos === e.pos;

function describe(e: RawEntry, facts: readonly EntryFacts[]): Pick<IndexEntry, "type" | "role" | "tool" | "artifacts" | "persisted" | "callIds" | "resultIds"> {
  const mine = facts.filter((f) => own(f, e));
  const rec = e.record as { type?: unknown } | null;
  const type = mine[0]?.type ?? (rec && typeof rec === "object" && typeof rec.type === "string" ? rec.type : "unknown");
  // the role of the fact that carries the call or the result (a tool_use record is `tool_call`, not its `model_call`)
  const role = (mine.find((f) => (f.call || f.result) && f.role !== undefined) ?? mine.find((f) => f.role !== undefined))?.role;
  const tool = mine.find((f) => f.call)?.call?.tool.name;
  const artifacts = mine.flatMap((f) => f.artifacts ?? []);
  const persisted = mine.find((f) => f.result?.persisted)?.result?.persisted;
  const callIds = mine.flatMap((f) => (f.call?.id !== undefined ? [f.call.id] : []));
  const resultIds = mine.flatMap((f) => (f.result?.callId !== undefined ? [f.result.callId] : []));
  return {
    type, ...(role !== undefined ? { role } : {}), ...(tool !== undefined ? { tool } : {}),
    ...(artifacts.length > 0 ? { artifacts } : {}), ...(persisted ? { persisted } : {}), callIds, resultIds,
  };
}

export async function buildIndex(spec: IndexSpec): Promise<DigIndex | TranscriptError> {
  const { dialect, session, params, items, warnings } = spec;
  const sc = areaScope(session, items);
  if ("code" in sc) return sc;
  const { aliasOf, areaThreads } = sc;
  const scope = sc.scope as Set<string>;

  // one byte length per file, fixed before anything is read
  const ends = new Map<number, number>();
  for (const f of session.files) ends.set(f.index, fs.statSync(f.path).size);
  const windowed: SessionFiles = {
    ...session, files: session.files.map((f) => ({ ...f, window: { end: ends.get(f.index) as number } })),
  };

  // run A: the copy keys of the area's entries (K)
  const keys = new Set<string>();
  const kMatch = new AreaMatcher(items);
  const collect: Sink = {
    onRecord(e, facts, v, owner) {
      if (kMatch.firstMatch(v.alias(owner), e.pos, e.phys) < 0) return;
      for (const f of facts) if (f.copyKey !== undefined) keys.add(f.copyKey);
    },
  };
  await runEngine({
    dialect, session: windowed, params, warnings: { add() {}, list: () => [] }, scope: areaThreads, profile: "search", sinks: [collect],
  });

  // run B: the entries of the area, with the owner of every copy
  const matcher = new AreaMatcher(items);
  const groups: IndexEntry[][] = items.map(() => []);
  const lastPos = new Map<string, string>();
  const callPos = new Map<string, string>();
  const resultPos = new Map<string, string>();
  const sink: Sink = {
    onRecord(e, facts, v, owner, copy?: CopyMark) {
      lastPos.set(owner, e.pos);
      const alias = v.alias(owner);
      const g = matcher.firstMatch(alias, e.pos, e.phys);
      const d = describe(e, facts);
      if (areaThreads.has(owner)) {
        for (const id of d.callIds) callPos.set(`${owner}\0${id}`, e.pos);
        for (const id of d.resultIds) resultPos.set(`${owner}\0${id}`, e.pos);
      }
      if (g < 0) return;
      checkTypes(dialect.table, warnings, alias, e, facts);
      const group = groups[g] as IndexEntry[];
      if (group.length >= spec.cap) return;
      group.push({
        thread: owner, alias, pos: e.pos, file: e.file, line: e.line, offset: e.offset, ...d,
        ...(copy?.owner ? { copied: `${v.alias(copy.owner.thread)}:${copy.owner.pos}` } : {}),
        ...(copy && !copy.owner ? { copiedUnowned: true as const } : {}),
        ...(copy?.method === "heuristic" ? { copiedHeuristic: true as const } : {}),
      });
    },
  };
  await runEngine({
    dialect, session: windowed, params, warnings, scope, profile: "search", sinks: [sink],
    copies: new CopyIndex({ keep: "ref", watch: keys }),
  });
  for (const group of groups) {
    for (const x of group) {
      const partner = x.callIds.map((id) => resultPos.get(`${x.thread}\0${id}`)).find((p) => p !== undefined)
        ?? x.resultIds.map((id) => callPos.get(`${x.thread}\0${id}`)).find((p) => p !== undefined);
      if (partner !== undefined) x.partner = `${x.alias}:${partner}`;
    }
  }
  const reversed = matcher.reversed();
  if (reversed) return reversed;
  return { groups, missing: matcher.missing(), lastPos, ends, session: windowed, aliasOf };
}
