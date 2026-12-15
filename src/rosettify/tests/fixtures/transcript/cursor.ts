/**
 * Synthetic Cursor sessions for the cursor dialect tests: a record builder, a session writer
 * (`agent-transcripts/<id>/<id>.jsonl` + `<id>/subagents/`) and a `state.vscdb` builder. Content is invented
 * (NFR-TRNS-0003); ids come from `syntheticId`.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { syntheticId } from "./ids.js";

type R = Record<string, unknown>;
export const SESSION_ID = syntheticId(101);
export const subId = (n: number): string => syntheticId(200 + n);

/** The `<timestamp>` text Cursor writes: weekday, month, day, year, 12-hour clock, offset. Weekday is not read by the parser. */
export const stamp = (month: string, day: number, year: number, clock: string, offset = "UTC-4"): string =>
  `Someday, ${month} ${day}, ${year}, ${clock} (${offset})`;

export const textPart = (text: string): R => ({ type: "text", text });
export const toolPart = (name: string, input: unknown): R => ({ type: "tool_use", name, input });
/** `CallDynamicTool` whose `arguments` is a JSON string with one stray closing brace, as in the local store. */
export const dynamicTask = (prompt: string, extra: R = {}): R =>
  toolPart("CallDynamicTool", { namespace: "cursor", toolName: "Task", arguments: `${JSON.stringify({ description: "d", subagent_type: "explore", model: "fast", run_in_background: false, prompt, ...extra })}}` });

export interface PromptOpts {
  stamp?: string;
  /** Extra wrapper tags written before the query, `[tag, body]`. */
  wrappers?: Array<[string, string]>;
}

/** Builds the records of one thread file. */
export class CursorThread {
  readonly lines: Array<R | string> = [];

  /** A human prompt: wrappers, an optional `<timestamp>`, then `<user_query>`. */
  prompt(text: string, o: PromptOpts = {}): this {
    const parts = (o.wrappers ?? []).map(([t, b]) => `<${t}>\n${b}\n</${t}>`);
    if (o.stamp !== undefined) parts.push(`<timestamp>${o.stamp}</timestamp>`);
    parts.push(`<user_query>\n${text}\n</user_query>`);
    this.lines.push({ role: "user", message: { content: [textPart(parts.join("\n"))] } });
    return this;
  }

  /** A user record with no query: wrapper tags only, or a plain string. */
  wrapper(tag: string, body: string, o: { stamp?: string } = {}): this {
    const parts = [`<${tag}>\n${body}\n</${tag}>`];
    if (o.stamp !== undefined) parts.push(`<timestamp>${o.stamp}</timestamp>`);
    this.lines.push({ role: "user", message: { content: [textPart(parts.join("\n"))] } });
    return this;
  }

  plainUser(text: string): this {
    this.lines.push({ role: "user", message: { content: [textPart(text)] } });
    return this;
  }

  say(text: string): this {
    this.lines.push({ role: "assistant", message: { content: [textPart(text)] } });
    return this;
  }

  assistant(parts: R[]): this {
    this.lines.push({ role: "assistant", message: { content: parts } });
    return this;
  }

  tool(name: string, input: unknown): this {
    return this.assistant([toolPart(name, input)]);
  }

  turnEnded(status: string, error?: string): this {
    this.lines.push({ type: "turn_ended", status, ...(error !== undefined ? { error } : {}) });
    return this;
  }

  raw(line: R | string): this {
    this.lines.push(line);
    return this;
  }

  text(): string {
    return this.lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n";
  }
}

export interface CursorSession {
  root: string;
  /** `<root>/projects/<enc>/agent-transcripts/<id>` */
  dir: string;
  main: string;
  subs: string[];
  cleanup(): void;
}

/** Writes a parent session with subagent files (named by `subId`). */
export function writeCursorSession(main: CursorThread, subs: CursorThread[] = [], id = SESSION_ID): CursorSession {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-cursor-"));
  const dir = path.join(root, "projects", "work-proj", "agent-transcripts", id);
  fs.mkdirSync(path.join(dir, "subagents"), { recursive: true });
  const mainPath = path.join(dir, `${id}.jsonl`);
  fs.writeFileSync(mainPath, main.text());
  const paths = subs.map((s, i) => {
    const f = path.join(dir, "subagents", `${subId(i + 1)}.jsonl`);
    fs.writeFileSync(f, s.text());
    return f;
  });
  return { root, dir, main: mainPath, subs: paths, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

// --- state.vscdb ------------------------------------------------------------------------------------------------

export interface DbSession {
  id: string;
  model?: string;
  contextPct?: number;
  createdAt?: number;
  lastUpdatedAt?: number;
  /** `toolFormerData` of each bubble. */
  tools?: Array<{ result?: string; error?: string; status?: string }>;
  /** Write the header row; false leaves only `composerData`. */
  header?: boolean;
}

export const sqliteAvailable = async (): Promise<boolean> => {
  try {
    const spec = "node:sqlite";
    await import(spec);
    return true;
  } catch {
    return false;
  }
};

export interface StateDb {
  dir: string;
  file: string;
  /** Closes the writer; with `checkpoint` the WAL is folded into the main file and removed first. */
  close(checkpoint?: boolean): void;
  cleanup(): void;
}

/** Builds a WAL-mode `state.vscdb` with the Cursor tables; the writer stays open until `close` so `-wal` and `-shm` exist. */
export async function buildStateDb(sessions: DbSession[]): Promise<StateDb> {
  const spec = "node:sqlite";
  const { DatabaseSync } = (await import(spec)) as { DatabaseSync: new (f: string) => { exec(s: string): void; prepare(s: string): { run(...a: unknown[]): unknown }; close(): void } };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-vscdb-"));
  const file = path.join(dir, "state.vscdb");
  const db = new DatabaseSync(file);
  db.exec("pragma journal_mode=wal");
  db.exec("create table composerHeaders (composerId text primary key, workspaceId text, createdAt integer, lastUpdatedAt integer, isArchived integer, isSubagent integer, recency integer, checkpointAt integer, value text, subagentTypeName text)");
  db.exec("create table cursorDiskKV (key text unique on conflict replace, value blob)");
  for (const s of sessions) {
    if (s.header !== false) {
      db.prepare("insert into composerHeaders (composerId, workspaceId, createdAt, lastUpdatedAt, isArchived, isSubagent, value, subagentTypeName) values (?, ?, ?, ?, 0, 0, ?, '')")
        .run(s.id, "ws", s.createdAt ?? null, s.lastUpdatedAt ?? null, JSON.stringify({ composerId: s.id, ...(s.contextPct !== undefined ? { contextUsagePercent: s.contextPct } : {}) }));
    }
    db.prepare("insert into cursorDiskKV (key, value) values (?, ?)").run(
      `composerData:${s.id}`, JSON.stringify({ composerId: s.id, ...(s.model !== undefined ? { modelConfig: { modelName: s.model } } : {}), usageData: {} }),
    );
    (s.tools ?? []).forEach((t, i) => {
      db.prepare("insert into cursorDiskKV (key, value) values (?, ?)").run(`bubbleId:${s.id}:b${i}`, JSON.stringify({ bubbleId: `b${i}`, toolFormerData: { name: "t", ...t } }));
    });
    // a neighbour key just past the range: never counted
    db.prepare("insert into cursorDiskKV (key, value) values (?, ?)").run(`bubbleId:${s.id}x:b0`, JSON.stringify({ toolFormerData: { name: "t", result: "x" } }));
  }
  let closed = false;
  return {
    dir, file,
    close(checkpoint = false) {
      if (closed) return;
      closed = true;
      if (checkpoint) db.exec("pragma wal_checkpoint(truncate)");
      db.close();
    },
    cleanup() {
      if (!closed) { closed = true; db.close(); }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
