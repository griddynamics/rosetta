/** Table data of the claude, codex and cursor stores: search set and truncated view. FR-TRNS-0031, 0034, 0096. */
import { describe, it, expect } from "vitest";
import { claudeTable } from "../../../../../src/commands/transcript/tables/claude.js";
import { codexTable } from "../../../../../src/commands/transcript/tables/codex.js";
import { cursorTable } from "../../../../../src/commands/transcript/tables/cursor.js";
import { makeSearcher } from "../../../../../src/commands/transcript/engine/search.js";
import { excludedPaths } from "../../../../../src/commands/transcript/engine/render.js";

const params = { large_words: 100, large_chars: 1000, truncate_words: 100, exclude_add: [], exclude_remove: [] };

describe("lookup search set (FR-TRNS-0096)", () => {
  it("tool and schema definitions are not searched; call names, inputs and instruction text are", () => {
    const find = (q: string, rec: unknown) => makeSearcher(q, false, claudeTable, params).first(rec);
    expect(find("SendMessage", { type: "api-request-shape", shape: { tools: [{ description: "SendMessage tool schema" }] } })).toBeUndefined();
    expect(find("SendMessage", { type: "attachment", attachment: { addedNames: ["SendMessage"], addedLines: ["SendMessage: send"] } })).toBeUndefined();
    expect(find("SendMessage", { type: "system", compactMetadata: { preCompactDiscoveredTools: ["SendMessage"] } })).toBeUndefined();
    expect(find("SendMessage", { type: "assistant", message: { content: [{ type: "tool_use", name: "SendMessage", input: { to: "a" } }] } })?.path).toBe("message.content[].name");
    expect(find("be brief", { type: "attachment", attachment: { systemPrompt: ["be brief"] } })?.path).toBe("attachment.systemPrompt[]");
    const codex = makeSearcher("send_message", false, codexTable, params);
    expect(codex.first({ payload: { type: "additional_tools", tools: [{ name: "send_message" }] } })).toBeUndefined();
    expect(codex.first({ payload: { type: "function_call", name: "send_message" } })?.path).toBe("payload.name");
  });
});

describe("truncated view keeps tool inputs (FR-TRNS-0031, 0034)", () => {
  it("no table drops a tool input at truncated; a large value follows the large-field rule", () => {
    const cursor = excludedPaths({ level: "truncated", table: cursorTable, params });
    for (const k of ["contents", "old_string", "new_string", "new_str"]) expect(cursor.has(`message.content[].input.${k}`)).toBe(false);
    for (const t of [claudeTable, codexTable, cursorTable]) {
      const ex = excludedPaths({ level: "truncated", table: t, params });
      expect([...ex].filter((p) => /(^|\.)(input|arguments)(\.|\[|$)/.test(p))).toEqual([]);
    }
    // the overview still leaves out the bulky Cursor payloads
    expect(excludedPaths({ level: "overview", table: cursorTable, params }).has("message.content[].input.contents")).toBe(true);
  });
});
