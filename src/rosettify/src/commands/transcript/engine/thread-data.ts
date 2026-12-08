/** Per-thread working state of the analyzer and its summary at thread end (AN section 3.7). */
import type { AdvisorUsage, TokenClasses, TokenUsage } from "../output-types.js";
import type { ThreadMeta } from "../types.js";
import type { PromptPhase, ThreadAnalysis } from "./analysis-types.js";
import { type CallRec, type ThreadEvents, addClasses, buildTurns } from "./turns.js";

export interface Open { call: CallRec; ms?: number; pos: string }
export interface ThreadData {
  id: string;
  ev: ThreadEvents;
  seg: number;
  open: Map<string, Open>;
  byModel: Map<string, TokenClasses>;
  advisor: Map<string, AdvisorUsage>;
  models: Set<string>;
  curModel?: string;
  peak?: { tokens: number; pos: string };
  first?: { input?: number; cache_read?: number; cache_write?: number; context?: number };
  firstPos?: string;
  lastPos?: string;
  /** Last tool result or injected input since the last model call (cause of a context jump). */
  cause?: string;
  minMs?: number; minIso?: string; maxMs?: number; maxIso?: string;
  prev?: { ms: number; pos: string };
  /** Longest forward step between consecutive timed entries in file order, exact ms (FR-TRNS-0069). */
  longestStep?: { ms: number; from: string; to: string };
  /** Steps to an earlier time than the entry before, in file order. */
  backwardSteps?: number;
  /** Records with role prompt, in order (FR-TRNS-0101 phases). */
  prompts: Array<{ pos: string; ms?: number }>;
  /** Creation time the format records for the thread (Codex session_meta payload). */
  created?: string;
  gaps: ThreadAnalysis["gaps"];
  compactions: ThreadAnalysis["compactions"];
  role?: string;
  /** Claude subagent meta.json values, read under include_subagent_meta (FR-TRNS-0022). */
  meta?: ThreadMeta;
  effort?: string;
  /** Agent path of the thread (Codex `session_meta.agent_path`). */
  agentPath?: string;
  sent: number; received: number; apiErrors: number; copied: number;
  /** User records with no tool result; absent when the dialect marks none (FR-TRNS-0111). */
  userRecords?: number;
  failed: { format: number; text: number };
  layerCalls: { call: number; item: number };
  layerFailed: { call: number; item: number };
  /** Operations (direct call ids) already counted as failed, so a call and its repeating item count once. */
  failedOps: Set<string>;
  /** Artifacts (kind, op, value) of direct calls by call id, until their result: a repeating item adds only what the call lacks. */
  callFiles: Map<string, Array<{ kind: string; op: string; value: string }>>;
}


export function newThreadData(id: string, role?: string, meta?: ThreadMeta): ThreadData {
  return {
    id, seg: 0, open: new Map(), byModel: new Map(), advisor: new Map(), models: new Set(), gaps: [], compactions: [], prompts: [],
    sent: 0, received: 0, apiErrors: 0, copied: 0, failed: { format: 0, text: 0 },
    layerCalls: { call: 0, item: 0 }, layerFailed: { call: 0, item: 0 }, failedOps: new Set(), callFiles: new Map(),
    ev: { starts: [], ends: [], injs: [], spawns: [], calls: [], mcs: new Map(), lastPosBySeg: [], firstPosBySeg: [] },
    ...(role !== undefined ? { role } : {}), ...(meta ? { meta } : {}),
  };
}

export function summarize(t: ThreadData, alias: string, isMain: boolean, hasOrigin: boolean): ThreadAnalysis {
  const turns = buildTurns(t.ev, hasOrigin);
  const tokens: TokenUsage[] = [...t.byModel].map(([model, c]) => ({ model, ...c }));
  const layered = t.ev.calls.some((c) => c.layer === "item");
  const out: ThreadAnalysis = {
    nativeId: t.id, alias, isMain, spawnRef: null, unlinked: false,
    models: [...t.models], turns, modelCalls: t.ev.mcs.size, tokens,
    toolCalls: t.layerCalls.call,
    failedCalls: {
      count: t.failed.format + t.failed.text,
      by_method: {
        ...(t.failed.format ? { format: t.failed.format } : {}),
        ...(t.failed.text ? { "text-heuristic": t.failed.text } : {}),
      },
    },
    msgsSent: t.sent, msgsReceived: t.received, apiErrors: t.apiErrors,
    failedTurns: turns.filter((x) => x.status === "failed" || x.status === "aborted" || x.status === "canceled").length,
    gaps: t.gaps, compactions: t.compactions, copied: t.copied,
  };
  if (t.userRecords !== undefined) out.userRecords = t.userRecords;
  if (t.created !== undefined) out.created = t.created;
  if (t.prompts.length > 0) out.promptPhases = promptPhases(t, alias);
  if (t.longestStep) out.steps = { longest: { ms: t.longestStep.ms, from: `${alias}:${t.longestStep.from}`, to: `${alias}:${t.longestStep.to}` }, backward: t.backwardSteps ?? 0 };
  else if (t.backwardSteps) out.steps = { backward: t.backwardSteps };
  if (t.advisor.size > 0) out.advisor = [...t.advisor.values()];
  if (t.role !== undefined) out.role = t.role;
  if (t.meta !== undefined) out.meta = t.meta;
  if (t.effort !== undefined) out.effort = t.effort;
  if (t.firstPos !== undefined) out.firstPos = t.firstPos;
  if (t.lastPos !== undefined) out.lastPos = t.lastPos;
  if (t.peak) out.peakContext = { tokens: t.peak.tokens, ref: `${alias}:${t.peak.pos}`, thread: t.id, pos: t.peak.pos };
  if (t.first) out.firstCall = t.first;
  if (t.minIso !== undefined) out.start = t.minIso;
  if (t.maxIso !== undefined) out.end = t.maxIso;
  if (t.minMs !== undefined && t.maxMs !== undefined) out.spanS = Math.round((t.maxMs - t.minMs) / 100) / 10;
  if (layered) {
    out.layers = {
      call: { tool_calls: t.layerCalls.call, failed_calls: t.layerFailed.call },
      item: { tool_calls: t.layerCalls.item, failed_calls: t.layerFailed.item },
    };
  }
  return out;
}

/** Tokens and spawned threads per prompt phase: index 0 before the first prompt record, i from the i-th prompt record (FR-TRNS-0101). */
function promptPhases(t: ThreadData, alias: string): PromptPhase[] {
  const out: PromptPhase[] = [{ tokens: {}, spawned: [] }, ...t.prompts.map((p) => ({ ref: `${alias}:${p.pos}`, ...(p.ms !== undefined ? { ms: p.ms } : {}), tokens: {}, spawned: [] }))];
  for (const m of t.ev.mcs.values()) addClasses((out[m.phase ?? 0] ?? out[0]!).tokens, m.tokens);
  for (const sp of t.ev.spawns) (out[sp.phase ?? 0] ?? out[0]!).spawned.push(sp.child);
  return out;
}
