/**
 * Minimal fake dialect for engine tests. Its records are a compact synthetic format that maps
 * one-to-one onto `EntryFacts`; it uses the shared JSONL reader, so reading is the real code.
 * Synthetic content only (NFR-TRNS-0003).
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { emptyTable, type AgentTable, type Dialect, type EntryFacts } from "../../../src/commands/transcript/dialects/types.js";
import { readJsonl } from "../../../src/commands/transcript/session/jsonl.js";
import type { Artifact, Params, SessionFile, SessionFiles, ThreadInfo, ToolKind } from "../../../src/commands/transcript/types.js";

/** One fake record. `type` is the only discriminator. */
export interface FakeRec {
  type: string;
  /** thread (inline files) */
  th?: string;
  ts?: string;
  approx?: boolean;
  offset?: string;
  origin?: string;
  text?: string;
  fallback?: boolean;
  key?: string;
  status?: "ok" | "failed" | "aborted" | "canceled";
  duration_ms?: number;
  label?: string;
  id?: string;
  tool?: string;
  layer?: "call" | "item";
  mc?: string;
  failed?: "format" | "text-heuristic";
  spawn?: string;
  model?: string;
  input?: number;
  cache_read?: number;
  cache_write?: number;
  output?: number;
  reasoning?: number;
  context?: number;
  /** emit the usage fact at thread end, positioned at this record */
  deferred?: boolean;
  dir?: "sent" | "received";
  pre?: number;
  post?: number;
  cwd?: string;
  version?: string;
  effort?: string;
  role?: string;
  /** value at the second discriminator path `item.type` */
  sub?: string;
  /** tool kind, namespace, and artifacts of a `call` record */
  kind?: ToolKind;
  ns?: string;
  art?: Artifact[];
  /** spawn arguments of a `call` record (makes it a spawn) and its extra fields */
  spawnArgs?: Record<string, unknown>;
  spawnType?: string;
  /** copy handling: key shared between threads, or a dialect heuristic mark (with an optional owner thread) */
  copyKey?: string;
  copied?: boolean;
  owner?: string;
  /** result extras */
  outChars?: number;
  /** facts of a `meta`-like record: skill, rule, hook, block, intervention */
  skill?: EntryFacts["skill"];
  rule?: string;
  hook?: EntryFacts["hook"];
  block?: EntryFacts["block"];
  intervention?: EntryFacts["intervention"];
  /** Escape hatch: any further EntryFacts fields (contract §4.1 and §4.1.1); call, result and turn merge, the rest replace. */
  x?: Partial<EntryFacts>;
}

export const FAKE_TYPES = [
  "prompt", "inject", "turn_end", "call", "result", "usage", "api_error", "msg", "compact", "meta", "fact",
] as const;

export function fakeTable(): AgentTable {
  const t = emptyTable();
  t.knownTypes = {
    type: {
      prompt: "prompt", inject: "injected", turn_end: "metadata", call: "tool_call", result: "tool_result",
      usage: "model_call", api_error: "model_call", msg: "message", compact: "compaction", meta: "metadata", fact: "metadata",
    },
  };
  t.knownTypes["item.type"] = { shell: "tool_call" };
  return t;
}

function factsOf(r: FakeRec, pos: string): EntryFacts {
  const f: EntryFacts = { type: r.type, discriminators: [["type", r.type]] };
  if (r.sub !== undefined) f.discriminators.push(["item.type", r.sub]);
  if (r.th !== undefined) f.thread = r.th;
  if (r.ts !== undefined) f.time = { iso: r.ts, ...(r.approx ? { approx: true as const } : {}), ...(r.offset !== undefined ? { offset: r.offset } : {}) };
  switch (r.type) {
    case "prompt":
      f.role = "prompt";
      f.turn = {
        start: {
          prompt: r.text,
          ...(r.origin !== undefined ? { origin: r.origin } : {}),
          ...(r.key !== undefined ? { key: r.key } : {}),
          ...(r.fallback ? { fallback: true as const } : {}),
        },
      };
      break;
    case "inject":
      f.role = "injected";
      f.turn = { injected: r.label ?? "other" };
      break;
    case "turn_end":
      f.turn = {
        end: {
          ...(r.key !== undefined ? { key: r.key } : {}),
          ...(r.status !== undefined ? { status: r.status } : {}),
          ...(r.duration_ms !== undefined ? { duration_ms: r.duration_ms } : {}),
        },
      };
      break;
    case "call":
      f.role = "tool_call";
      f.call = {
        ...(r.id !== undefined ? { id: r.id } : {}),
        ...(r.mc !== undefined ? { mc: r.mc } : {}),
        tool: {
          raw: r.tool ?? "T", name: r.tool ?? "T", kind: r.kind ?? "other",
          ...(r.ns !== undefined ? { ns: r.ns } : {}), ...(r.layer ? { layer: r.layer } : {}),
        },
        ...(r.spawnArgs ? { spawn: { args: r.spawnArgs, ...(r.spawnType !== undefined ? { type: r.spawnType } : {}), ...(r.model !== undefined ? { model: r.model } : {}) } } : {}),
      };
      break;
    case "result":
      f.role = "tool_result";
      f.result = {
        ...(r.id !== undefined ? { callId: r.id } : {}),
        ...(r.failed ? { failed: { method: r.failed } } : {}),
        ...(r.spawn !== undefined ? { spawnLink: r.spawn } : {}),
        ...(r.outChars !== undefined ? { outputChars: r.outChars } : {}),
      };
      break;
    case "usage":
      f.role = "model_call";
      f.tokens = {
        key: r.key ?? pos,
        ...(r.model !== undefined ? { model: r.model } : {}),
        ...(r.input !== undefined ? { input: r.input } : {}),
        ...(r.cache_read !== undefined ? { cache_read: r.cache_read } : {}),
        ...(r.cache_write !== undefined ? { cache_write: r.cache_write } : {}),
        ...(r.output !== undefined ? { output: r.output } : {}),
        ...(r.reasoning !== undefined ? { reasoning: r.reasoning } : {}),
        ...(r.context !== undefined ? { context: r.context } : {}),
      };
      break;
    case "api_error":
      f.apiError = true;
      break;
    case "msg":
      f.role = "message";
      f.message = { dir: r.dir ?? "sent" };
      break;
    case "compact":
      f.role = "compaction";
      f.compaction = { ...(r.pre !== undefined ? { pre: r.pre } : {}), ...(r.post !== undefined ? { post: r.post } : {}) };
      break;
    case "meta":
      f.session = {
        ...(r.cwd !== undefined ? { cwd: r.cwd } : {}),
        ...(r.version !== undefined ? { version: r.version } : {}),
        ...(r.model !== undefined ? { model: r.model } : {}),
        ...(r.effort !== undefined ? { effort: r.effort } : {}),
        ...(r.role !== undefined ? { role: r.role } : {}),
      };
      break;
    default:
      break;
  }
  if (r.art) f.artifacts = r.art;
  if (r.copyKey !== undefined) f.copyKey = r.copyKey;
  if (r.copied) f.copied = { method: "heuristic", ...(r.owner !== undefined ? { owner: r.owner } : {}) };
  if (r.skill) f.skill = r.skill;
  if (r.rule !== undefined) f.rule = { path: r.rule };
  if (r.hook) f.hook = r.hook;
  if (r.block) f.block = r.block;
  if (r.intervention) f.intervention = r.intervention;
  if (r.x) {
    const { call, result, turn, ...rest } = r.x;
    Object.assign(f, rest);
    if (call) f.call = { ...(f.call as object), ...call } as NonNullable<EntryFacts["call"]>;
    if (result) f.result = { ...f.result, ...result };
    if (turn) f.turn = turn;
  }
  return f;
}

export function fakeDialect(table: AgentTable = fakeTable()): Dialect {
  return {
    id: "claude",
    table,
    classify: () => "match",
    mainFileOf: () => null,
    sessionId: (_f, p) => path.basename(p),
    discover: async () => {
      throw new Error("the fake dialect is not discovered; build the session with makeFakeSession");
    },
    read: (f: SessionFile, w) => readJsonl(f, w),
    facts(e, st) {
      const r = e.record as FakeRec;
      if (r.origin !== undefined) st.flags["hasOrigin"] = true;
      const f = factsOf(r, e.pos);
      if (r.type === "usage" && r.deferred && f.tokens) {
        const pending = (st.priv as EntryFacts[] | undefined) ?? [];
        pending.push({ ...f, pos: e.pos });
        st.priv = pending;
        return [];
      }
      return [f];
    },
    endThread: (st) => (st.priv as EntryFacts[] | undefined) ?? [],
    endSession: (s) => ({ models: [...s.threads.keys()] }),
  };
}

export interface FakeThread {
  id: string;
  parent?: string;
  start?: string;
  role?: string;
  /** Records (objects) or raw lines (strings) of the thread's file. */
  records: Array<FakeRec | string>;
}

export interface FakeSession {
  dir: string;
  session: SessionFiles;
  cleanup(): void;
}

/** Writes one JSONL file per thread (first thread = main) into a fresh temp folder. */
export function makeFakeSession(threads: FakeThread[]): FakeSession {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-fake-"));
  const files: SessionFile[] = [];
  const infos: ThreadInfo[] = [];
  threads.forEach((t, i) => {
    const p = path.join(dir, `${t.id}.jsonl`);
    const text = t.records.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("\n");
    fs.writeFileSync(p, text + "\n");
    files.push({ index: i, path: p, bytes: fs.statSync(p).size, thread: t.id, kind: i === 0 ? "main" : "subagent" });
    infos.push({
      nativeId: t.id, files: [i], ...(t.parent !== undefined ? { parent: t.parent } : {}),
      ...(t.start !== undefined ? { start: t.start } : {}), ...(t.role !== undefined ? { role: t.role } : {}),
    });
  });
  return {
    dir,
    session: { files, threads: infos, heads: files.map(() => null) },
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

export const FAKE_PARAMS: Params = {
  subcommand: "extract", agent: "claude", path: "x", level: "truncated", part: 1, large_words: 100, large_chars: 1000,
  truncate_words: 100, exclude_add: [], exclude_remove: [], budget_bytes: 25000, collapse_min: 2, top_n: 20,
  gap_seconds: 60, path_classes: [], include_sqlite: false, include_subagent_meta: false, include_tool_results: false,
  include_workspace_meta: false, regex: false, width: 160, max_matches: 50,
};
