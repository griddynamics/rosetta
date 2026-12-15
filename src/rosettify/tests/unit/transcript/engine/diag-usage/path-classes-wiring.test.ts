/** path_classes on all six layers. FR-TRNS-0003 (parameter, invalid_parameter), 0075 (glob, first match wins). */
import { DEFAULT_PATH_CLASSES } from "../../../../../src/commands/transcript/tables/path-classes.js";
import { describe, it, expect } from "vitest";
import { Command } from "commander";
import { registerTranscriptSubs } from "../../../../../src/frontends/cli.js";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import { buildTranscriptInput, parsePathClasses, resolveParams, type TranscriptInput } from "../../../../../src/commands/transcript/params.js";
import { transcriptHelpContent } from "../../../../../src/commands/transcript/help-content.js";
import { transcriptInputSchema, transcriptSchemasDict } from "../../../../../src/commands/transcript/schemas.js";
import { dispatch } from "../../../../../src/shared/dispatch.js";
import type { CommandInput } from "../../../../../src/registry/types.js";
import { classifier } from "../../../../../src/commands/transcript/engine/diag/output-chars.js";
import type { ExtractResult } from "../../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage } from "../../../../fixtures/transcript/claude.js";
import { session } from "../dig-lookup/helpers.js";

const run = async (input: Record<string, unknown>): Promise<{ ok: boolean; result?: ExtractResult; error?: string }> =>
  (await transcriptToolDef.run({ subcommand: "extract", ...input } as never)) as never;
function twoThreads() {
  const main = new Thread().prompt("go").tick(1)
    .assistant("m1", [toolUse("tm", "Agent", { subagent_type: "reviewer", prompt: "p" })], usage(10, 100, 5, 20)).tick(1)
    .result("tm", "started", { toolUseResult: { agentId: "aa11" } }).tick(1)
    .assistant("m2", [toolUse("b1", "Bash", { command: "false" }), toolUse("b2", "Bash", { command: "false" })], usage(5, 50, 0, 10)).tick(1)
    .results([{ id: "b1", content: "Exit code 1", error: true }, { id: "b2", content: "Exit code 1", error: true }]).tick(1)
    .assistant("m3", [toolUse("b3", "Bash", { command: "false" })], usage(5, 50, 0, 10)).tick(1)
    .result("b3", "Exit code 1", {}, true);
  const kid = new Thread(true, "aa11").plain("task").tick(1).assistant("k1", [textBlock("x")], usage(1, 10, 0, 1)).tick(1);
  return session({ main, subs: [{ agentId: "aa11", thread: kid }] });
}

const base = { subcommand: "extract", agent: "claude", path: "/definitely/missing" };
const GOOD = [{ pattern: "**/skills/**", class: "instruction", instruction: true }, { pattern: "**/*.ts", class: "project" }];

describe("0003 path_classes: parsing and validation", () => {
  it("absent, null or empty string is the empty list; a JSON string and a list give the same items", () => {
    for (const v of [undefined, null, ""]) expect(parsePathClasses(v)).toEqual({ ok: true, list: [] });
    expect(parsePathClasses(JSON.stringify(GOOD))).toEqual({ ok: true, list: GOOD });
    expect(parsePathClasses(GOOD)).toEqual({ ok: true, list: GOOD });
    expect(parsePathClasses([{ pattern: "a", class: "b", instruction: false }])).toEqual({ ok: true, list: [{ pattern: "a", class: "b" }] });
  });
  it("a bad item is rejected, naming it: not JSON, not a list, not an object, bad pattern, bad class, bad flag", () => {
    const bad = (v: unknown): string => {
      const r = parsePathClasses(v);
      if (r.ok) throw new Error("accepted");
      return r.detail;
    };
    expect(bad("{nope")).toMatch(/JSON list/);
    expect(bad('{"pattern":"a"}')).toMatch(/must be a list/);
    expect(bad(["x"])).toBe("path_classes item 1 must be an object");
    expect(bad([{ class: "c" }])).toBe("path_classes item 1: pattern must be a non-empty string");
    expect(bad([{ pattern: "a", class: "b" }, { pattern: "", class: "b" }])).toBe("path_classes item 2: pattern must be a non-empty string");
    expect(bad([{ pattern: "a", class: 3 }])).toBe("path_classes item 1: class must be a non-empty string");
    expect(bad([{ pattern: "a", class: "b", instruction: "yes" }])).toBe("path_classes item 1: instruction must be a boolean");
    expect(bad([[]])).toMatch(/must be an object/);
  });
  it("the delegate answers invalid_parameter with help, before anything is read", async () => {
    for (const v of ["{nope", [{ pattern: "a" }], [{ pattern: "a", class: "b", instruction: 1 }]]) {
      const r = await transcriptToolDef.run({ ...base, path_classes: v } as TranscriptInput);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/^invalid_parameter: path_classes/);
      expect(r.include_help).toBe(true);
    }
  });
  it("both input forms pass the checks through dispatch (the failure is the missing file, not the parameter)", async () => {
    for (const v of [GOOD, JSON.stringify(GOOD)]) {
      const r = await dispatch(transcriptToolDef, { ...base, path_classes: v } as CommandInput);
      expect(r.error).toMatch(/^path_not_found/);
    }
    const bad = await dispatch(transcriptToolDef, { ...base, path_classes: [{ pattern: "a" }] } as CommandInput);
    expect(bad.error).toBe("invalid_parameter: path_classes item 1: class must be a non-empty string");
  });
  it("dispatch rejects a value that is neither a string nor a list (schema layer)", async () => {
    const r = await dispatch(transcriptToolDef, { ...base, path_classes: 5 } as unknown as CommandInput);
    expect(r.ok).toBe(false);
  });
});

describe("path_classes: resolved params, schema, help, CLI", () => {
  it("defaults to the shipped table on extract (named), [] elsewhere, and accepts both forms", () => {
    const d = resolveParams({ agent: "claude", path: "/x" }, "extract");
    expect(d.path_classes).toEqual(DEFAULT_PATH_CLASSES);
    expect(d.path_classes_table).toBe("default");
    expect(resolveParams({ agent: "claude", path: "/x" }, "dig").path_classes).toEqual([]);
    expect(resolveParams({ agent: "claude", path: "/x", path_classes: GOOD }, "extract").path_classes_table).toBe("caller");
    expect(resolveParams({ agent: "claude", path: "/x", path_classes: JSON.stringify(GOOD) }, "extract").path_classes).toEqual(GOOD);
    expect(resolveParams({ agent: "claude", path: "/x", path_classes: GOOD }, "extract").path_classes).toEqual(GOOD);
  });
  it("layer 2: the schema takes a string or a list of objects with pattern and class required", () => {
    const p = (transcriptInputSchema as { properties: Record<string, { oneOf: Array<{ type: string; items?: { required?: string[] } }> }> }).properties["path_classes"]!;
    expect(p.oneOf.map((x) => x.type)).toEqual(["string", "array"]);
    expect(p.oneOf[1]!.items!.required).toEqual(["pattern", "class"]);
  });
  it("only extract takes it; its per-subcommand schema lists it, dig's does not", () => {
    const has = (k: string) => Object.keys((transcriptSchemasDict[k] as { properties: object }).properties).includes("path_classes");
    expect(has("TranscriptExtractInput")).toBe(true);
    expect(has("TranscriptDigInput")).toBe(false);
    expect(has("TranscriptLookupInput")).toBe(false);
  });
  it("layer 6: help lists it for extract with default [] and a description", () => {
    const i = transcriptHelpContent.inputs.find((x) => x.name === "path_classes")!;
    expect(i.subcommands).toEqual(["extract"]);
    expect(i.default).toBe("[]");
    expect(i.type).toBe("JSON string or list of objects");
    expect(i.description).toMatch(/glob/);
  });
  it("layer 4: --path-classes takes the JSON text as one value and reaches the input unchanged", async () => {
    let got: TranscriptInput | undefined;
    const program = new Command("rosettify").exitOverride().configureOutput({ writeErr: () => {}, writeOut: () => {} });
    registerTranscriptSubs(program.command("transcript").helpOption(false), async (i) => {
      got = i;
    });
    const json = JSON.stringify(GOOD);
    await program.parseAsync(["node", "rosettify", "transcript", "extract", "claude", "/x", "--path-classes", json]);
    expect(got).toEqual({ subcommand: "extract", agent: "claude", path: "/x", path_classes: json });
    expect(resolveParams(got!, "extract").path_classes).toEqual(GOOD);
    expect(buildTranscriptInput("extract", { agent: "claude", path: "/x" }, { pathClasses: json })["path_classes"]).toBe(json);
    await expect(program.parseAsync(["node", "rosettify", "transcript", "dig", "claude", "/x", "main", "--path-classes", json])).rejects.toThrow(/unknown option/);
  });
});

describe("FR-TRNS-0075 the default table classes every other path as project", () => {
  it("instruction paths keep their class; any other path is project; a caller list keeps unclassified", () => {
    const c = classifier(DEFAULT_PATH_CLASSES);
    expect(c("/w/skills/a/SKILL.md")).toBe("skill");
    expect(c("/w/src/a.ts")).toBe("project");
    expect(c("relative.txt")).toBe("project");
    expect(classifier([{ pattern: "**/*.md", class: "docs" }])("/w/src/a.ts")).toBe("unclassified");
  });
});

describe("default agent path classes (0119)", () => {
  const cls = classifier(DEFAULT_PATH_CLASSES);
  it("classes agent folders of agent config folders and plugins as agent, a workspace agents/ folder as project (0119.AC2)", () => {
    expect(cls("/w/.claude/agents/architect.md")).toBe("agent");
    expect(cls("/w/.codex/agents/reviewer.toml")).toBe("agent");
    expect(cls("/h/.claude/plugins/cache/r/r/1.0/agents/engineer.md")).toBe("agent");
    expect(cls("/w/agents/MEMORY.md")).toBe("project");
    expect(cls("agents/init-workspace-flow-state.md")).toBe("project");
  });
});

describe("FR-TRNS-0075 (amended): default path classes", () => {
  it("without path_classes the shipped table applies and the session names it; a given list replaces it", async () => {
    const s = twoThreads();
    const d = (await run({ agent: "claude", path: s.main, sections: "session" })).result!;
    expect(d.session!.path_classes).toEqual({ table: "default", name: "generic-agent-instructions", count: DEFAULT_PATH_CLASSES.length });
    const c = (await run({ agent: "claude", path: s.main, sections: "session", path_classes: [{ pattern: "**/*.ts", class: "code" }] })).result!;
    expect(c.session!.path_classes).toEqual({ table: "caller", count: 1 });
  });
  it("the table is data of instruction classes then the catch-all project class, first match wins", () => {
    expect(DEFAULT_PATH_CLASSES.slice(0, -1).every((x) => x.instruction === true)).toBe(true);
    expect(DEFAULT_PATH_CLASSES[DEFAULT_PATH_CLASSES.length - 1]).toMatchObject({ pattern: "**", class: "project", instruction: false });
    expect(DEFAULT_PATH_CLASSES[0]).toMatchObject({ pattern: "**/SKILL.md", class: "skill" });
  });
});
