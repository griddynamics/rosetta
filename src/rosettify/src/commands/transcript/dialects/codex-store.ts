/**
 * Codex store discovery: store root, first-record scan, transitive session membership, thread files
 * and continuation joins. FR-TRNS-0015, 0016, 0017, 0042, 0050. Only line 1 of every store rollout is read;
 * the deeper read of `confirmBoundary` applies to fork children of the session only.
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { readLines } from "../session/line-reader.js";
import type { SessionFile, SessionFiles, ThreadInfo } from "../types.js";
import { type Rec, isRec, str } from "./codex-content.js";

type PathMod = Pick<typeof path, "dirname" | "basename">;

/** Nearest ancestor folder named `sessions` whose parent is `.codex`; else the folder of the main file (FR-TRNS-0015). */
export function storeRootOf(pm: PathMod, main: string): string {
  return codexStoreOf(pm, main) ?? pm.dirname(main);
}

/** Subfolder levels scanned below the rollout's own folder when it is in no `.codex/sessions` store and no `codex_root` is given. */
export const FALLBACK_DEPTH = 2;

/** The `.codex/sessions` folder above `main`, when there is one. */
export function codexStoreOf(pm: PathMod, main: string): string | undefined {
  let d = pm.dirname(main);
  for (;;) {
    const up = pm.dirname(d);
    if (pm.basename(d) === "sessions" && pm.basename(up) === ".codex") return d;
    if (up === d) return undefined;
    d = up;
  }
}

/** Facts of a rollout's first record (`session_meta`). */
export interface Head {
  path: string;
  bytes: number;
  id: string;
  sid: string;
  parent?: string;
  forkedFrom?: string;
  ordinal?: number;
  historyEnd?: number;
  ts: string;
  role?: string;
  startOrdinal?: number;
  record: unknown;
}

/** Head of a first record, or undefined when it is not a `session_meta`. */
export function headOf(file: string, bytes: number, first: unknown): Head | undefined {
  if (!isRec(first) || first["type"] !== "session_meta" || !isRec(first["payload"])) return undefined;
  const m = first["payload"];
  const id = str(m["id"]) ?? str(m["session_id"]);
  if (id === undefined) return undefined;
  const src = isRec(m["source"]) ? m["source"] : undefined;
  const sub = isRec(src?.["subagent"]) ? src["subagent"] : undefined;
  const spawn = isRec(sub?.["thread_spawn"]) ? sub["thread_spawn"] : undefined;
  const hb = isRec(m["history_base"]) ? m["history_base"] : undefined;
  const parent = str(m["parent_thread_id"]) ?? str(spawn?.["parent_thread_id"]);
  const role = str(m["agent_role"]) ?? str(spawn?.["agent_role"]) ?? str(sub?.["other"]) ?? str(m["agent_nickname"]) ?? str(spawn?.["agent_nickname"]);
  const ordinal = typeof first["ordinal"] === "number" ? first["ordinal"] : undefined;
  const end = typeof hb?.["end_ordinal_exclusive"] === "number" ? hb["end_ordinal_exclusive"] : undefined;
  const start = typeof m["subagent_history_start_ordinal"] === "number" ? m["subagent_history_start_ordinal"] : undefined;
  return {
    path: file, bytes, id, sid: str(m["session_id"]) ?? id,
    ...(parent !== undefined ? { parent } : {}), ...(str(m["forked_from_id"]) !== undefined ? { forkedFrom: m["forked_from_id"] as string } : {}),
    ...(ordinal !== undefined ? { ordinal } : {}), ...(end !== undefined ? { historyEnd: end } : {}),
    ts: str(m["timestamp"]) ?? str(first["timestamp"]) ?? "", ...(role !== undefined ? { role } : {}),
    ...(start !== undefined ? { startOrdinal: start } : {}), record: first,
  };
}

async function firstRecord(file: string): Promise<unknown> {
  for await (const l of readLines(file)) {
    try { return JSON.parse(l.text); } catch { return undefined; }
  }
  return undefined;
}

async function listRollouts(root: string, maxDepth: number): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    let entries: fs.Dirent[];
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < maxDepth) await walk(p, depth + 1); }
      else if (e.isFile() && /^rollout-.*\.jsonl$/.test(e.name)) out.push(p);
    }
  };
  await walk(root, 0);
  return out.sort();
}

/**
 * Heads of every rollout under `root`, first record only (FR-TRNS-0015). `maxDepth` bounds the walk: the fallback, when the
 * file is in no `.codex/sessions` store and no `--codex-root` was given, stays near the rollout's own folder.
 */
export async function scanStore(root: string, maxDepth = Infinity): Promise<Head[]> {
  const files = await listRollouts(root, maxDepth);
  const heads: Array<Head | undefined> = new Array(files.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let i = next++; i < files.length; i = next++) {
      const f = files[i] as string;
      try { heads[i] = headOf(f, (await fs.promises.stat(f)).size, await firstRecord(f)); } catch { /* unreadable: not found */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(16, files.length) }, worker));
  return heads.filter((h): h is Head => h !== undefined);
}

/** Heads that belong to the session of `main`: same session id, or a parent thread already in the session (transitive). */
export function sessionHeads(main: Head, all: readonly Head[]): Head[] {
  const heads = new Map<string, Head>([[main.path, main]]);
  const threads = new Set<string>([main.id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const h of all) {
      if (heads.has(h.path)) continue;
      if (h.sid === main.sid || (h.parent !== undefined && threads.has(h.parent))) {
        heads.set(h.path, h);
        threads.add(h.id);
        grew = true;
      }
    }
  }
  return [...heads.values()];
}

/** Order of a thread's files: by first ordinal, else by `session_meta` timestamp, then file name (FR-TRNS-0042). */
export function orderFiles(heads: readonly Head[]): Head[] {
  const first = (h: Head): number | undefined => h.ordinal ?? h.historyEnd;
  const byOrd = heads.every((h) => first(h) !== undefined);
  return [...heads].sort((a, b) => {
    if (byOrd && first(a) !== first(b)) return (first(a) as number) - (first(b) as number);
    if (!byOrd && a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
    return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
  });
}

/**
 * The confirmed end of the copied history of a fork child: `subagent_history_start_ordinal` counts only
 * when the file holds a record at that ordinal right after one below it (FR-TRNS-0051).
 */
export async function confirmBoundary(file: string, start: number): Promise<number | undefined> {
  if (start < 1 || start > 50000) return undefined;
  let before: number | undefined;
  for await (const l of readLines(file)) {
    if (l.line < start) continue;
    let ord: unknown;
    try {
      const rec: unknown = JSON.parse(l.text);
      ord = isRec(rec) ? (rec as Rec)["ordinal"] : undefined;
    } catch { return undefined; }
    if (typeof ord !== "number") return undefined;
    if (l.line === start) { before = ord; continue; }
    return before !== undefined && before < start && ord >= start ? start : undefined;
  }
  return undefined;
}

/** Per-file read hints the dialect keeps between `discover` and `read` (not part of the contract). */
export interface FileHint {
  /** 1-based index of the file among its thread's files (position `f<k>l<n>`). */
  k: number;
  /** First ordinal of the thread's next file: records at or above it are remembered for the overlap check. */
  nextFloor?: number;
  /** Records of earlier files at overlapping ordinals, by ordinal: the file index and a hash of the record (shared by the thread's files). */
  kept: Map<number, { k: number; h: string }>;
  boundary?: number;
}

/** The hints of a file; a file the dialect did not discover has none. */
export const hintOf = (f: SessionFile): FileHint | undefined => f.dialect as FileHint | undefined;

/** Hash of a record, to compare overlapping records without keeping them. */
export const recordHash = (record: unknown): string => createHash("sha1").update(JSON.stringify(record)).digest("hex");

export interface Assembled extends SessionFiles {}

/** Files and threads of the session (FR-TRNS-0015, 0050); `main` is the head of the given file. */
export async function assemble(main: Head, all: readonly Head[]): Promise<Assembled> {
  const byThread = new Map<string, Head[]>();
  for (const h of sessionHeads(main, all)) (byThread.get(h.id) ?? byThread.set(h.id, []).get(h.id)!).push(h);
  const threadOrder = [...byThread.keys()].filter((id) => id !== main.id).sort((a, b) => {
    const ta = (byThread.get(a) as Head[])[0] as Head;
    const tb = (byThread.get(b) as Head[])[0] as Head;
    return ta.ts === tb.ts ? (a < b ? -1 : 1) : ta.ts < tb.ts ? -1 : 1;
  });
  const files: SessionFile[] = [];
  const threads: ThreadInfo[] = [];
  const heads: unknown[] = [];
  for (const id of [main.id, ...threadOrder]) {
    const ordered = orderFiles(byThread.get(id) as Head[]);
    const kept = new Map<number, { k: number; h: string }>();
    const info: ThreadInfo = { nativeId: id, files: [] };
    const list = id === main.id ? [main, ...ordered.filter((h) => h.path !== main.path)] : ordered;
    for (const h of list) {
      const k = ordered.indexOf(h) + 1;
      const f: SessionFile = { index: files.length, path: h.path, bytes: h.bytes, thread: id, kind: h === main ? "main" : h === list[0] ? "subagent" : "continuation" };
      const next = ordered[k];
      const boundary = h.forkedFrom !== undefined && h.parent !== undefined && h.startOrdinal !== undefined && k === 1
        ? await confirmBoundary(h.path, h.startOrdinal) : undefined;
      const floor = next !== undefined ? (next.ordinal ?? next.historyEnd) : undefined;
      f.dialect = { k, kept, ...(floor !== undefined ? { nextFloor: floor } : {}), ...(boundary !== undefined ? { boundary } : {}) } satisfies FileHint;
      files.push(f);
      heads.push(h.record);
      info.files.push(f.index);
    }
    const first = ordered[0] as Head;
    if (first.parent !== undefined) info.parent = first.parent;
    const role = ordered.map((h) => h.role).find((r) => r !== undefined);
    if (role !== undefined) info.role = role;
    if (first.ts !== "") info.start = first.ts;
    threads.push(info);
  }
  return { files, threads, heads };
}
