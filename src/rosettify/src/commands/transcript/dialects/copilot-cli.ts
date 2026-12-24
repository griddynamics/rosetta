/**
 * The copilot-cli dialect: Copilot CLI `~/.copilot/session-state/<id>/events.jsonl` (also written by the VS Code agent
 * host). Subagents are inline: records carry a top-level `agentId` equal to the spawning `task` call's `toolCallId`.
 * Format facts: agents/TEMP/transcript/formats-copilot.md S1; oracle-qa/README.md wins on conflict.
 * FR-TRNS-0002, 0012, 0016, 0022, 0023, 0042, 0050, 0066, 0068, 0069, 0073.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { copilotCliTable } from "../tables/copilot.js";
import { readJsonl } from "../session/jsonl.js";
import { readLines } from "../session/line-reader.js";
import { readWorkspace, yamlPathOf } from "../session/sidecars/copilot.js";
import type { Params, SessionFile, SessionFiles, ThreadInfo, Warnings } from "../types.js";
import { type CliEntry, type Shut, cliEnd, cliFacts, privOf } from "./copilot-cli-facts.js";
import { isRec, str } from "./copilot-shared.js";
import { copilotCliContext } from "./context-text.js";
import type { Dialect, RawEntry, SessionFacts } from "./types.js";

/** Base name with either separator, so Windows paths classify the same on any host. */
export const baseName = (file: string): string => file.split(/[\\/]/).pop() ?? file;

const sessionIdOf = (first: unknown): string | undefined =>
  isRec(first) && isRec(first["data"]) ? str(first["data"]["sessionId"]) : undefined;

/** The agents found by the scan: id to role, start time and the thread holding the spawning `task` call. */
interface Agents { sid: string; list: Map<string, { role?: string; start?: string; parent?: string }> }

async function scan(main: string, fallbackId: string): Promise<{ first: unknown; agents: Agents }> {
  const agents: Agents = { sid: fallbackId, list: new Map() };
  const taskOwner = new Map<string, string | undefined>();
  let first: unknown;
  let n = 0;
  for await (const l of readLines(main)) {
    let r: unknown;
    try { r = JSON.parse(l.text); } catch { continue; }
    if (!isRec(r)) continue;
    n += 1;
    if (n === 1) { first = r; agents.sid = sessionIdOf(r) ?? fallbackId; }
    const d = isRec(r["data"]) ? r["data"] : {};
    const aid = str(r["agentId"]);
    if (aid !== undefined && !agents.list.has(aid)) agents.list.set(aid, { ...(str(r["timestamp"]) !== undefined ? { start: r["timestamp"] as string } : {}) });
    if (r["type"] === "tool.execution_start" && d["toolName"] === "task" && str(d["toolCallId"]) !== undefined) taskOwner.set(d["toolCallId"] as string, aid);
    if (r["type"] === "subagent.started" && aid !== undefined && str(d["agentName"]) !== undefined) {
      const a = agents.list.get(aid);
      if (a) a.role = d["agentName"] as string;
    }
  }
  for (const [id, a] of agents.list) if (taskOwner.has(id)) a.parent = taskOwner.get(id) ?? agents.sid;
  return { first, agents };
}

async function discover(main: string, p: Params, w: Warnings): Promise<SessionFiles> {
  const { first, agents } = await scan(main, path.basename(path.dirname(main)));
  const file: SessionFile = {
    index: 0, path: main, bytes: fs.statSync(main).size, thread: agents.sid, kind: "main",
    dialect: { children: [...agents.list.keys()] },
  };
  const threads: ThreadInfo[] = [{ nativeId: agents.sid, files: [0] }];
  for (const [id, a] of agents.list) {
    threads.push({
      nativeId: id, files: [0], ...(a.parent !== undefined ? { parent: a.parent } : {}), ...(a.role !== undefined ? { role: a.role } : {}),
      ...(a.start !== undefined ? { start: a.start } : {}),
    });
  }
  const workspace = p.include_workspace_meta ? await readWorkspace("yaml", yamlPathOf(main), w) : undefined;
  return { files: [file], threads, heads: [first], ...(workspace ? { workspace } : {}) };
}

async function* read(f: SessionFile, w: Warnings): AsyncGenerator<RawEntry> {
  const hint = isRec(f.dialect) && Array.isArray(f.dialect["children"]) ? new Set(f.dialect["children"] as string[]) : new Set<string>();
  for await (const e of readJsonl(f, w)) {
    const r = e.record;
    if (!isRec(r)) { yield e; continue; }
    const aid = str(r["agentId"]);
    const d = isRec(r["data"]) ? r["data"] : {};
    const id = r["type"] === "tool.execution_complete" ? str(d["toolCallId"]) : undefined;
    const out: CliEntry = { ...e, ...(aid !== undefined ? { thread: aid } : {}), ...(id !== undefined && hint.has(id) ? { child: true } : {}) };
    yield out;
  }
}

export const copilotCliDialect: Dialect = {
  id: "copilot-cli",
  table: copilotCliTable,
  classify(first, file) {
    const base = baseName(file);
    if (/^partition-\d+\.jsonl$/.test(base) || (isRec(first) && first["type"] === "partition.created")) return "unsupported_store";
    if (!isRec(first) || first["type"] !== "session.start") return null;
    return base === "events.jsonl" ? "match" : "unsupported_store";
  },
  mainFileOf: () => null,
  sessionId: (first, file) => sessionIdOf(first) ?? path.basename(path.dirname(file)),
  discover,
  read,
  facts: cliFacts,
  contextTexts: copilotCliContext,
  endThread: cliEnd,
  endSession(st): SessionFacts {
    const all: Shut[] = [...st.threads.values()].flatMap((t) => privOf(t).shut);
    const sum = (k: "input" | "cache_read" | "cache_write" | "output"): number | undefined => {
      const v = all.map((s) => s[k]).filter((x): x is number => x !== undefined);
      return v.length > 0 ? v.reduce((a, b) => a + b, 0) : undefined;
    };
    const tokens: NonNullable<SessionFacts["tokens"]> = {};
    for (const k of ["input", "cache_read", "cache_write", "output"] as const) {
      const v = sum(k);
      if (v !== undefined) tokens[k] = v;
    }
    // the context snapshot is the last shutdown's `currentTokens` (FR-TRNS-0068)
    const lastContext = all.at(-1)?.context;
    return {
      ...(all.length > 0 ? { tokens } : {}), models: [...new Set(all.flatMap((s) => s.models))],
      ...(lastContext !== undefined ? { context_snapshot: lastContext } : {}),
    };
  },
};
