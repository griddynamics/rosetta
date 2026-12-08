/** Helpers shared by the two copilot dialects: tool naming, native artifacts, fact scaffolding. Pure. FR-TRNS-0036, 0080, 0082. */
import { countWords } from "../engine/measure.js";
import { mergeArtifacts, patchArtifacts, withRoles } from "../heuristics/artifacts.js";
import { shellArtifacts } from "../heuristics/shell.js";
import type { Artifact, ToolKind } from "../types.js";
import { type Rec, firstLine, inputKeyOf, isRec, shellVerbOf, str, textShape } from "./claude-content.js";
import type { AgentTable, EntryFacts } from "./types.js";

export { firstLine, inputKeyOf, isRec, shellVerbOf, str, textShape };
export type { Rec };

export const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

export function newFact(type: string, extra: Partial<EntryFacts> = {}): EntryFacts {
  return { type, discriminators: [], ...extra };
}

export interface Tool { raw: string; name: string; ns?: string; kind: ToolKind }

/** Normalizes a tool: an MCP tool is `mcp__<server>__<tool>` (server and tool as the format names them, or by the `mcp_` id prefix). */
export function toolOf(raw: string, table: AgentTable, mcp?: { server?: string | undefined; tool?: string | undefined }): Tool {
  const name = table.toolAliases[raw] ?? raw;
  if (mcp?.server !== undefined && mcp.tool !== undefined) return { raw, name: `mcp__${mcp.server}__${mcp.tool}`, ns: mcp.server, kind: "mcp" };
  const m = /^mcp_([^_]+)_(.+)$/.exec(name);
  if (m) return { raw, name: `mcp__${m[1]}__${m[2]}`, ns: m[1] as string, kind: "mcp" };
  return { raw, name, kind: table.toolKinds[name] ?? "other" };
}

/** Strings of a value that is a string or a list of strings. */
export function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export function parseArgs(raw: unknown): Rec {
  if (isRec(raw)) return raw;
  if (typeof raw !== "string") return {};
  try {
    const v: unknown = JSON.parse(raw);
    return isRec(v) ? v : {};
  } catch { return {}; }
}

/**
 * Artifacts of a call from its own input (native), apply-patch headers (patch), the shell hints the CLI supplies
 * (`shellToolInfo`, format) and shell command parsing (shell-heuristic).
 */
export function callArtifacts(t: Tool, args: Rec, table: AgentTable, hint?: Rec): Artifact[] {
  const out: Artifact[] = [];
  const keys = table.toolInputKeys[t.kind] ?? [];
  const first = (): string | undefined => keys.map((k) => str(args[k])).find((x) => x !== undefined);
  if (/apply_?patch/i.test(t.name)) {
    const patch = str(args["input"]) ?? str(args["patch"]);
    if (patch !== undefined) out.push(...patchArtifacts(patch));
  } else if (t.kind === "read" || t.kind === "write" || t.kind === "edit") {
    const p = first();
    if (p !== undefined) out.push({ kind: "file", value: p, op: t.kind, method: "native" });
  } else if (t.kind === "list" || t.kind === "search") {
    for (const k of keys) for (const p of strings(args[k])) out.push({ kind: "file", value: p, op: t.kind, method: "native" });
  } else if (t.kind === "shell") {
    const cmd = str(args["command"]);
    if (cmd !== undefined) out.push(...shellArtifacts(cmd));
    const paths = strings(hint?.["possiblePaths"]);
    const op = hint?.["hasWriteFileRedirection"] === true ? "write" : "read";
    for (const p of paths) out.push({ kind: "file", value: p, op, method: "format" });
  } else if (t.kind === "fetch") {
    for (const k of keys) for (const u of strings(args[k])) out.push({ kind: "url", value: u, method: "native" });
  } else if (t.kind === "websearch") {
    const q = str(args["query"]);
    if (q !== undefined) out.push({ kind: "query", value: q, method: "native" });
  } else if (t.kind === "mcp") out.push({ kind: "mcp", value: t.name, method: "native" });
  else if (t.kind === "spawn") {
    const a = str(args["agent_type"]) ?? str(args["agentName"]);
    if (a !== undefined) out.push({ kind: "subagent", value: a, method: "native" });
  }
  const layered = out.map((a) => ({ ...a, layer: "call" as const }));
  return layered.length > 0 ? withRoles(mergeArtifacts(layered)) : layered;
}

/** Times: ISO of an epoch-ms number. */
export const isoOfMs = (ms: number): string => new Date(ms).toISOString();

/** Plan items of a todo list of either store (`manage_todo_list`: `title`/`status`). */
export function planSnapshot(list: unknown): NonNullable<EntryFacts["plan"]> {
  const items = (Array.isArray(list) ? list : []).filter(isRec).map((x) => {
    const id = x["id"];
    return {
      ...(typeof id === "number" || typeof id === "string" ? { id: String(id) } : {}),
      text: str(x["title"]) ?? str(x["content"]) ?? str(x["text"]) ?? "", status: str(x["status"]) ?? "not-started",
    };
  });
  return { mode: "snapshot", items };
}

/** The spawn description of a subagent call (prompt words; mode is not recorded by either store). */
export function spawnOf(type: string | undefined, prompt: string | undefined, model?: string): NonNullable<NonNullable<EntryFacts["call"]>["spawn"]> {
  return {
    args: {}, ...(type !== undefined ? { type } : {}), ...(model !== undefined ? { model } : {}),
    ...(prompt !== undefined ? { promptWords: countWords(prompt) } : {}),
  };
}
