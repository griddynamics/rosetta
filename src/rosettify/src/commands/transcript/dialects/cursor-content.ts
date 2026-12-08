/** Cursor record helpers: user text, `<timestamp>` tags, tool names, artifacts, plans. Pure, no state. FR-TRNS-0036, 0050, 0066, 0069, 0080, 0082. */
import { mergeArtifacts, patchArtifacts, withRoles } from "../heuristics/artifacts.js";
import { shellArtifacts } from "../heuristics/shell.js";
import type { Artifact, ToolKind } from "../types.js";
import { type Rec, isRec, str } from "./claude-content.js";
import { cpLen } from "../engine/measure.js";
import type { AgentTable, EntryFacts } from "./types.js";

export { type Rec, firstLine, inputKeyOf, isRec, shellVerbOf, str, textShape } from "./claude-content.js";

/** Text of a user record: its `text` parts joined by a newline. */
export function userText(r: Rec): string {
  const m = r["message"];
  const content = isRec(m) ? m["content"] : undefined;
  if (!Array.isArray(content)) return "";
  return content.flatMap((p) => (isRec(p) && p["type"] === "text" && typeof p["text"] === "string" ? [p["text"]] : [])).join("\n");
}

/** Inner text of `<user_query>` (first opening tag to last closing tag), or undefined when the record has none. */
export function userQuery(text: string): string | undefined {
  const open = text.indexOf("<user_query>");
  if (open < 0) return undefined;
  const close = text.lastIndexOf("</user_query>");
  const from = open + "<user_query>".length;
  return text.slice(from, close > open ? close : undefined).trim();
}

/** Leading tag name of a text, when it starts with `<name>`. */
export function leadingTag(text: string): string | undefined {
  return /^\s*<([a-z][\w-]*)>/.exec(text)?.[1];
}

/** Every distinct wrapper tag name that opens in the text (`<name>` at the start of a line or of the text). */
export function wrapperTags(text: string): string[] {
  const seen = new Set<string>();
  for (const m of text.matchAll(/(?:^|\n)\s*<([a-z][\w-]*)>/g)) seen.add(m[1] as string);
  return [...seen];
}

/** Body of a tag, or undefined. */
export function tagBody(text: string, tag: string): string | undefined {
  const open = text.indexOf(`<${tag}>`);
  if (open < 0) return undefined;
  const from = open + tag.length + 2;
  const close = text.indexOf(`</${tag}>`, from);
  return text.slice(from, close < 0 ? undefined : close);
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const STAMP = /(?:[A-Za-z]+,\s*)?([A-Za-z]{3,9})\.?\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}):(\d{2})\s*([AaPp][Mm])\s*\(UTC(?:([+-])(\d{1,2})(?::?(\d{2}))?)?\)/;

export interface Stamp { iso: string; offset: string }

/**
 * Parses a `<timestamp>` tag value such as `Friday, Oct 2, 2026, 11:20 AM (UTC-4)` (minute resolution, local time).
 * Returns ISO-8601 UTC and the offset as written (`UTC-4`); undefined when the shape is not recognised (FR-TRNS-0069).
 */
export function parseStamp(text: string): Stamp | undefined {
  const m = STAMP.exec(text);
  if (!m) return undefined;
  const month = MONTHS[(m[1] as string).slice(0, 3).toLowerCase()];
  const hour12 = Number(m[4]);
  if (month === undefined || hour12 < 1 || hour12 > 12) return undefined;
  const hour = (hour12 % 12) + ((m[6] as string).toLowerCase() === "pm" ? 12 : 0);
  const sign = m[7] === "-" ? -1 : 1;
  const offMin = m[7] === undefined ? 0 : sign * (Number(m[8]) * 60 + Number(m[9] ?? 0));
  const ms = Date.UTC(Number(m[3]), month, Number(m[2]), hour, Number(m[5])) - offMin * 60000;
  if (!Number.isFinite(ms)) return undefined;
  const offset = m[7] === undefined ? "UTC" : `UTC${m[7]}${Number(m[8])}${m[9] !== undefined ? `:${m[9]}` : ""}`;
  return { iso: new Date(ms).toISOString(), offset };
}

/** The `<timestamp>` of a user text, parsed. */
export function stampOf(text: string): Stamp | undefined {
  const body = tagBody(text, "timestamp");
  return body === undefined ? undefined : parseStamp(body);
}

/** `<manually_attached_skills>` block: character count and the skill folder names found in its `SKILL.md` paths. */
export function skillBlock(text: string): { chars: number; names: string[] } | undefined {
  const body = tagBody(text, "manually_attached_skills");
  if (body === undefined) return undefined;
  const names = new Set<string>();
  for (const m of body.matchAll(/([^/\\\s'"`]+)[/\\]SKILL\.md/g)) names.add(m[1] as string);
  return { chars: cpLen(body), names: [...names] };
}

export interface ToolInfo { raw: string; name: string; ns?: string; kind: ToolKind; inner?: string }

/**
 * Normalizes a tool name by the table aliases. `CallMcpTool` names its server as namespace; `CallDynamicTool` names
 * the namespace and an inner tool (`toolName`): inner `Task` is a spawn, inner tools of kind plan keep that kind, the
 * rest are mcp calls. The name stays the one the file records, so counts per name match the file.
 */
export function toolOf(raw: string, input: unknown, table: AgentTable): ToolInfo {
  const name = table.toolAliases[raw] ?? raw;
  const base: ToolKind = table.toolKinds[name] ?? "other";
  const o = isRec(input) ? input : {};
  if (name === "CallMcpTool") return { raw, name, kind: "mcp", ...(str(o["server"]) !== undefined ? { ns: o["server"] as string } : {}), ...(str(o["toolName"]) !== undefined ? { inner: o["toolName"] as string } : {}) };
  if (name === "CallDynamicTool") {
    const inner = str(o["toolName"]);
    const innerKind = inner !== undefined ? table.toolKinds[inner] : undefined;
    const kind: ToolKind = innerKind === "spawn" || innerKind === "plan" ? innerKind : "mcp";
    return { raw, name, kind, ...(str(o["namespace"]) !== undefined ? { ns: o["namespace"] as string } : {}), ...(inner !== undefined ? { inner } : {}) };
  }
  return { raw, name, kind: base };
}

/**
 * Arguments of a dynamic call as an object. They are an object, or a JSON string that carries stray closing braces at
 * its end (every `Task` call of the local store): trailing `}` are dropped one at a time until it parses.
 */
export function argsOf(v: unknown): Rec | undefined {
  if (isRec(v)) return v;
  if (typeof v !== "string") return undefined;
  let s = v.trim();
  for (let i = 0; i < 4; i++) {
    try {
      const x: unknown = JSON.parse(s);
      return isRec(x) ? x : undefined;
    } catch {
      if (!s.endsWith("}")) return undefined;
      s = s.slice(0, -1).trimEnd();
    }
  }
  return undefined;
}

/** The input a tool works on: for a dynamic call its `arguments`, else the input itself when it is an object. */
export function workInput(t: ToolInfo, input: unknown): Rec {
  if (t.name === "CallDynamicTool" || t.name === "CallMcpTool") return argsOf(isRec(input) ? input["arguments"] : undefined) ?? {};
  return isRec(input) ? input : {};
}

/** Artifacts of a call from its input (FR-TRNS-0080). `input` is the raw `tool_use.input` (a string for `ApplyPatch`). */
export function callArtifacts(t: ToolInfo, input: unknown, work: Rec, table: AgentTable): Artifact[] {
  const out: Artifact[] = [];
  const key = (kind: ToolKind): string | undefined => {
    for (const k of table.toolInputKeys[kind]) if (str(work[k]) !== undefined) return work[k] as string;
    return undefined;
  };
  if (t.kind === "read" || t.kind === "write" || t.kind === "edit") {
    if (t.name === "ApplyPatch") {
      const patch = typeof input === "string" ? input : str(work["input"]);
      if (patch !== undefined) out.push(...patchArtifacts(patch));
    } else {
      const v = key(t.kind);
      if (v !== undefined) out.push({ kind: "file", value: v, op: t.name === "Delete" ? "delete" : t.kind, method: "native" });
    }
  } else if (t.kind === "shell") {
    const c = str(work["command"]);
    if (c !== undefined) out.push(...shellArtifacts(c));
  } else if (t.kind === "fetch" && key("fetch") !== undefined) out.push({ kind: "url", value: key("fetch") as string, method: "native" });
  else if (t.kind === "websearch" && key("websearch") !== undefined) out.push({ kind: "query", value: key("websearch") as string, method: "native" });
  else if (t.kind === "mcp") out.push({ kind: "mcp", value: t.ns !== undefined && t.inner !== undefined ? `${t.ns}/${t.inner}` : t.inner ?? t.name, method: "native" });
  else if (t.kind === "spawn" && str(work["subagent_type"]) !== undefined) out.push({ kind: "subagent", value: work["subagent_type"] as string, method: "native" });
  return out.length > 0 ? withRoles(mergeArtifacts(out)) : out;
}

/** The todo items of a plan call: `{id?, content, status}` objects, given as a list or as a JSON string of one (FR-TRNS-0086). */
export function todoItems(work: Rec): Array<{ id?: string; text: string; status: string }> | undefined {
  let todos: unknown = work["todos"];
  if (typeof todos === "string") {
    try { todos = JSON.parse(todos); } catch { return undefined; }
  }
  if (!Array.isArray(todos)) return undefined;
  return todos.filter(isRec).map((x) => ({
    ...(str(x["id"]) !== undefined ? { id: x["id"] as string } : {}), text: str(x["content"]) ?? "", status: str(x["status"]) ?? "pending",
  }));
}

export type Plan = NonNullable<EntryFacts["plan"]>;
