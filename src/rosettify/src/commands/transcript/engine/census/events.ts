/**
 * Any kind of thing in a session as one list (FR-TRNS-0139): `lookup --what tool:Bash,text`. The census pushes every event
 * here with all names it can be asked by; the caller's filters decide what is kept, so memory follows the answer.
 */
import { compileQuery } from "../search.js";
import type { At } from "./census.js";
import { nameTest } from "./name-test.js";

/** Kinds with their meaning, as the help lists them. */
export const EVENT_KINDS = {
  prompt: "prompts of the user, or the brief of a subagent", text: "texts the model wrote", tool: "every tool call, by tool name", mcp: "calls of MCP tools, by tool or server",
  spawn: "calls that start a subagent, by tool, title or role", wait: "calls that wait or sleep", result: "tool results, by tool", error: "failed calls, by tool",
  injected: "other texts put into the context, by source", skill: "skill loads", hook: "hook runs, by event, name or command", message: "messages between agents, by peer",
  file: "file operations, by path", response: "model responses with token classes, by model", compaction: "context compactions", intervention: "interrupts, rejected calls, mid-turn messages", record: "log records, by type or subtype (unknown ones too)",
} as const;
export type EventKind = keyof typeof EVENT_KINDS;
/** `all` tells the story once: views of a call, results, files, responses and raw records are asked by name. */
const STORY: readonly EventKind[] = ["prompt", "text", "tool", "error", "injected", "skill", "message", "compaction", "intervention"];
/** Texts up to this width are one line; wider ones keep their line breaks, for reading a prompt. */
const ONE_LINE = 400;

export interface Event extends At {
  ms?: number;
  kinds: readonly EventKind[];
  /** Names it can be asked by; the first one is shown. */
  names: string[];
  text: string;
  s?: number;
  in_chars?: number;
  out_chars?: number;
  failed?: true;
  tokens?: { input?: number; cache_read?: number; cache_write?: number; cache_write_1h?: number; output?: number; context?: number };
}
export interface Kept extends Event { what: EventKind }

export interface WhatItem { kind: EventKind; test?: (names: readonly string[]) => boolean }

/** Reads `tool:Bash`, `file:*.md`, `text`, `all`; the first unknown kind is returned as a string. */
export function parseWhat(items: readonly string[]): WhatItem[] | { unknown: string } {
  const out: WhatItem[] = [];
  for (const it of items) {
    const i = it.indexOf(":");
    const kind = i < 0 ? it : it.slice(0, i);
    const name = i < 0 ? "" : it.slice(i + 1);
    if (kind !== "all" && !(kind in EVENT_KINDS)) return { unknown: kind };
    for (const k of kind === "all" ? STORY : [kind as EventKind]) out.push({ kind: k, ...(name !== "" ? { test: nameTest(name) } : {}) });
  }
  return out;
}

export class EventList {
  readonly rows: Kept[] = [];
  private readonly re?: RegExp;

  constructor(private readonly want: readonly WhatItem[], private readonly width: number, query?: string, regex = false) {
    if (query !== undefined && query !== "") this.re = compileQuery(query, regex);
  }

  wants(kind: EventKind): boolean {
    return this.want.some((w) => w.kind === kind);
  }

  /** Keeps the event when a wanted kind and name fit and the query matches its whole text; returns it, so a result can complete a call. */
  push(e: Event, searched?: string): Kept | undefined {
    // the first kind of the event that is wanted names the row: the most telling one comes first
    const fits = (k: EventKind): boolean => this.want.some((w) => w.kind === k && (w.test === undefined || w.test(e.names)));
    const hit = e.kinds.find(fits);
    if (!hit) return undefined;
    let from = 0;
    if (this.re) {
      this.re.lastIndex = 0;
      const m = this.re.exec(e.text);
      if (m && m.index + m[0].length > this.width) from = Math.max(0, m.index - Math.floor(this.width / 3));
      else if (!m && !this.re.test(`${e.names.join("\n")}\n${searched ?? ""}`)) return undefined;
    }
    const row: Kept = { ...e, what: hit, text: this.cut(e.text, from) };
    this.rows.push(row);
    return row;
  }

  private cut(text: string, from: number): string {
    const part = text.slice(from, from + this.width * 4);
    const s = this.width > ONE_LINE ? part.trim() : part.replace(/\s+/g, " ").trim();
    const more = from + this.width < text.length && s.length > this.width;
    return Buffer.from(`${from > 0 ? "..." : ""}${s.slice(0, this.width)}${more ? "..." : ""}`).toString();
  }
}
