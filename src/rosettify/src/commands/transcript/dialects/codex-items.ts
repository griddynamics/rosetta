/**
 * `item_completed` items of the codex store: the item layer (CommandExecution, FileChange, McpToolCall, ImageView, WebSearch),
 * prompts and system items. An item and a direct call for one operation are both listed, each with its layer (FR-TRNS-0073, 0080).
 */
import { mergeArtifacts, withRoles } from "../heuristics/artifacts.js";
import type { Artifact } from "../types.js";
import { type Ctx, newFact } from "./codex-state.js";
import { type Rec, contentText, isRec, mcpName, num, str } from "./codex-content.js";
import type { EntryFacts } from "./types.js";

const lay = (list: Artifact[]): Artifact[] => list.map((a) => ({ ...a, layer: "item" as const }));

/** An item-layer call with its result in one fact; the pair is closed by the item id. */
function itemCall(c: Ctx, item: Rec, raw: string, name: string, kind: NonNullable<EntryFacts["call"]>["tool"]["kind"], failed: boolean, art: Artifact[], ns?: string, filesOf?: string, repeats?: string): void {
  const rawId = str(item["id"]);
  const id = rawId !== undefined ? `item:${rawId}` : undefined; // an item id can equal the id of the direct call it repeats
  const f = newFact(c.type, {
    role: "tool_call",
    call: {
      ...(id !== undefined ? { id } : {}), tool: { raw, name, kind, ...(ns !== undefined ? { ns } : {}), layer: "item" },
      ...(rawId !== undefined && c.priv.calls.has(rawId) ? { dupOf: rawId } : repeats !== undefined ? { dupOf: repeats } : {}),
      ...(filesOf !== undefined ? { filesOf } : {}),
    },
    result: { ...(id !== undefined ? { callId: id } : {}), ...(failed ? { failed: { method: "format" as const } } : {}), isError: failed },
  });
  if (art.length > 0) f.artifacts = withRoles(mergeArtifacts(lay(art)));
  c.out.push(f);
}

function commandItem(c: Ctx, item: Rec): void {
  const art: Artifact[] = [];
  const parsed = Array.isArray(item["parsed_cmd"]) ? item["parsed_cmd"].filter(isRec) : [];
  for (const p of parsed) {
    const path = str(p["path"]);
    if (path === undefined) continue;
    const op = p["type"] === "read" ? "read" : p["type"] === "search" ? "search" : p["type"] === "list_files" ? "list" : undefined;
    if (op !== undefined) art.push({ kind: "file", value: path, op, method: "format" });
  }
  const code = num(item["exit_code"]);
  const status = str(item["status"]);
  // an item whose id is no call id belongs to the oldest unanswered exec call (its output follows the items; one call can run several commands)
  const rawId = str(item["id"]);
  const own = rawId !== undefined && c.priv.calls.has(rawId);
  const filesOf = !own ? c.priv.execQueue.shift() : undefined;
  itemCall(c, item, "CommandExecution", "CommandExecution", "shell", status === "failed" || (code !== undefined && code !== 0), art, undefined, filesOf);
}

function changeItem(c: Ctx, item: Rec): void {
  const art: Artifact[] = [];
  const changes = isRec(item["changes"]) ? item["changes"] : {};
  for (const [path, ch] of Object.entries(changes)) {
    const type = isRec(ch) ? str(ch["type"]) : undefined;
    const move = isRec(ch) ? str(ch["move_path"]) : undefined;
    const op = type === "add" ? "create" : type === "delete" ? "delete" : "edit";
    if (move !== undefined) {
      art.push({ kind: "file", value: path, op: "move", method: "format" }, { kind: "file", value: move, op: "create", method: "format" });
    } else art.push({ kind: "file", value: path, op, method: "format" });
  }
  // an item whose id is no call id repeats the oldest unanswered apply_patch call: one edit counts once (FR-TRNS-0078)
  const rawId = str(item["id"]);
  const repeats = rawId !== undefined && c.priv.calls.has(rawId) ? undefined : c.priv.patchQueue.shift();
  itemCall(c, item, "FileChange", "FileChange", "edit", str(item["status"]) === "failed", art, undefined, undefined, repeats);
}

function mcpItem(c: Ctx, item: Rec): void {
  const server = str(item["server"]) ?? "unknown";
  const tool = str(item["tool"]) ?? "unknown";
  const name = mcpName(server, tool);
  const failed = (str(item["status"]) !== undefined && item["status"] !== "completed") || item["error"] != null;
  itemCall(c, item, "McpToolCall", name, "mcp", failed, [{ kind: "mcp", value: name, method: "format" }], server);
}

function webItem(c: Ctx, item: Rec): void {
  const art: Artifact[] = [];
  const a = isRec(item["action"]) ? item["action"] : {};
  const q = str(item["query"]) ?? str(a["query"]);
  if (q !== undefined && q !== "") art.push({ kind: "query", value: q, method: "format" });
  if (str(a["url"]) !== undefined) art.push({ kind: "url", value: a["url"] as string, method: "format" });
  itemCall(c, item, "WebSearch", "WebSearch", "websearch", false, art);
}

/** A user message: the first of a turn is its prompt (already on the turn start), later ones arrive mid-turn. */
function userMessage(c: Ctx, item: Rec): void {
  const priv = c.priv;
  if (!priv.turnOpen) {
    priv.turnOpen = true;
    priv.prompted = true;
    c.out.push(newFact(c.type, { role: "prompt", turn: { start: { prompt: contentText(item["content"]) } } }));
  } else if (!priv.prompted) {
    priv.prompted = true;
    c.out.push(newFact(c.type, { role: "metadata" }));
  } else {
    c.out.push(newFact(c.type, { role: "injected", turn: { injected: c.table.injectedKinds["mid_turn_user"] ?? "mid_turn_user" } }));
  }
}

export function itemFacts(c: Ctx): void {
  const item = isRec(c.p["item"]) ? c.p["item"] : {};
  switch (str(item["type"])) {
    case "UserMessage": return userMessage(c, item);
    case "CommandExecution": return commandItem(c, item);
    case "FileChange": return changeItem(c, item);
    case "McpToolCall": return mcpItem(c, item);
    case "ImageView": {
      const path = str(item["path"])?.replace(/^file:\/\//, "");
      return itemCall(c, item, "ImageView", "ImageView", "read", false, path !== undefined ? [{ kind: "file", value: path, op: "read", method: "format" }] : []);
    }
    case "WebSearch": return webItem(c, item);
    case "Extension": if (str(item["kind"]) === "web.search") return webItem(c, item); break;
    case "SubAgentActivity": {
      const child = str(item["agent_thread_id"]);
      const id = str(item["id"]);
      if (item["kind"] === "started" && child !== undefined && id !== undefined) c.priv.spawns.set(id, child);
      break;
    }
    case "HookPrompt":
      c.out.push(newFact(c.type, { role: "hook", hook: { event: "HookPrompt" } }));
      return;
    default: break;
  }
  c.out.push(newFact(c.type, { role: "metadata" }));
}
