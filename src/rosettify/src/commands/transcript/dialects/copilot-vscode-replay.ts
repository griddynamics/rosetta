/**
 * Replay of the VS Code `chatSessions` mutation log (`.jsonl`) and read of the `.json` snapshot (FR-TRNS-0002, 0042, 0043).
 * Line 1 is a kind 0 snapshot of the whole session; kind 1 sets the value at path `k`; kind 2 takes the array at `k`,
 * cuts it to `i` when `i` is present, then extends it with `v` [copilot S4 §2]. The replayed session is held whole
 * (NFR-TRNS-0002 allows it: at most 3.1 MB per file seen).
 */
import * as fs from "node:fs";
import { malformedLineMessage, oversizeLineMessage } from "../errors.js";
import { MAX_LINE_BYTES, readLines } from "../session/line-reader.js";
import type { Warnings } from "../types.js";
import { type Rec, isRec } from "./copilot-shared.js";

export interface Origin { line: number; offset: number }

export interface Replay {
  /** The replayed session object; undefined when the file holds none. */
  state?: Rec;
  /** Where each request first appeared in the log (line and byte offset), by request index. */
  origins: Origin[];
  /** Lines of the file read (the whole file unless a window cut it). */
  lines: number;
  /** Log lines by kind and the first LOG_LISTED of them (line, kind, path head), FR-TRNS-0113. */
  log: Array<{ line: number; kind: number; path?: Array<string | number> }>;
  logKinds: Record<string, number>;
  /** First record of the file as written (the kind 0 line, or the whole `.json` object). */
  head?: unknown;
}

type Key = string | number;

const staleMessage = (): string =>
  "the mutation log cuts an array (kind 2 with `i`): replayed requests or parts may move between calls, so refs from an earlier call may point elsewhere";
const anomalyMessage = (line: number): string => `mutation log line ${line} could not be applied to the replayed session; it is skipped`;

function at(root: unknown, k: readonly Key[]): unknown {
  let o = root;
  for (const x of k) {
    if (Array.isArray(o) && typeof x === "number") o = o[x];
    else if (isRec(o) && typeof x === "string") o = o[x];
    else return undefined;
  }
  return o;
}

/** Log lines listed in the session header; the rest are counted. */
export const LOG_LISTED = 50;

/** Path keys that would reach the prototype chain; a mutation naming one is skipped as malformed. */
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const isPath = (k: unknown): k is Key[] =>
  Array.isArray(k) && k.every((x) => typeof x === "number" || (typeof x === "string" && !UNSAFE_KEYS.has(x)));

/** Applies one mutation; false when it does not fit the replayed session. */
function apply(r: Replay, rec: Rec, where: Origin, w: Warnings): boolean {
  const kind = rec["kind"];
  if (kind === 0) {
    if (!isRec(rec["v"])) return false;
    r.state = rec["v"];
    const reqs = Array.isArray(r.state["requests"]) ? r.state["requests"] : [];
    r.origins = reqs.map(() => where);
    return true;
  }
  const k = rec["k"];
  if (r.state === undefined || !isPath(k) || k.length === 0 && kind === 1) return false;
  if (kind === 1) {
    const parent = at(r.state, k.slice(0, -1));
    const last = k[k.length - 1] as Key;
    if (Array.isArray(parent) && typeof last === "number") parent[last] = rec["v"];
    else if (isRec(parent) && typeof last === "string") parent[last] = rec["v"];
    else return false;
    if (k.length === 2 && k[0] === "requests" && typeof last === "number") r.origins[last] ??= where;
    return true;
  }
  if (kind === 2) {
    const arr = at(r.state, k);
    if (!Array.isArray(arr) || !Array.isArray(rec["v"])) return false;
    const i = rec["i"];
    if (typeof i === "number") {
      arr.length = Math.min(arr.length, Math.max(0, i));
      w.add({ code: "stale_refs", message: staleMessage(), key: "stale_refs", count: 1 });
    }
    const head = k.length === 1 && k[0] === "requests";
    if (head) r.origins.length = arr.length;
    arr.push(...(rec["v"] as unknown[]));
    if (head) for (let n = r.origins.length; n < arr.length; n++) r.origins[n] = where;
    return true;
  }
  return false;
}

/** Replays a `.jsonl` log (up to byte `end` when given) or reads a `.json` snapshot. Never throws on bad content. */
export async function replay(file: string, w: Warnings, end?: number, maxLineBytes = MAX_LINE_BYTES): Promise<Replay> {
  const r: Replay = { origins: [], lines: 0, log: [], logKinds: {} };
  if (/\.json$/i.test(file)) {
    const text = await fs.promises.readFile(file, "utf8");
    r.lines = text === "" ? 0 : text.replace(/\n$/, "").split("\n").length;
    try {
      const v: unknown = JSON.parse(text);
      if (isRec(v)) {
        r.state = v;
        r.head = v;
        const reqs = Array.isArray(v["requests"]) ? v["requests"] : [];
        r.origins = reqs.map(() => ({ line: 1, offset: 0 }));
      }
    } catch {
      w.add({ code: "malformed_line", message: malformedLineMessage(1), key: "0", first_ref: "1", count: 1 });
    }
    return r;
  }
  let bad = 0;
  let firstBad = 0;
  for await (const l of readLines(file, { maxLineBytes, ...(end !== undefined ? { end } : {}) })) {
    r.lines = l.line;
    if (l.oversize !== undefined) {
      w.add({ code: "malformed_line", message: oversizeLineMessage(l.line, l.oversize, maxLineBytes), key: "0", first_ref: String(l.line), count: 1 });
      continue;
    }
    if (l.text.trim() === "") continue;
    let rec: unknown;
    try { rec = JSON.parse(l.text); } catch {
      w.add({ code: "malformed_line", message: malformedLineMessage(l.line), key: "0", first_ref: String(l.line), count: 1 });
      continue;
    }
    if (r.head === undefined) r.head = rec;
    if (isRec(rec) && typeof rec["kind"] === "number") {
      const kind = rec["kind"];
      r.logKinds[String(kind)] = (r.logKinds[String(kind)] ?? 0) + 1;
      // the path head: the first two keys of the mutation path, no values
      if (r.log.length < LOG_LISTED) r.log.push({ line: l.line, kind, ...(isPath(rec["k"]) ? { path: (rec["k"] as Key[]).slice(0, 2) } : {}) });
    }
    if (!isRec(rec) || !apply(r, rec, { line: l.line, offset: l.offset }, w)) {
      bad += 1;
      firstBad ||= l.line;
    }
  }
  if (bad > 0) w.add({ code: "anomaly", message: anomalyMessage(firstBad), key: "replay", first_ref: String(firstBad), count: bad });
  return r;
}
