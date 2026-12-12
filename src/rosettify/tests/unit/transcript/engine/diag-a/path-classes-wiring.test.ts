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
