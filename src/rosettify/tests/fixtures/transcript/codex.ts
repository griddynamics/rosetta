/**
 * Synthetic Codex rollouts for the codex dialect tests: a record builder and a store writer
 * (`<tmp>/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`, or an eval folder). Content is invented (NFR-TRNS-0003);
 * ids come from `syntheticId`.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { syntheticId } from "./ids.js";

type R = Record<string, unknown>;
export const CODEX_BASE_MS = Date.parse("2026-01-01T00:00:00.000Z");
export const idOf = (n: number): string => syntheticId(0x700 + n);

export interface ThreadOpts {
  sessionId?: string;
  parent?: string;
  forkedFrom?: string;
  startOrdinal?: number;
  /** `session_meta.source` (default `cli`, or a `thread_spawn` object when `parent` is set). */
  source?: unknown;
  role?: string;
  nickname?: string;
  /** Records carry `ordinal` (default true). */
  ordinals?: boolean;
  /** First ordinal of the file (a continuation file starts at its `history_base`). */
  firstOrdinal?: number;
  historyEnd?: number;
  version?: string;
  startSec?: number;
}

/** Builds the records of one rollout file; `sec` is the clock in seconds from CODEX_BASE_MS. */
export class CodexThread {
  readonly lines: Array<R | string> = [];
  sec: number;
  ord: number;
  private n = 0;

  constructor(readonly id: string, readonly o: ThreadOpts = {}) {
    this.sec = o.startSec ?? 0;
    this.ord = o.firstOrdinal ?? 0;
  }

  tick(s = 1): this { this.sec += s; return this; }
  private iso(): string { return new Date(CODEX_BASE_MS + this.sec * 1000).toISOString(); }
  private uid(): string { return syntheticId(0x9000 + this.n++ + Math.abs(hash(this.id)) % 0x1000 * 0x100); }
  /** Raw record: timestamp, optional ordinal, type, payload. */
  raw(type: string, payload: unknown, over: R = {}): this {
    const ordinal = this.o.ordinals === false ? {} : { ordinal: this.ord++ };
    return this.add({ timestamp: this.iso(), ...ordinal, type, payload, ...over });
  }
  add(r: R | string): this { this.lines.push(r); return this; }

  meta(extra: R = {}): this {
    const o = this.o;
    const source = o.source ?? (o.parent ? { subagent: { thread_spawn: { parent_thread_id: o.parent, depth: 1, agent_path: `/root/${o.nickname ?? "x"}` } } } : "cli");
    return this.raw("session_meta", {
      session_id: o.sessionId ?? this.id, id: this.id, timestamp: this.iso(), cwd: "/work/proj", originator: "codex_cli", cli_version: o.version ?? "0.153.0",
      source, thread_source: o.parent ? "subagent" : "user", model_provider: "test", base_instructions: { text: "base words" }, history_mode: "paginated",
      ...(o.parent ? { parent_thread_id: o.parent } : {}), ...(o.forkedFrom ? { forked_from_id: o.forkedFrom } : {}),
      ...(o.startOrdinal !== undefined ? { subagent_history_start_ordinal: o.startOrdinal } : {}),
      ...(o.role ? { agent_role: o.role } : {}), ...(o.nickname ? { agent_nickname: o.nickname } : {}),
      ...(o.historyEnd !== undefined ? { history_base: { thread_id: this.id, end_ordinal_exclusive: o.historyEnd, end_byte_offset: 0 } } : {}),
      ...extra,
    });
  }
  private pass(turn: string): R { return { internal_chat_message_metadata_passthrough: { turn_id: turn } }; }

  started(turn: string): this { return this.raw("event_msg", { type: "task_started", turn_id: turn, model_context_window: 1000 }); }
  complete(turn: string, extra: R = {}): this { return this.raw("event_msg", { type: "task_complete", turn_id: turn, ...extra }); }
  aborted(turn: string, reason = "interrupted", extra: R = {}): this { return this.raw("event_msg", { type: "turn_aborted", turn_id: turn, reason, ...extra }); }
  context(turn: string, model = "model-a", effort = "high"): this { return this.raw("turn_context", { turn_id: turn, cwd: "/work/proj", model, effort }); }
  /** The human prompt: the response message and its `UserMessage` item. */
  user(turn: string, text: string): this {
    this.raw("response_item", { type: "message", role: "user", content: [{ type: "input_text", text }], ...this.pass(turn) });
    return this.item(turn, { type: "UserMessage", id: this.uid(), content: [{ type: "text", text }] });
  }
  /** A tagged message (`<tag>text`) of role user or developer. */
  tagged(role: "user" | "developer", turn: string, tag: string, text = "x"): this {
    return this.raw("response_item", { type: "message", role, content: [{ type: "input_text", text: `<${tag}>${text}` }], ...this.pass(turn) });
  }
  say(turn: string, text: string): this {
    return this.raw("response_item", { type: "message", role: "assistant", content: [{ type: "output_text", text }], phase: "final_answer", ...this.pass(turn) });
  }
  reason(turn: string): this { return this.raw("response_item", { type: "reasoning", summary: [], encrypted_content: "e", ...this.pass(turn) }); }
  call(turn: string, callId: string, name: string, args: R, namespace?: string): this {
    return this.raw("response_item", { type: "function_call", name, arguments: JSON.stringify(args), call_id: callId, ...(namespace ? { namespace } : {}), ...this.pass(turn) });
  }
  custom(turn: string, callId: string, name: string, input: string): this {
    return this.raw("response_item", { type: "custom_tool_call", name, input, call_id: callId, status: "completed", ...this.pass(turn) });
  }
  output(turn: string, callId: string, output: unknown, custom = false): this {
    return this.raw("response_item", { type: custom ? "custom_tool_call_output" : "function_call_output", call_id: callId, output, ...this.pass(turn) });
  }
  item(turn: string, item: R): this {
    return this.raw("event_msg", { type: "item_completed", thread_id: this.id, turn_id: turn, item, completed_at_ms: 0 });
  }
  agentMessage(turn: string, author: string, recipient: string): this {
    return this.raw("response_item", { type: "agent_message", author, recipient, content: [{ type: "input_text", text: "m" }], ...this.pass(turn) });
  }
  usage(input: number, cached = 0, output = 0, reasoning = 0, extra: R = {}): R {
    return { input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: reasoning, total_tokens: input + output, ...extra };
  }
  tur(turn: string, responseId: string, u: R, extra: R = {}): this {
    return this.raw("token_usage_record", { thread_id: this.id, turn_id: turn, session_id: this.o.sessionId ?? this.id, response_id: responseId, usage: u, turn_token_usage: u, thread_token_usage: u, ...extra });
  }
  /** A `token_count` event: `total` identifies the cumulative state, `last` is the call's usage. */
  count(total: number, last: R): this {
    return this.raw("event_msg", { type: "token_count", info: { total_token_usage: { total_tokens: total }, last_token_usage: last, model_context_window: 1000 }, rate_limits: {} });
  }
  worldState(state: R): this { return this.raw("world_state", { full: true, state }); }

  text(): string { return this.lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n"; }
}

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

export interface CodexFile { thread: CodexThread; day?: string; name?: string }
export interface CodexStore {
  root: string;
  dir: string;
  /** Path of the file at the index of the `files` list given to the writer. */
  paths: string[];
  cleanup(): void;
}

/** Writes rollouts under `<tmp>/.codex/sessions/2026/09/<day>/`, or under `<tmp>/eval-run/` when `eval` is set. */
export function writeCodexStore(files: CodexFile[], o: { eval?: boolean } = {}): CodexStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-codex-"));
  const root = o.eval ? path.join(dir, "eval-run") : path.join(dir, ".codex", "sessions");
  const paths = files.map((f, i) => {
    const folder = o.eval ? root : path.join(root, "2026", "09", f.day ?? "03");
    fs.mkdirSync(folder, { recursive: true });
    const p = path.join(folder, f.name ?? `rollout-2026-09-03T00-00-${String(i).padStart(2, "0")}-${f.thread.id}.jsonl`);
    fs.writeFileSync(p, f.thread.text());
    return p;
  });
  return { root, dir, paths, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
