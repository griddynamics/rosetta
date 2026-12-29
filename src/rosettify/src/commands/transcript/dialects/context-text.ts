/**
 * Text that a record brings into the model's context (FR-TRNS-0130, 0133): prompts, injected inputs, tool results.
 * What the model wrote itself (texts, call inputs) is not listed: its size comes from the facts. Records that only repeat
 * another entry (Claude `queue-operation`, Codex `event_msg`) give nothing, so a text counts once per time the model got it.
 */
import { type Rec, isRec, str } from "./claude-content.js";
import type { EntryFacts } from "./types.js";

export interface ContextText {
  text: string;
  /** Set for a tool result: the call it answers. */
  callId?: string;
  /** Source name taken from the record itself; absent = the source follows from the facts. */
  source?: string;
}

/** Every string under `text` or `content` keys, and bare strings of lists, in order; images and other data are skipped. */
export function looseText(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(looseText).filter((s) => s !== "").join("\n");
  if (!isRec(v)) return "";
  return looseText(v["text"] ?? v["content"] ?? v["value"]);
}

const one = (text: string, extra: Omit<ContextText, "text"> = {}): ContextText[] => (text.trim() === "" ? [] : [{ text, ...extra }]);
const idOf = (v: unknown): Omit<ContextText, "text"> => (typeof v === "string" ? { callId: v } : {});

export function claudeContext(record: unknown, facts: readonly EntryFacts[]): ContextText[] {
  if (!isRec(record)) return [];
  if (record["type"] === "attachment") {
    const a = isRec(record["attachment"]) ? record["attachment"] : {};
    const source = `attachment:${str(a["type"]) ?? "unknown"}`;
    // `rendered` is the text the model got; versions without it: only attachments known to reach the model
    if (Array.isArray(record["rendered"])) return one(looseText(record["rendered"]), { source });
    if (!facts.some((f) => f.role === "injected" || f.instruction !== undefined)) return [];
    return one(looseText(a["content"] ?? a["prompt"] ?? a["files"]), { source });
  }
  const m = isRec(record["message"]) ? record["message"] : {};
  if (record["type"] !== "user") return [];
  if (!Array.isArray(m["content"])) return one(looseText(m["content"]));
  const blocks = m["content"].filter(isRec);
  const rest = blocks.filter((b) => b["type"] !== "tool_result");
  return [
    ...blocks.filter((b) => b["type"] === "tool_result").flatMap((b) => one(looseText(b["content"]), idOf(b["tool_use_id"]))),
    ...one(looseText(rest)),
  ];
}

export function codexContext(record: unknown): ContextText[] {
  if (!isRec(record) || record["type"] !== "response_item" || !isRec(record["payload"])) return [];
  const p: Rec = record["payload"];
  if (p["output"] !== undefined) return one(looseText(p["output"]), idOf(p["call_id"]));
  // a user message with no tag is the prompt the model got (its UserMessage item only repeats it)
  if (p["type"] === "message" && p["role"] !== "assistant") {
    const text = looseText(p["content"]);
    return one(text, p["role"] === "user" && !/^\s*</.test(text) ? { source: "prompt" } : {});
  }
  return p["type"] === "agent_message" ? one(looseText(p["content"]), { source: "message:agent" }) : [];
}

export function copilotCliContext(record: unknown): ContextText[] {
  if (!isRec(record) || !isRec(record["data"])) return [];
  const d = record["data"];
  switch (record["type"]) {
    case "user.message": return one(str(d["transformedContent"]) ?? looseText(d["content"]));
    case "system.message": return one(looseText(d["content"]));
    case "tool.execution_complete": return one(isRec(d["result"]) ? looseText(d["result"]["content"]) : "", idOf(d["toolCallId"]));
    case "hook.end": return one(isRec(d["output"]) ? (str(d["output"]["additionalContext"]) ?? "") : "", { source: "hook context" });
    default: return [];
  }
}

export function copilotVscodeContext(record: unknown): ContextText[] {
  if (!isRec(record)) return [];
  if (record["kind"] === undefined && isRec(record["message"])) return one(looseText(record["message"]["text"]));
  const rd = isRec(record["resultDetails"]) ? record["resultDetails"] : undefined;
  const tsd = isRec(record["toolSpecificData"]) ? record["toolSpecificData"] : {};
  const text = rd !== undefined && Array.isArray(rd["output"]) ? looseText(rd["output"]) : isRec(tsd["terminalCommandOutput"]) ? looseText(tsd["terminalCommandOutput"]) : "";
  return record["kind"] === "toolInvocationSerialized" ? one(text, idOf(record["toolCallId"])) : [];
}

export function cursorContext(record: unknown): ContextText[] {
  return isRec(record) && record["role"] === "user" && isRec(record["message"]) ? one(looseText(record["message"]["content"])) : [];
}

/** Text the model wrote in a record, for display: text blocks only, no thinking and no call inputs. Works on every known format. */
export function writtenText(record: unknown): string {
  if (!isRec(record)) return "";
  const from = [record["message"], record["payload"], record["data"]].find(isRec)?.["content"] ?? record["value"];
  const list = Array.isArray(from) ? from.filter((b) => !isRec(b) || typeof b["text"] === "string") : from;
  return looseText(list);
}
