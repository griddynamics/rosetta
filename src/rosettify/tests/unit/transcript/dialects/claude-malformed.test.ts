/** Claude dialect on sparse or odd records (format drift across versions): nothing throws, nothing is invented. FR-TRNS-0036, 0037. */
import { describe, expect, it } from "vitest";
import { firstLine, inputKeyOf, looseChars, resultChars, shellVerbOf, skillNameFromBody, textOf, toolOf } from "../../../../src/commands/transcript/dialects/claude-content.js";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { Thread } from "../../../fixtures/transcript/claude.js";
import { factsOfThread } from "./claude-helpers.js";

const T = "2026-01-01T00:00:00.000Z";
const rawThread = (...recs: object[]): Thread => {
  const t = new Thread();
  for (const r of recs) t.add({ timestamp: T, ...r });
  return t;
};
const facts = (...recs: object[]) => {
  const r = factsOfThread(rawThread(...recs));
  return [...r.per.flat(), ...r.end];
};

describe("sparse assistant records", () => {
  it("copes with a missing message, string content, junk blocks and absent usage", () => {
    const f = facts(
      { type: "assistant" },
      { type: "assistant", message: { content: "text only" } },
      { type: "assistant", message: { id: "m1", content: [5, { type: "text", text: 5 }, { type: "tool_use" }, { type: "tool_use", id: "x", name: "Skill", input: {} }] } },
      { type: "assistant", message: { id: "m2", model: "m", content: [{ type: "tool_use", id: "y", name: "Agent", input: { prompt: 7 } }, { type: "tool_use", id: "z", name: "TodoWrite", input: { todos: "no" } }, { type: "tool_use", id: "u", name: "TaskUpdate", input: { taskId: 4 } }, { type: "tool_use", id: "c", name: "TaskCreate", input: {} }, { type: "tool_use", id: "s", name: "SendMessage", input: {} }], usage: { input_tokens: 1 } } },
    );
    expect(f.some((x) => x.tokens)).toBe(true);
    const calls = f.filter((x) => x.call).map((x) => x.call!);
    expect(calls[0]).toMatchObject({ tool: { raw: "unknown" } });
    expect(calls.find((c) => c.id === "y")?.spawn).toEqual({ args: {}, promptWords: 0 });
    expect(f.find((x) => x.call?.id === "u")?.plan).toEqual({ mode: "event", op: "update", id: "4" });
    expect(f.find((x) => x.call?.id === "z")?.plan).toBeUndefined();
    expect(f.find((x) => x.call?.id === "s")?.message).toBeUndefined();
    expect(f.find((x) => x.tokens)?.tokens).toMatchObject({ key: "m2", input: 1, context: 1 });
    expect(f.find((x) => x.tokens)?.tokens?.output).toBeUndefined();
  });
  it("does not open a model call for a group without usage and keys a group without id by position", () => {
    const f = facts({ type: "assistant", message: { id: "m1", content: [{ type: "text", text: "a" }] } }, { type: "assistant", message: { content: [{ type: "text", text: "b" }], usage: { output_tokens: 2 } } });
    expect(f.filter((x) => x.mc)).toHaveLength(1);
    expect(f.find((x) => x.mc)?.mc).toBe("pos2");
  });
});

describe("sparse user records", () => {
  it("copes with a missing message, numeric content and results without ids or text", () => {
    const f = facts(
      { type: "user", origin: "x" },
      { type: "user", message: { content: 5 } },
      { type: "user", message: { content: [{ type: "tool_result" }, { type: "tool_result", tool_use_id: "a", content: [7, { type: "image", source: 1 }] }] }, toolUseResult: "str" },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "b", is_error: true, content: 5 }] }, toolUseResult: { bashEditDiff: 3, persistedOutputPath: "/p/x" }, permissionDecision: "no" },
    );
    const r = f.filter((x) => x.result).map((x) => x.result!);
    expect(r[0]).toEqual({ outputChars: 0, isError: false });
    expect(r[1]).toMatchObject({ callId: "a", outputChars: 0 });
    expect(r[2]).toMatchObject({ callId: "b", failed: { method: "format" }, persisted: { path: "/p/x" } });
    expect(r[2]?.errorText).toBeUndefined();
    expect(r[2]?.persisted?.size).toBeUndefined();
  });
  it("starts no skill for a meta body without a header or a call, and keeps unrelated meta as injected", () => {
    const f = facts({ type: "user", isMeta: true, message: { content: "Base directory for this skill" } }, { type: "user", isMeta: true, message: { content: [{ type: "text", text: "plain meta" }] } });
    expect(f.some((x) => x.skill)).toBe(false);
    expect(f.filter((x) => x.turn && "injected" in x.turn)).toHaveLength(2);
  });
  it("labels a compact summary and a peer record without sender", () => {
    const f = facts({ type: "user", isCompactSummary: true, message: { content: "s" } }, { type: "user", isMeta: true, origin: { kind: "peer" }, message: { content: "m" } });
    expect(f[0]?.turn).toEqual({ injected: "compaction-summary" });
    expect(f[1]?.message).toEqual({ dir: "received" });
  });
  it("makes a prompt of a tag-less originless record and of a subagent's peer prompt with sender", () => {
    const f = facts({ type: "user", message: { content: "words" } });
    expect(f[0]?.turn).toMatchObject({ start: { fallback: true } });
    const s = factsOfThread(new Thread(true, "aa11").add({ type: "user", isSidechain: true, timestamp: T, origin: { kind: "peer", from: "m" }, message: { content: "hi" } }));
    expect(s.per[0]?.[0]?.message).toEqual({ dir: "received", peer: "m" });
  });
});

describe("sparse attachments and system records", () => {
  it("copes with attachments missing their fields", () => {
    const f = facts(
      { type: "attachment" }, { type: "attachment", attachment: { type: "hook_success" } }, { type: "attachment", attachment: { type: "hook_cancelled" } },
      { type: "attachment", attachment: { type: "hook_additional_context", content: { text: "abcd" } } }, { type: "attachment", attachment: { type: "instructions" } },
      { type: "attachment", attachment: { type: "nested_memory" } }, { type: "attachment", attachment: { type: "skill_listing", names: [1, "a"] } },
      { type: "attachment", attachment: { type: "queued_command" } },
    );
    expect(f.find((x) => x.hook?.event === "unknown" && x.hook.ok === undefined)).toBeDefined();
    expect(f.find((x) => x.instruction?.kind === "hook_context")?.instruction).toEqual({ kind: "hook_context", chars: 4 });
    expect(f.find((x) => x.skill)?.skill?.names).toEqual(["a"]);
    expect(f.filter((x) => x.rule)).toHaveLength(0);
    const q = f.find((x) => x.turn && "injected" in x.turn);
    expect(q?.turn).toEqual({ injected: "queued_command" });
    expect(q?.intervention).toBeUndefined();
  });
  it("copes with system records missing their fields", () => {
    const f = facts({ type: "system", subtype: "compact_boundary" }, { type: "system", subtype: "stop_hook_summary" }, { type: "system" });
    expect(f[0]?.compaction).toEqual({});
    expect(f[1]?.hook).toEqual({ event: "Stop", ok: true });
    expect(f[2]?.discriminators).toEqual([["type", "system"]]);
  });
});

describe("content helpers", () => {
  it("reads text, sizes and names defensively", () => {
    expect(textOf(5)).toBe("");
    expect(textOf([{ type: "text", text: "a" }, { type: "text" }, 3])).toBe("a");
    expect(resultChars(5)).toEqual({ chars: 0, opaque: 0 });
    expect(resultChars([{ type: "text", text: "ab" }, { type: "image", source: { data: "xyz" } }, { type: "image" }, 1])).toEqual({ chars: 2, opaque: 3 });
    expect(looseChars(["ab", { text: "c" }, { x: 1 }, 3])).toBe(3);
    expect(looseChars(null)).toBe(0);
    expect(firstLine("  \n \n")).toBeUndefined();
    expect(firstLine("a".repeat(600))).toHaveLength(500);
    expect(shellVerbOf(";")).toBeUndefined();
    expect(shellVerbOf("/usr/bin/sleep 1")).toBe("sleep");
    expect(shellVerbOf("A=1 B=2 ls")).toBe("ls");
    // the leading verb is the first statement's command word: an assignment-only statement has none
    expect(shellVerbOf("f=/tmp/x; sleep 100; tail $f")).toBeUndefined();
    expect(shellVerbOf("f=/tmp/x")).toBeUndefined();
    expect(shellVerbOf("A=1 sleep 5")).toBe("sleep");
    expect(inputKeyOf({ b: [{ z: 1, a: 2 }], a: null })).toBe('{"a":null,"b":[{"a":2,"z":1}]}');
    expect(skillNameFromBody("Base directory for this skill: /w/skills/x/\nbody")).toBe("x");
    expect(skillNameFromBody("nothing")).toBeUndefined();
    expect(toolOf("Glob", claudeTable)).toMatchObject({ kind: "list" });
    expect(toolOf("Unknown", { ...claudeTable, toolAliases: { Unknown: "Read" } })).toMatchObject({ name: "Read", kind: "read" });
  });
});
