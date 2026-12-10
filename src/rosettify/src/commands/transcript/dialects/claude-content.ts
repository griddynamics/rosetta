/** Claude record helpers: content text, tool call parts. Pure, no state. FR-TRNS-0036, 0052, 0075, 0078, 0079, 0080. */
import { fileRoleOf, mergeArtifacts, withRoles } from "../heuristics/artifacts.js";
import { shellArtifacts } from "../heuristics/shell.js";
import { collapseSpace, countLines, countWords, cpLen } from "../engine/measure.js";
import type { AgentTable, EntryFacts } from "./types.js";
import type { Artifact, ToolKind } from "../types.js";

export type Rec = Record<string, unknown>;
export const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
export const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** Text of a message content: a string, or the `text` blocks of a list. */
export function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap((b) => (isRec(b) && b["type"] === "text" && str(b["text"]) !== undefined ? [b["text"] as string] : [])).join("\n");
}

/** Characters the model received from a tool result content, and the opaque characters (images) apart (FR-TRNS-0075). */
export function resultChars(content: unknown): { chars: number; opaque: number } {
  if (typeof content === "string") return { chars: cpLen(content), opaque: 0 };
  let chars = 0;
  let opaque = 0;
  if (Array.isArray(content)) {
    for (const b of content) {
      if (!isRec(b)) continue;
      if (b["type"] === "text") chars += cpLen(str(b["text"]) ?? "");
      else if (b["type"] === "image" && isRec(b["source"])) opaque += (str(b["source"]["data"]) ?? "").length;
    }
  }
  return { chars, opaque };
}

/** Characters of a free-form attachment content (string, list of strings or `text` objects). */
export function looseChars(v: unknown): number {
  if (typeof v === "string") return cpLen(v);
  if (Array.isArray(v)) return v.reduce<number>((n, x) => n + looseChars(x), 0);
  if (isRec(v)) return typeof v["text"] === "string" ? cpLen(v["text"]) : 0;
  return 0;
}

/** First non-empty line, at most 500 characters (FR-TRNS-0079). */
export function firstLine(text: string, max = 500): string | undefined {
  for (const l of text.split("\n")) {
    const t = l.trim();
    if (t !== "") return t.slice(0, max);
  }
  return undefined;
}

export function textShape(text: string): NonNullable<EntryFacts["assistantText"]> {
  return { words: countWords(text), chars: cpLen(text), lines: countLines(text), kind: "text" };
}

/** A loop header: `for`, `while` or `until` at a command position, then whitespace. */
const LOOP_HEAD = /(?:^|[;&|\n({]|\s)(?:for|while|until)\s/g;
const LOOP_DO = /\bdo\b/g;
const LOOP_DONE = /\bdone\b/g;

/** Bodies of the shell loops (`for`, `while`, `until`): from the first `do` after the header to the next `done`. Linear: every pattern scans forward only; no `do` or `done` ahead ends the scan. */
function loopBodies(cmd: string): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < cmd.length) {
    LOOP_HEAD.lastIndex = at;
    const head = LOOP_HEAD.exec(cmd);
    if (head === null) break;
    LOOP_DO.lastIndex = head.index + head[0].length;
    const d = LOOP_DO.exec(cmd);
    if (d === null) break;
    const bodyStart = d.index + d[0].length;
    LOOP_DONE.lastIndex = bodyStart;
    const e = LOOP_DONE.exec(cmd);
    if (e === null) break;
    out.push(cmd.slice(bodyStart, e.index));
    at = e.index + e[0].length;
  }
  return out;
}

/** `sleep` at a command position of a loop body. */
const BODY_SLEEP = /(?:^|[;&|\n({]|\bthen|\belse|\bdo)\s*sleep(?:\s|$)/;

/** A command that polls in a loop: a loop whose body runs `sleep` (FR-TRNS-0116). */
export function sleepsInLoop(cmd: string): boolean {
  if (!cmd.includes("sleep")) return false;
  return loopBodies(cmd).some((body) => BODY_SLEEP.test(body));
}

/** Leading verb of a shell command, after env assignments; undefined when none. A loop that runs `sleep` has the verb `sleep`. */
export function shellVerbOf(cmd: string): string | undefined {
  if (sleepsInLoop(cmd)) return "sleep";
  // environment prefixes (`A=1 cmd`) are skipped; a first statement of assignments only (`f=x; sleep 9`) has no verb (FR-TRNS-0052)
  const m = /^\s*(?:[A-Za-z_][A-Za-z0-9_]*=[^\s;&|]*\s+)*([^\s;&|()<>]+)/.exec(cmd);
  const v = m?.[1];
  if (v === undefined || /^[A-Za-z_][A-Za-z0-9_]*=/.test(v)) return undefined;
  return v.split("/").pop() ?? v;
}

/** Canonical JSON (sorted keys), whitespace collapsed (FR-TRNS-0078). */
export function inputKeyOf(v: unknown): string {
  const canon = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(canon);
    if (isRec(x)) return Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])]));
    return x;
  };
  return collapseSpace(JSON.stringify(canon(v)));
}

export interface ToolInfo { raw: string; name: string; ns?: string; kind: ToolKind }

/** Normalizes a Claude tool name; `mcp__<server>__<tool>` keeps its full name and names the server as namespace. */
export function toolOf(raw: string, table: AgentTable): ToolInfo {
  const name = table.toolAliases[raw] ?? raw;
  const m = /^mcp__(.+?)__.+$/.exec(name);
  if (m) return { raw, name, ns: m[1] as string, kind: "mcp" };
  return { raw, name, kind: table.toolKinds[name] ?? "other" };
}

const FILE_KEYS: Record<string, "read" | "write" | "edit"> = { read: "read", write: "write", edit: "edit" };

/** Artifacts of a call from its input (FR-TRNS-0080). Skill loads are decided by the dialect. */
export function callArtifacts(t: ToolInfo, input: Rec, table: AgentTable): Artifact[] {
  const out: Artifact[] = [];
  const op = FILE_KEYS[t.kind];
  if (op) {
    for (const k of table.toolInputKeys[t.kind]) {
      const v = str(input[k]);
      if (v !== undefined) { out.push({ kind: "file", value: v, op, method: "native" }); break; }
    }
  } else if (t.kind === "shell") {
    const c = str(input["command"]);
    if (c !== undefined) out.push(...shellArtifacts(c));
  } else if (t.kind === "fetch" && str(input["url"])) out.push({ kind: "url", value: input["url"] as string, method: "native" });
  else if (t.kind === "websearch" && str(input["query"])) out.push({ kind: "query", value: input["query"] as string, method: "native" });
  else if (t.kind === "mcp") out.push({ kind: "mcp", value: t.name, method: "native" });
  else if (t.kind === "spawn" && str(input["subagent_type"])) out.push({ kind: "subagent", value: input["subagent_type"] as string, method: "native" });
  return out.length > 0 ? withRoles(mergeArtifacts(out)) : out;
}

/** Name of a skill from a read path of its SKILL.md is handled by `withRoles`; this is the body header form. */
export function skillNameFromBody(text: string): string | undefined {
  const m = /^Base directory for this skill:\s*(.+)$/m.exec(text);
  const dir = m?.[1]?.trim().replace(/[\\/]+$/, "");
  return dir ? (dir.split(/[\\/]/).pop() ?? undefined) : undefined;
}

export { fileRoleOf };
