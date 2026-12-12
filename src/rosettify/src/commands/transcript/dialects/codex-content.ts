/** Codex record helpers: content text, tool names, tags, output text. Pure, no state. FR-TRNS-0036, 0052, 0075, 0078, 0079. */
import { firstLine, inputKeyOf, isRec, looseChars, shellVerbOf, str, textShape, type Rec } from "./claude-content.js";
import type { AgentTable } from "./types.js";
import { cpLen } from "../engine/measure.js";
import type { ToolKind } from "../types.js";

export { firstLine, inputKeyOf, isRec, looseChars, shellVerbOf, str, textShape };
export type { Rec };

export const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

/** Text of a content list: `text` fields of its items (input_text, output_text, text). */
export function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap((b) => (isRec(b) && typeof b["text"] === "string" ? [b["text"] as string] : [])).join("\n");
}

const TAG = /^\s*<([A-Za-z][\w-]*)[ >\n]/;
export const tagOf = (text: string): string | undefined => TAG.exec(text)?.[1];

export interface Tool { raw: string; name: string; ns?: string; kind: ToolKind }

/**
 * Normalizes a tool name: an MCP tool is `mcp__<server>__<tool>` whether the format sends that name or a bare
 * tool plus an `mcp__<server>` namespace; other namespaces (`collaboration`, `multi_agent_v1`) are not part of the name.
 */
export function toolOf(raw: string, namespace: string | undefined, table: AgentTable): Tool {
  const bare = table.toolAliases[raw] ?? raw;
  const m = /^mcp__(.+?)__.+$/.exec(bare);
  if (m) return { raw, name: bare, ns: m[1] as string, kind: "mcp" };
  if (namespace !== undefined && namespace.startsWith("mcp__")) {
    const server = namespace.slice(5).replace(/_+$/, "");
    return { raw, name: `mcp__${server}__${bare}`, ns: server, kind: "mcp" };
  }
  return { raw, name: bare, ...(namespace !== undefined && namespace !== "" ? { ns: namespace } : {}), kind: table.toolKinds[bare] ?? "other" };
}

/** Name of an MCP tool of an `McpToolCall` item. */
export const mcpName = (server: string, tool: string): string => `mcp__${server}__${tool}`;

export interface OutText { text: string; chars: number; opaque: number }

/**
 * Text the model received from a `*_output.output` (string, or list of text and image items). `chars` is the sum of the text
 * parts in code points, no separator counted; `text` joins the parts with a line break for the failure checks (FR-TRNS-0075, 0079).
 */
export function outText(output: unknown): OutText {
  if (typeof output === "string") return { text: output, chars: cpLen(output), opaque: 0 };
  const parts: string[] = [];
  let chars = 0;
  let opaque = 0;
  if (Array.isArray(output)) {
    for (const b of output) {
      if (!isRec(b)) continue;
      if (typeof b["text"] === "string") { parts.push(b["text"]); chars += cpLen(b["text"]); }
      else if (typeof b["image_url"] === "string") opaque += (b["image_url"] as string).length;
    }
  }
  return { text: parts.join("\n"), chars, opaque };
}

const EXIT = /Process exited with code (-?\d+)/;

/** Failure of a call-layer output by its text (FR-TRNS-0073): `Script failed`, or a nonzero exit in the header. */
export function textFailed(text: string): boolean {
  if (/^\s*Script failed/.test(text)) return true;
  const marker = text.indexOf("\nOutput:");
  const head = marker >= 0 ? text.slice(0, marker) : text.slice(0, 400);
  const m = EXIT.exec(head);
  return m !== null && Number(m[1]) !== 0;
}

/** Error line of a call-layer output: its first non-empty line (FR-TRNS-0079), also when that is a caption such as `Script completed`. */
export function errorLine(text: string): string | undefined {
  return firstLine(text);
}
