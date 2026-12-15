/** Helpers both copilot dialects share: tool naming, native artifacts, plans, spawn description. FR-TRNS-0036, 0080, 0082. */
import { describe, expect, it } from "vitest";
import { callArtifacts, isoOfMs, newFact, num, parseArgs, planSnapshot, spawnOf, strings, toolOf } from "../../../../src/commands/transcript/dialects/copilot-shared.js";
import { copilotCliTable, copilotVscodeTable } from "../../../../src/commands/transcript/tables/copilot.js";
import type { ToolKind } from "../../../../src/commands/transcript/types.js";

const tool = (kind: ToolKind, name = "x") => ({ raw: name, name, kind });

describe("small helpers", () => {
  it("num keeps finite numbers only; newFact has empty discriminators; isoOfMs is ISO", () => {
    expect([num(3), num(NaN), num(Infinity), num("3")]).toEqual([3, undefined, undefined, undefined]);
    expect(newFact("t")).toEqual({ type: "t", discriminators: [] });
    expect(isoOfMs(0)).toBe("1970-01-01T00:00:00.000Z");
  });
  it("strings takes a string or the strings of a list", () => {
    expect(strings("a")).toEqual(["a"]);
    expect(strings(["a", 1, "b"])).toEqual(["a", "b"]);
    expect(strings(5)).toEqual([]);
  });
  it("parseArgs accepts a record, a JSON object string; anything else is empty", () => {
    expect(parseArgs({ a: 1 })).toEqual({ a: 1 });
    expect(parseArgs('{"a":1}')).toEqual({ a: 1 });
    expect(parseArgs("[1]")).toEqual({});
    expect(parseArgs("{x")).toEqual({});
    expect(parseArgs(4)).toEqual({});
  });
});

describe("toolOf", () => {
  it("names an MCP tool from its server and tool, or from the mcp_ prefix; else the alias or raw name", () => {
    expect(toolOf("x", copilotCliTable, { server: "s", tool: "t" })).toMatchObject({ name: "mcp__s__t", ns: "s", kind: "mcp" });
    expect(toolOf("x", copilotCliTable, { server: "s" }).kind).not.toBe("mcp");
    expect(toolOf("mcp_srv_do_it", copilotVscodeTable)).toMatchObject({ name: "mcp__srv__do_it", ns: "srv", kind: "mcp" });
    expect(toolOf("zzz_unknown", copilotCliTable)).toMatchObject({ name: "zzz_unknown", kind: "other" });
  });
});

describe("callArtifacts", () => {
  const art = (t: ReturnType<typeof tool>, args: Record<string, unknown>, hint?: Record<string, unknown>) => callArtifacts(t, args, copilotCliTable, hint);
  it("read, write and edit give the file of the first known input key, none without one", () => {
    const key = copilotCliTable.toolInputKeys.read[0] as string;
    expect(art(tool("read"), { [key]: "/a/b.ts" })).toMatchObject([{ kind: "file", value: "/a/b.ts", op: "read", method: "native" }]);
    expect(art(tool("read"), {})).toEqual([]);
    expect(art(tool("write"), { [copilotCliTable.toolInputKeys.write[0] as string]: "/w.txt" })[0]).toMatchObject({ op: "write" });
    expect(art(tool("edit"), { [copilotCliTable.toolInputKeys.edit[0] as string]: "/e.txt" })[0]).toMatchObject({ op: "edit" });
  });
  it("apply_patch reads its patch text from input or patch; none without", () => {
    const patch = "*** Begin Patch\n*** Update File: src/a.ts\n@@\n-a\n+b\n*** End Patch";
    expect(art(tool("edit", "apply_patch"), { input: patch }).some((a) => a.value === "src/a.ts")).toBe(true);
    expect(art(tool("edit", "apply_patch"), { patch }).some((a) => a.value === "src/a.ts")).toBe(true);
    expect(art(tool("edit", "apply_patch"), {})).toEqual([]);
  });
  it("list and search take every string of their keys, fetch gives urls, websearch the query", () => {
    const lk = copilotCliTable.toolInputKeys.list[0] as string;
    expect(art(tool("list"), { [lk]: ["/a", "/b"] }).map((a) => a.value)).toEqual(["/a", "/b"]);
    const sk = copilotCliTable.toolInputKeys.search[0] as string;
    expect(art(tool("search"), { [sk]: "/s" }).map((a) => a.value)).toEqual(["/s"]);
    const fk = copilotCliTable.toolInputKeys.fetch[0] as string;
    expect(art(tool("fetch"), { [fk]: "https://x.test/p" })).toMatchObject([{ kind: "url", value: "https://x.test/p" }]);
    expect(art(tool("websearch"), { query: "q" })).toMatchObject([{ kind: "query", value: "q" }]);
    expect(art(tool("websearch"), {})).toEqual([]);
  });
  it("shell parses the command and adds the format's path hints, as write when the hint says redirection", () => {
    expect(art(tool("shell"), {})).toEqual([]);
    const r = art(tool("shell"), { command: "cat a.txt" }, { possiblePaths: ["/p/q"], hasWriteFileRedirection: false });
    expect(r.some((a) => a.value === "/p/q" && a.op === "read" && a.method === "format")).toBe(true);
    const w = art(tool("shell"), {}, { possiblePaths: ["/p/w"], hasWriteFileRedirection: true });
    expect(w).toMatchObject([{ value: "/p/w", op: "write", method: "format" }]);
  });
  it("mcp gives the tool name; spawn gives the subagent type from agent_type or agentName", () => {
    expect(art({ raw: "r", name: "mcp__s__t", kind: "mcp" }, {})).toMatchObject([{ kind: "mcp", value: "mcp__s__t" }]);
    expect(art(tool("spawn"), { agent_type: "explore" })).toMatchObject([{ kind: "subagent", value: "explore" }]);
    expect(art(tool("spawn"), { agentName: "plan" })).toMatchObject([{ kind: "subagent", value: "plan" }]);
    expect(art(tool("spawn"), {})).toEqual([]);
    expect(art(tool("other"), { a: 1 })).toEqual([]);
  });
});

describe("planSnapshot and spawnOf", () => {
  it("lists items with an id (number or string) or none, text from title, content or text, status default not-started", () => {
    const p = planSnapshot([{ id: 1, title: "a", status: "done" }, { id: "x", content: "b" }, { text: "c" }, {}, 5]);
    expect(p).toEqual({ mode: "snapshot", items: [
      { id: "1", text: "a", status: "done" }, { id: "x", text: "b", status: "not-started" },
      { text: "c", status: "not-started" }, { text: "", status: "not-started" },
    ] });
    expect(planSnapshot("none")).toEqual({ mode: "snapshot", items: [] });
  });
  it("spawnOf carries type, model and prompt words only when given", () => {
    expect(spawnOf(undefined, undefined)).toEqual({ args: {} });
    expect(spawnOf("t", "one two", "m")).toEqual({ args: {}, type: "t", model: "m", promptWords: 2 });
  });
});
