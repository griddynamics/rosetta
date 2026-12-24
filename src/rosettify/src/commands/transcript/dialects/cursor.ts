/**
 * The cursor dialect: `agent-transcripts/<id>/<id>.jsonl` plus `<id>/subagents/<sub>.jsonl`, one file per thread, linked
 * by folder nesting only. Optional session-level SQLite values (`session/sqlite.ts`) are read at discovery.
 * Format facts: agents/TEMP/transcript/formats-cursor.md; oracle-qa/README.md wins on conflict.
 * FR-TRNS-0012, 0015, 0016, 0017, 0021, 0023, 0036, 0050, 0066, 0069, 0070, 0073.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { cursorTable } from "../tables/cursor.js";
import { readJsonl } from "../session/jsonl.js";
import { readLines } from "../session/line-reader.js";
import { readCursorSqlite } from "../session/sqlite.js";
import type { SqliteValues } from "../output-types.js";
import type { Params, SessionFile, SessionFiles, ThreadInfo, Warnings } from "../types.js";
import { isRec, stampOf, str, userText } from "./cursor-content.js";
import { assistantFacts, privOf, turnEndedFacts, userFacts } from "./cursor-facts.js";
import { cursorContext } from "./context-text.js";
import type { Dialect, EntryFacts } from "./types.js";

type PathMod = Pick<typeof path, "dirname" | "basename" | "join">;

/** `<id>/subagents/<sub>.jsonl` to its main file `<id>/<id>.jsonl` and the parent thread id (FR-TRNS-0017). Separator-aware via `pm`. */
export function mainFileIn(pm: PathMod, file: string): { main: string; parentThread: string } | undefined {
  const dir = pm.dirname(file);
  if (pm.basename(dir) !== "subagents") return undefined;
  const sessionDir = pm.dirname(dir);
  const id = pm.basename(sessionDir);
  return { main: pm.join(sessionDir, `${id}.jsonl`), parentThread: id };
}

/** The `subagents` folder of a main file `<id>/<id>.jsonl`. */
export const subagentsDirOf = (pm: PathMod, main: string): string => pm.join(pm.dirname(main), "subagents");

export const stemOf = (file: string, pm: Pick<PathMod, "basename"> = path): string => pm.basename(file).replace(/\.jsonl$/, "");

async function headOf(file: string): Promise<unknown> {
  for await (const l of readLines(file)) {
    try { return JSON.parse(l.text); } catch { return undefined; }
  }
  return undefined;
}

/** Session start of a thread: the first `<timestamp>` tag of its first record, when it has one. */
function startOf(head: unknown): string | undefined {
  return isRec(head) ? stampOf(userText(head))?.iso : undefined;
}

export interface CursorSessionFiles extends SessionFiles {
  /** Session-level values of the optional SQLite source; set only when `include_sqlite` found a row (FR-TRNS-0021). */
  sqlite?: SqliteValues;
}

async function discover(main: string, p: Params, w: Warnings): Promise<CursorSessionFiles> {
  const sid = stemOf(main);
  const files: SessionFile[] = [{ index: 0, path: main, bytes: fs.statSync(main).size, thread: sid, kind: "main" }];
  const dir = subagentsDirOf(path, main);
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")).sort();
  } catch { /* no subagents */ }
  names.forEach((n, i) => {
    const f = path.join(dir, n);
    files.push({ index: i + 1, path: f, bytes: fs.statSync(f).size, thread: stemOf(f), kind: "subagent" });
  });
  const heads = await Promise.all(files.map((f) => headOf(f.path)));
  const threads: ThreadInfo[] = files.map((f, i) => {
    const start = startOf(heads[i]);
    return { nativeId: f.thread as string, files: [f.index], ...(i > 0 ? { parent: sid } : {}), ...(start !== undefined ? { start } : {}) };
  });
  const sqlite = await readCursorSqlite(sid, p, w);
  return { files, threads, heads, ...(sqlite ? { sqlite } : {}) };
}

function factsOf(e: Parameters<Dialect["facts"]>[0], st: Parameters<Dialect["facts"]>[1]): EntryFacts[] {
  const r = e.record;
  const p = privOf(st);
  let out: EntryFacts[];
  let kind: string;
  if (!isRec(r)) {
    out = [{ type: "unknown", discriminators: [], role: "metadata" }];
    kind = "unknown";
  } else {
    const role = str(r["role"]);
    const type = str(r["type"]);
    kind = role ?? type ?? "unknown";
    if (role === "user") {
      out = userFacts(r, p, cursorTable);
      kind = out[0]?.role === "prompt" ? "user-prompt" : "user";
    }
    else if (role === "assistant") out = assistantFacts(r, p, cursorTable);
    else if (role === undefined && type === "turn_ended") out = turnEndedFacts(r);
    else {
      const disc: Array<[string, string]> = role !== undefined ? [["role", role]] : type !== undefined ? [["type", type]] : [];
      out = [{ type: kind, discriminators: disc, role: "metadata" }];
    }
  }
  p.prev = kind;
  return out;
}

export const cursorDialect: Dialect = {
  id: "cursor",
  table: cursorTable,
  classify(first) {
    if (!isRec(first)) return null;
    const m = first["message"];
    const turn = (first["role"] === "user" || first["role"] === "assistant") && isRec(m) && Array.isArray(m["content"]);
    return turn || first["type"] === "turn_ended" ? "match" : null;
  },
  mainFileOf: (file) => mainFileIn(path, file) ?? null,
  sessionId: (_first, file) => stemOf(file),
  discover,
  read: (f: SessionFile, w: Warnings) => readJsonl(f, w),
  facts: factsOf,
  contextTexts: cursorContext,
  endThread: () => [],
};
