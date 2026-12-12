/**
 * `item_completed` items of the codex store: the item layer (CommandExecution, FileChange, McpToolCall, ImageView, WebSearch),
 * prompts and system items. An item and a direct call for one operation are both listed, each with its layer (FR-TRNS-0073, 0080).
 */
import { mergeArtifacts, withRoles } from "../heuristics/artifacts.js";
import { shellArtifacts } from "../heuristics/shell.js";
import type { Artifact } from "../types.js";
import { cpLen } from "../engine/measure.js";
import { type Ctx, newFact } from "./codex-state.js";
import { type Rec, contentText, inputKeyOf, isRec, mcpName, num, str } from "./codex-content.js";
import type { EntryFacts } from "./types.js";

const lay = (list: Artifact[]): Artifact[] => list.map((a) => ({ ...a, layer: "item" as const }));

/** Output of an item (FR-TRNS-0113): CommandExecution `aggregated_output`, FileChange `stdout` + `stderr`, McpToolCall result text parts (image data opaque). */
interface ItemOut { chars: number; opaque: number }
const textOut = (...parts: unknown[]): ItemOut => ({ chars: parts.reduce<number>((n, p) => n + (typeof p === "string" ? cpLen(p) : 0), 0), opaque: 0 });
function mcpOut(result: unknown): ItemOut {
  const content = isRec(result) && Array.isArray(result["content"]) ? result["content"].filter(isRec) : [];
  let chars = 0;
  let opaque = 0;
  for (const b of content) {
    if (typeof b["text"] === "string") chars += cpLen(b["text"]);
    else if (typeof b["data"] === "string") opaque += b["data"].length;
  }
  return { chars, opaque };
}

/** An item-layer call with its result in one fact; the pair is closed by the item id. */
function itemCall(c: Ctx, item: Rec, raw: string, name: string, kind: NonNullable<EntryFacts["call"]>["tool"]["kind"], failed: boolean, art: Artifact[], ns?: string, filesOf?: string, repeats?: string, out?: ItemOut, inputKey?: string): void {
  const rawId = str(item["id"]);
  const id = rawId !== undefined ? `item:${rawId}` : undefined; // an item id can equal the id of the direct call it repeats
  const f = newFact(c.type, {
    role: "tool_call",
    call: {
      ...(id !== undefined ? { id } : {}), tool: { raw, name, kind, ...(ns !== undefined ? { ns } : {}), layer: "item" },
      ...(rawId !== undefined && c.priv.calls.has(rawId) ? { dupOf: rawId } : repeats !== undefined ? { dupOf: repeats } : {}),
      ...(filesOf !== undefined ? { filesOf } : {}), ...(inputKey !== undefined ? { inputKey } : {}),
    },
    result: {
      ...(id !== undefined ? { callId: id } : {}), ...(failed ? { failed: { method: "format" as const } } : {}), isError: failed,
      ...(out ? { outputChars: out.chars, ...(out.opaque > 0 ? { opaqueChars: out.opaque } : {}) } : {}),
    },
  });
  if (art.length > 0) f.artifacts = withRoles(mergeArtifacts(lay(art)));
  c.out.push(f);
}

function commandItem(c: Ctx, item: Rec): void {
  const art: Artifact[] = [];
  const parsed = Array.isArray(item["parsed_cmd"]) ? item["parsed_cmd"].filter(isRec) : [];
  // one parsed_cmd entry per command: the same read listed twice in one call counts twice (FR-TRNS-0102)
  const seen = new Map<string, Artifact>();
  for (const p of parsed) {
    const path = str(p["path"]);
    if (path === undefined) continue;
    const op = p["type"] === "read" ? "read" : p["type"] === "search" ? "search" : p["type"] === "list_files" ? "list" : undefined;
    if (op === undefined) continue;
    const have = seen.get(`${op}\0${path}`);
    if (have) have.n = (have.n ?? 1) + 1;
    else {
      const a: Artifact = { kind: "file", value: path, op, method: "format" };
      seen.set(`${op}\0${path}`, a);
      art.push(a);
    }
  }
  const code = num(item["exit_code"]);
  const status = str(item["status"]);
  // an item whose id is no call id belongs to the oldest unanswered exec call (its output follows the items; one call can run several commands)
  const rawId = str(item["id"]);
  const own = rawId !== undefined && c.priv.calls.has(rawId);
  const filesOf = !own ? c.priv.execQueue.shift() : undefined;
  // a command run by a code-mode `exec` call (JavaScript, never shell-parsed) is shell-parsed from the item: the last argv element is the shell string (FR-TRNS-0081)
  if (filesOf !== undefined && c.priv.calls.get(filesOf)?.name === "exec") {
    const cmd = item["command"];
    const line = Array.isArray(cmd) ? cmd[cmd.length - 1] : cmd;
    if (typeof line === "string" && line !== "") art.push(...shellArtifacts(line));
  }
  const failed = status === "failed" || (code !== undefined && code !== 0);
  // the error text of a failed item is the output of the direct call that ran it (FR-TRNS-0079)
  if (filesOf !== undefined) c.priv.itemOwner = filesOf;
  const owner = own ? rawId : (filesOf ?? c.priv.itemOwner);
  if (failed && owner !== undefined) {
    c.priv.itemFails.set(owner, (c.priv.itemFails.get(owner) ?? 0) + 1);
    if (!c.priv.itemErr.has(owner)) c.priv.itemErr.set(owner, itemErrorLine(item["aggregated_output"], code));
  }
  itemCall(c, item, "CommandExecution", "CommandExecution", "shell", failed, art, undefined, filesOf, undefined, textOut(item["aggregated_output"]),
    item["command"] !== undefined ? inputKeyOf({ command: item["command"] }) : undefined);
  // the direct call that ran this item counts its failure (FR-TRNS-0117)
  if (failed && owner !== undefined) (c.out[c.out.length - 1]!.result as NonNullable<EntryFacts["result"]>).countedBy = owner;
}

/** Error line of a failed command item: the last non-empty line of its output (the failing command writes last), else its exit code (FR-TRNS-0079). */
function itemErrorLine(output: unknown, code: number | undefined): string {
  const lines = typeof output === "string" ? output.split("\n").map((l) => l.trim()).filter((l) => l !== "") : [];
  return lines[lines.length - 1] ?? `exit code ${code ?? "unknown"}`;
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
  itemCall(c, item, "FileChange", "FileChange", "edit", str(item["status"]) === "failed", art, undefined, undefined, repeats, textOut(item["stdout"], item["stderr"]));
}

function mcpItem(c: Ctx, item: Rec): void {
  const server = str(item["server"]) ?? "unknown";
  const tool = str(item["tool"]) ?? "unknown";
  const name = mcpName(server, tool);
  const failed = (str(item["status"]) !== undefined && item["status"] !== "completed") || item["error"] != null;
  itemCall(c, item, "McpToolCall", name, "mcp", failed, [{ kind: "mcp", value: name, method: "format" }], server, undefined, undefined, mcpOut(item["result"]));
}

function webItem(c: Ctx, item: Rec): void {
  const art: Artifact[] = [];
  const a = isRec(item["action"]) ? item["action"] : {};
  const q = str(item["query"]) ?? str(a["query"]);
  if (q !== undefined && q !== "") art.push({ kind: "query", value: q, method: "format" });
  if (str(a["url"]) !== undefined) art.push({ kind: "url", value: a["url"] as string, method: "format" });
  itemCall(c, item, "WebSearch", "WebSearch", "websearch", false, art);
}

/** A user message (role prompt): the first of a turn is its prompt (its text is already on the turn start), later ones arrive mid-turn. */
function userMessage(c: Ctx, item: Rec): void {
  const priv = c.priv;
  if (!priv.turnOpen) {
    priv.turnOpen = true;
    priv.prompted = true;
    c.out.push(newFact(c.type, { role: "prompt", turn: { start: { prompt: contentText(item["content"]) } } }));
  } else if (!priv.prompted) {
    priv.prompted = true;
    c.out.push(newFact(c.type, { role: "prompt" }));
  } else {
    // a user message inside a running turn: role prompt (every UserMessage item is a user prompt), counted as an injected input of the turn
    c.out.push(newFact(c.type, { role: "prompt", turn: { injected: c.table.injectedKinds["mid_turn_user"] ?? "mid_turn_user" } }));
  }
}

/** Closes the code-mode spawn this child was started by: the one with its agent path, else the oldest (FR-TRNS-0114). */
function linkCodeSpawn(c: Ctx, child: string, path: string | undefined): void {
  const q = c.priv.codeSpawns;
  const k = path !== undefined ? q.findIndex((x) => x.path === path) : -1;
  const [hit] = q.splice(k >= 0 ? k : 0, 1);
  c.out.push(newFact(c.type, { role: "metadata", timeless: true, result: { callId: (hit as { id: string }).id, spawnLink: child, isError: false } }));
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
      if (item["kind"] === "started" && child !== undefined && id !== undefined) {
        if (c.priv.calls.has(id) || c.priv.codeSpawns.length === 0) c.priv.spawns.set(id, child);
        else return linkCodeSpawn(c, child, str(item["agent_path"]));
      }
      break;
    }
    case "HookPrompt":
      c.out.push(newFact(c.type, { role: "hook", hook: { event: "HookPrompt" } }));
      return;
    default: break;
  }
  c.out.push(newFact(c.type, { role: "metadata" }));
}
