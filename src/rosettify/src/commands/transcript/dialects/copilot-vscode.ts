/**
 * The copilot-vscode dialect: VS Code Copilot Chat `workspaceStorage/<hash>/chatSessions/<id>.jsonl` (mutation log,
 * replayed) or `<id>.json` (snapshot). Subagents are inline: a response part with `subAgentInvocationId` belongs to the
 * subagent spawned by the part whose `toolCallId` is that id. Positions: `<i>` (request) and `<i>.<j>` (part).
 * Format facts: agents/TEMP/transcript/formats-copilot.md S4; oracle-qa/README.md wins on conflict.
 * FR-TRNS-0002, 0012, 0016, 0022, 0023, 0042, 0043, 0050, 0066, 0068, 0069, 0073.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { copilotVscodeTable } from "../tables/copilot.js";
import { readWorkspace, workspaceJsonPathOf } from "../session/sidecars/copilot.js";
import type { Params, SessionFile, SessionFiles, ThreadInfo, Warnings } from "../types.js";
import { type ReqInfo, type VsEntry, reqInfo, vsFacts } from "./copilot-vscode-facts.js";
import { LOG_LISTED, type Replay, replay } from "./copilot-vscode-replay.js";
import { type Rec, isRec, isoOfMs, num, str } from "./copilot-shared.js";
import type { SessionHeader } from "../output-types.js";
import { copilotVscodeContext } from "./context-text.js";
import type { Dialect, RawEntry } from "./types.js";

const quiet: Warnings = { add() {}, list: () => [] };

/** `.json` to its `.jsonl` twin in the same folder; the path module follows the separators of the path (Windows paths on any host). */
export function twinOfWith(pm: Pick<typeof path, "dirname" | "basename" | "join">, file: string): string | null {
  return /\.json$/i.test(file) ? pm.join(pm.dirname(file), `${pm.basename(file, ".json")}.jsonl`) : null;
}
const pmOf = (file: string): typeof path => (file.includes("\\") && !file.includes("/") ? path.win32 : path);

const looksLikeSession = (v: unknown): boolean => isRec(v) && typeof v["sessionId"] === "string" && v["version"] !== undefined;

function snapshotOnDisk(file: string): unknown {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return undefined; }
}

const stemOf = (file: string): string => pmOf(file).basename(file).replace(/\.jsonl?$/i, "");

/** Request records, and the response parts of each, as the entries of one thread each (the main thread, or a subagent). */
interface Located { index: number; req: Rec; info: ReqInfo; parts: Rec[] }

function located(state: Rec | undefined): Located[] {
  const reqs = state !== undefined && Array.isArray(state["requests"]) ? state["requests"] : [];
  return reqs.flatMap((r, index) => {
    if (!isRec(r)) return [];
    return [{ index, req: r, info: reqInfo(index, r), parts: (Array.isArray(r["response"]) ? r["response"] : []).filter(isRec) }];
  });
}

/** Subagent threads: id (the spawning part's `toolCallId`), the thread of that part, the agent name and the first request time. */
function subagents(state: Rec | undefined): Map<string, { parent?: string; role?: string; start?: string }> {
  const out = new Map<string, { parent?: string; role?: string; start?: string }>();
  const owner = new Map<string, string | undefined>();
  const all = located(state);
  for (const { req, parts } of all) {
    for (const p of parts) {
      const id = str(p["toolCallId"]);
      if (id !== undefined) owner.set(id, str(p["subAgentInvocationId"]));
      const ts = num(req["timestamp"]);
      const sid = str(p["subAgentInvocationId"]);
      if (sid !== undefined && !out.has(sid)) out.set(sid, ts !== undefined ? { start: new Date(ts).toISOString() } : {});
    }
  }
  for (const { parts } of all) {
    for (const p of parts) {
      const id = str(p["toolCallId"]);
      const a = id !== undefined ? out.get(id) : undefined;
      if (id === undefined || a === undefined) continue;
      const tsd = isRec(p["toolSpecificData"]) ? p["toolSpecificData"] : {};
      const name = str(tsd["agentName"]);
      if (name !== undefined) a.role = name;
      a.parent = owner.get(id) ?? "";
    }
  }
  return out;
}

async function discover(main: string, p: Params, w: Warnings): Promise<SessionFiles> {
  const rp = await replay(main, quiet);
  const sid = (isRec(rp.state) ? str(rp.state["sessionId"]) : undefined) ?? stemOf(main);
  const agents = subagents(rp.state);
  const file: SessionFile = {
    index: 0, path: main, bytes: fs.statSync(main).size, thread: sid, kind: "main", dialect: { children: [...agents.keys()] },
  };
  const threads: ThreadInfo[] = [{ nativeId: sid, files: [0] }];
  for (const [id, a] of agents) {
    // a part whose spawning call is not in the session leaves the parent open (the engine attaches it under main)
    const parent = a.parent === undefined ? undefined : a.parent === "" ? sid : a.parent;
    threads.push({
      nativeId: id, files: [0], ...(parent !== undefined ? { parent } : {}), ...(a.role !== undefined ? { role: a.role } : {}),
      ...(a.start !== undefined ? { start: a.start } : {}),
    });
  }
  const workspace = p.include_workspace_meta ? await readWorkspace("json", workspaceJsonPathOf(main, pmOf(main)), w) : undefined;
  return { files: [file], threads, heads: [rp.head], ...(workspace ? { workspace } : {}), header: headerOf(rp) };
}

/** The session header (FR-TRNS-0113): kind 0 values, the log by kind, canceled requests after replay. */
function headerOf(rp: Replay): SessionHeader {
  const h = isRec(rp.head) && isRec(rp.head["v"]) ? rp.head["v"] : isRec(rp.head) ? rp.head : {};
  const created = num(h["creationDate"]);
  const reqs = isRec(rp.state) && Array.isArray(rp.state["requests"]) ? rp.state["requests"].filter(isRec) : [];
  const kinds = Object.values(rp.logKinds).reduce((a, n) => a + n, 0);
  return {
    ...(num(h["version"]) !== undefined ? { version: num(h["version"]) as number } : {}),
    ...(str(h["initialLocation"]) !== undefined ? { initial_location: str(h["initialLocation"]) as string } : {}),
    ...(created !== undefined ? { creation_date: isoOfMs(created) } : {}),
    ...(kinds > 0 ? { log_lines: kinds, log_kinds: rp.logKinds, log: rp.log, ...(kinds > LOG_LISTED ? { log_omitted: kinds - LOG_LISTED } : {}) } : {}),
    canceled_requests: reqs.filter((r) => r["isCanceled"] === true).length,
  };
}

function* entries(rp: Replay, f: SessionFile, children: ReadonlySet<string>): Generator<VsEntry> {
  const main = f.thread;
  for (const { index, req, info, parts } of located(rp.state)) {
    const at = rp.origins[index] ?? { line: 1, offset: 0 };
    const { response: _r, ...request } = req;
    yield {
      file: f.index, line: at.line, offset: at.offset, pos: String(index), phys: [f.index, index, -1], record: request,
      ...(main !== undefined ? { thread: main } : {}), req: info,
    };
    for (let j = 0; j < parts.length; j++) {
      const part = parts[j] as Rec;
      const owner = str(part["subAgentInvocationId"]) ?? main;
      const id = str(part["toolCallId"]);
      yield {
        file: f.index, line: at.line, offset: at.offset, pos: `${index}.${j}`, phys: [f.index, index, j], record: part, part: j,
        ...(owner !== undefined ? { thread: owner } : {}), req: info, ...(id !== undefined && children.has(id) ? { child: true } : {}),
      };
    }
  }
}

const childrenOf = (f: SessionFile): Set<string> =>
  new Set(isRec(f.dialect) && Array.isArray(f.dialect["children"]) ? (f.dialect["children"] as string[]) : []);

async function* read(f: SessionFile, w: Warnings): AsyncGenerator<RawEntry> {
  const rp = await replay(f.path, w, f.window?.end);
  if (f.window === undefined) f.lines = rp.lines;
  yield* entries(rp, f, childrenOf(f));
}

export const copilotVscodeDialect: Dialect = {
  id: "copilot-vscode",
  table: copilotVscodeTable,
  classify(first, file) {
    if (/\.jsonl$/i.test(file)) return isRec(first) && first["kind"] === 0 ? "match" : null;
    if (!/\.json$/i.test(file)) return null;
    return looksLikeSession(first) || (first === undefined && looksLikeSession(snapshotOnDisk(file))) ? "match" : null;
  },
  mainFileOf: () => null,
  twinOf: (file) => twinOfWith(pmOf(file), file),
  sessionId(first, file) {
    const v = isRec(first) && isRec(first["v"]) ? first["v"] : first;
    return (isRec(v) ? str(v["sessionId"]) : undefined) ?? stemOf(file);
  },
  discover,
  read,
  async recordAt(f, pos, memo) {
    const key = `${f.path}\u0000${f.window?.end ?? ""}`;
    let byPos = memo.get(key) as Map<string, unknown> | undefined;
    if (!byPos) {
      byPos = new Map();
      const rp = await replay(f.path, quiet, f.window?.end);
      for (const e of entries(rp, f, childrenOf(f))) byPos.set(e.pos, e.record);
      memo.set(key, byPos);
    }
    return byPos.get(pos);
  },
  facts: vsFacts,
  contextTexts: copilotVscodeContext,
  endThread: () => [],
};
