/**
 * Synthetic Claude Code sessions for the claude dialect tests: a record builder and a session
 * writer (main file, `<id>/subagents/`, meta and tool-results sidecars). Content is invented
 * (NFR-TRNS-0003); ids come from `syntheticId`.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { syntheticId } from "./ids.js";

type R = Record<string, unknown>;
export const BASE_MS = Date.parse("2026-01-01T00:00:00.000Z");
export const SESSION_ID = syntheticId(1);

export interface Usage { input: number; read: number; write: number; output: number }
export const usage = (input: number, read = 0, write = 0, output = 0): Usage => ({ input, read, write, output });

/** A tool_use block. */
export const toolUse = (id: string, name: string, input: R = {}): R => ({ type: "tool_use", id, name, input });
export const textBlock = (text: string): R => ({ type: "text", text });
export const thinkingBlock = (): R => ({ type: "thinking", thinking: "", signature: "c2lnbmF0dXJl" });

let counter = 1000;

/** Builds the records of one thread file; `sec` is the clock in seconds from BASE_MS. */
export class Thread {
  readonly lines: Array<R | string> = [];
  sec = 0;
  private readonly base: R;

  constructor(readonly sidechain = false, readonly agentId?: string, sessionId = SESSION_ID) {
    this.base = {
      isSidechain: sidechain, sessionId, cwd: "/work/proj", version: "2.1.300", userType: "external",
      ...(agentId ? { agentId } : {}),
    };
  }

  tick(s = 1): this { this.sec += s; return this; }
  private iso(): string { return new Date(BASE_MS + this.sec * 1000).toISOString(); }
  private rec(type: string, body: R, over: R = {}): R {
    return { parentUuid: null, ...this.base, type, uuid: syntheticId(counter++), timestamp: this.iso(), ...body, ...over };
  }
  add(r: R | string): this { this.lines.push(r); return this; }
  /** Bookkeeping record without uuid or timestamp (last-prompt, mode, queue-operation, ...). */
  noise(type: string, body: R = {}): this { return this.add({ type, sessionId: this.base["sessionId"], ...body }); }

  /** Human prompt (main thread: origin human). */
  prompt(text: string, over: R = {}): this {
    return this.add(this.rec("user", { message: { role: "user", content: text }, promptId: "p", origin: { kind: "human" } }, over));
  }
  /** User record with no origin and no meta flag (older versions, subagent first prompt). */
  plain(text: string, over: R = {}): this {
    return this.add(this.rec("user", { message: { role: "user", content: [{ type: "text", text }] }, promptId: "p" }, over));
  }
  meta(text: string, over: R = {}): this {
    return this.add(this.rec("user", { message: { role: "user", content: text }, isMeta: true }, over));
  }
  origin(kind: string, text: string, extra: R = {}, over: R = {}): this {
    return this.add(this.rec("user", { message: { role: "user", content: text }, isMeta: true, origin: { kind, ...extra } }, over));
  }

  /** One assistant message: one record per block, same `message.id`, usage on each (the first one partial when `first` is set). */
  assistant(id: string, blocks: R[], u: Usage, o: { model?: string; first?: number; extra?: R; usageExtra?: R } = {}): this {
    blocks.forEach((b, i) => {
      const out = i === 0 && o.first !== undefined && blocks.length > 1 ? o.first : u.output;
      this.add(this.rec("assistant", {
        message: {
          id, model: o.model ?? "claude-test-1", role: "assistant", content: [b], stop_reason: "tool_use",
          usage: { input_tokens: u.input, cache_read_input_tokens: u.read, cache_creation_input_tokens: u.write, output_tokens: out, ...o.usageExtra },
        },
        requestId: `req_${id}`, ...o.extra,
      }));
      this.tick(0);
    });
    return this;
  }
  synthetic(text = "API Error"): this {
    return this.add(this.rec("assistant", {
      message: { id: syntheticId(counter++), model: "<synthetic>", role: "assistant", content: [{ type: "text", text }], stop_reason: "stop_sequence", usage: { input_tokens: 0, output_tokens: 0 } },
      isApiErrorMessage: true,
    }));
  }

  /** User record with tool_result blocks. */
  results(list: Array<{ id: string; content?: unknown; error?: boolean }>, over: R = {}): this {
    const content = list.map((x) => ({ type: "tool_result", tool_use_id: x.id, content: x.content ?? "ok", ...(x.error === undefined ? {} : { is_error: x.error }) }));
    return this.add(this.rec("user", { message: { role: "user", content } }, over));
  }
  result(id: string, content: unknown = "ok", over: R = {}, error?: boolean): this {
    return this.results([{ id, content, ...(error === undefined ? {} : { error }) }], over);
  }

  attach(type: string, body: R = {}, over: R = {}): this {
    return this.add(this.rec("attachment", { attachment: { type, ...body } }, over));
  }
  system(subtype: string, body: R = {}): this {
    return this.add(this.rec("system", { subtype, ...body }));
  }

  text(): string { return this.lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n"; }
}

export interface SubSpec {
  agentId: string;
  thread: Thread;
  /** Contents of `agent-<id>.meta.json`: an object (written as JSON) or a raw string. */
  meta?: R | string;
}

export interface ClaudeSessionSpec {
  main: Thread;
  subs?: SubSpec[];
  /** Files written under `<session>/tool-results/`. */
  toolResults?: Record<string, string>;
  sessionId?: string;
}

export interface ClaudeSession {
  dir: string;
  main: string;
  sessionId: string;
  subFile(agentId: string): string;
  cleanup(): void;
}

/** Writes the session folder: `<dir>/<id>.jsonl`, `<dir>/<id>/subagents/agent-*.jsonl` (+ meta), `<dir>/<id>/tool-results/`. */
export function writeClaudeSession(spec: ClaudeSessionSpec): ClaudeSession {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-claude-"));
  const sessionId = spec.sessionId ?? SESSION_ID;
  const main = path.join(dir, `${sessionId}.jsonl`);
  fs.writeFileSync(main, spec.main.text());
  const subDir = path.join(dir, sessionId, "subagents");
  if (spec.subs?.length) fs.mkdirSync(subDir, { recursive: true });
  for (const s of spec.subs ?? []) {
    fs.writeFileSync(path.join(subDir, `agent-${s.agentId}.jsonl`), s.thread.text());
    if (s.meta !== undefined) {
      fs.writeFileSync(path.join(subDir, `agent-${s.agentId}.meta.json`), typeof s.meta === "string" ? s.meta : JSON.stringify(s.meta));
    }
  }
  if (spec.toolResults) {
    const trDir = path.join(dir, sessionId, "tool-results");
    fs.mkdirSync(trDir, { recursive: true });
    for (const [n, c] of Object.entries(spec.toolResults)) fs.writeFileSync(path.join(trDir, n), c);
  }
  return {
    dir, main, sessionId, subFile: (id) => path.join(subDir, `agent-${id}.jsonl`),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}
