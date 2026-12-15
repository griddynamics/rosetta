/** Output characters by path class: Codex exec items, the default class table, classing paths, code points (FR-TRNS-0075, 0113). Content is invented test data. */
import { describe, expect, it, afterEach } from "vitest";
import { codexRunner, threadOf as codexThread } from "../../dialects/codex-helpers.js";
import { CodexThread, idOf, writeCodexStore } from "../../../../fixtures/transcript/codex.js";
import { usage } from "../../../../fixtures/transcript/claude.js";
import { DEFAULT_PATH_CLASSES } from "../../../../../src/commands/transcript/tables/path-classes.js";
import { classPathsOf } from "../../../../../src/commands/transcript/engine/diag/roles.js";
import type { EntryFacts } from "../../../../../src/commands/transcript/dialects/types.js";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import * as path from "node:path";
import type { ExtractResult } from "../../../../../src/commands/transcript/output-types.js";
import { cpLen } from "../../../../../src/commands/transcript/engine/measure.js";

const runCodex = codexRunner();
async function call<T>(input: Record<string, unknown>): Promise<T> {
  const env = (await transcriptToolDef.run(input as never)) as unknown as { ok: boolean; result: T; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
const cleanups: Array<() => void> = [];
async function extract(input: Record<string, unknown>): Promise<ExtractResult> {
  const env = (await transcriptToolDef.run({ subcommand: "extract", ...input } as never)) as unknown as { ok: boolean; result: ExtractResult; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });
const counts = {
  threads: 1, turns: 1, prompts: 1, injected: 0, modelCalls: 0, toolCalls: 3, emptyInputCalls: 0, failedCalls: 0, failedTurns: 0, fileReads: 4, fileWrites: 1,
  fileEdits: 0, fileDeletes: 0, distinctFiles: 3, webRequests: 0, mcpCalls: 0, skillsLoaded: 0, hookRuns: 0, subagents: 0, tokens: {},
};

describe("FR-TRNS-0075 shell reads of a Codex exec call are classed", () => {
  const A = idOf(1);
  const base = (): CodexThread => new CodexThread(A).meta().started("a").context("a").user("a", "go");
  it("output characters of an exec call land in the class of the item's read path, not in none", async () => {
    const t = base().reason("a")
      .custom("a", "c1", "exec", 'const r = await tools.exec_command({cmd:"cat skills/a/SKILL.md"})')
      .item("a", { type: "CommandExecution", id: "exec-1", command: ["sh", "-c", "cat skills/a/SKILL.md"], parsed_cmd: [{ type: "read", cmd: "cat skills/a/SKILL.md", name: "SKILL.md", path: "skills/a/SKILL.md" }], status: "completed", exit_code: 0 })
      .output("a", "c1", "x".repeat(50), true)
      .custom("a", "c2", "exec", 'const r = await tools.exec_command({cmd:"cat src/a.ts"})')
      .item("a", { type: "CommandExecution", id: "exec-2", command: ["sh", "-c", "cat src/a.ts"], parsed_cmd: [{ type: "read", cmd: "cat src/a.ts", name: "a.ts", path: "src/a.ts" }], status: "completed", exit_code: 0 })
      .output("a", "c2", "y".repeat(30), true)
      .custom("a", "c3", "exec", 'const r = await tools.exec_command({cmd:"date"})')
      .item("a", { type: "CommandExecution", id: "exec-3", command: ["sh", "-c", "date"], parsed_cmd: [{ type: "unknown", cmd: "date" }], status: "completed", exit_code: 0 })
      .output("a", "c3", "z".repeat(7), true)
      .tur("a", "r1", new CodexThread("x").usage(1)).complete("a");
    const r = await runCodex([{ thread: t }], { path_classes: [...DEFAULT_PATH_CLASSES] });
    expect(codexThread(r, A).outputChars?.byClass).toEqual({ skill: 50, project: 37 });
  });
});

describe("FR-TRNS-0075 a call with no path under the default table is project; a caller table keeps none", () => {
  const A = idOf(1);
  it("default: project; caller list: none", async () => {
    const mk = () => new CodexThread(A).meta().started("a").context("a").user("a", "go").reason("a").call("a", "c1", "exec_command", { cmd: "date" }).output("a", "c1", "z".repeat(7)).tur("a", "r1", new CodexThread("x").usage(1)).complete("a");
    const d = await runCodex([{ thread: mk() }]);
    expect(codexThread(d, A).outputChars?.byClass).toEqual({ project: 7 });
    const c = await runCodex([{ thread: mk() }], { path_classes: [{ pattern: "**/*.md", class: "docs" }], path_classes_table: "caller" });
    expect(codexThread(c, A).outputChars?.byClass).toEqual({ none: 7 });
  });
});

describe("output classing paths (FR-TRNS-0075)", () => {
  const f = (inputKey: string | undefined, kind = "shell"): EntryFacts => ({ type: "x", discriminators: [], call: { tool: { raw: "T", name: "T", kind: kind as never }, ...(inputKey !== undefined ? { inputKey } : {}) } });
  it("takes an explicit path field, a skill load's SKILL.md, else the path tokens of command, cmd or pattern; a raw input is the command", () => {
    expect(classPathsOf(f('{"file_path":"/w/a.md","command":"cat /w/b.md"}'))).toEqual(["/w/a.md"]);
    expect(classPathsOf(f('{"skill":"hitl"}', "skill"))).toEqual(["skills/hitl/SKILL.md"]);
    expect(classPathsOf(f('{"command":"cd /work && cat skills/a/SKILL.md ./b.txt $HOME/x"}'))).toEqual(["/work", "skills/a/SKILL.md", "./b.txt"]);
    expect(classPathsOf(f('{"cmd":"ls","workdir":"/repo/x"}'))).toBeUndefined();
    expect(classPathsOf(f('{"cmd":"cat /repo/skills/a/SKILL.md"}'))).toEqual(["/repo/skills/a/SKILL.md"]);
    expect(classPathsOf(f('{"command":["bash","-lc","cat /w/x.md"]}'))).toEqual(["/w/x.md"]);
    // prose fields never class a call (FR-TRNS-0075): an Agent prompt or a WebFetch URL naming paths is path-less
    expect(classPathsOf(f('{"prompt":"read /w/skills/a/SKILL.md and /w/src/b.ts","description":"x"}'))).toBeUndefined();
    expect(classPathsOf(f('{"url":"https://h.example/a/b","prompt":"see /x/y"}'))).toBeUndefined();
    expect(classPathsOf(f("raw patch of ~/notes/a.md"))).toEqual(["~/notes/a.md"]);
    expect(classPathsOf(f('{"cmd":"ls"}'))).toBeUndefined();
    expect(classPathsOf(f('{"command":"cat AGENTS.md"}'))).toBeUndefined();
    expect(classPathsOf(f(undefined))).toBeUndefined();
  });
});

describe("codex item layer of output characters (FR-TRNS-0113)", () => {
  it("counts item output apart from the call layer: stats and thread rows keep the call layer only", async () => {
    const A = idOf(81);
    const t = new CodexThread(A).meta().started("a").context("a").user("a", "go")
      .call("a", "c1", "exec_command", { cmd: "cat /w/skills/x/SKILL.md /w/src/a.ts" }).tick(1)
      .item("a", { type: "CommandExecution", id: "c1", command: "cat /w/skills/x/SKILL.md /w/src/a.ts", aggregated_output: "abcdef", exit_code: 0, status: "completed", parsed_cmd: [{ type: "read", path: "/w/skills/x/SKILL.md" }] })
      .output("a", "c1", "abcd").tick(1)
      .item("a", { type: "McpToolCall", id: "m1", server: "srv", tool: "js", status: "completed", result: { content: [{ type: "text", text: "12345" }, { type: "image", data: "QUJD" }] } })
      .item("a", { type: "FileChange", id: "f1", status: "completed", changes: { "/w/b.ts": { type: "add" } }, stdout: "ok", stderr: "!" })
      .complete("a");
    const store = writeCodexStore([{ thread: t }]);
    cleanups.push(store.cleanup);
    const r = await extract({ agent: "codex", path: store.paths[0], sections: "stats,diagnostics" });
    expect(r.stats!.tool_output_chars).toBe(4);
    const il = r.diagnostics!.output_item_layer!;
    expect(il).toMatchObject({ chars: 14, opaque: 4, results: 3 });
    expect(il.by_tool["CommandExecution"]).toEqual({ mixed: 6 });
    expect(il.by_tool["FileChange"]).toEqual({ project: 3 });
    expect(Object.values(il.by_class).reduce((a, n) => a + n, 0)).toBe(14);
  });
});

describe("characters as code points (0075)", () => {
  it("an astral character counts once; a lone surrogate counts as one", () => {
    expect(cpLen("abc")).toBe(3);
    expect(cpLen("a\u{1F600}b\u{1F680}")).toBe(4);
    expect(cpLen("x\uD800")).toBe(2);
    expect(cpLen("\uDC00😀")).toBe(2);
  });
});
