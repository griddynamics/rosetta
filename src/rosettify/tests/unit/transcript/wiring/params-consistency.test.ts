/** TRANSCRIPT_PARAMS vs every layer. 0003.AC3, 0001.AC1, schema dict completeness. Type-checked by typecheck:tests. */
import { describe, it, expect } from "vitest";
import type { CommandInput } from "../../../../src/registry/types.js";
import {
  TRANSCRIPT_PARAMS, TRANSCRIPT_SUBCOMMANDS, cliOptionsFor, parsePathClasses, type TranscriptField,
} from "../../../../src/commands/transcript/params.js";
import { transcriptInputSchema, transcriptSchemasDict } from "../../../../src/commands/transcript/schemas.js";
import { PATH_CLASSES_TOPIC, transcriptHelpContent, PARAM_DESCRIPTIONS } from "../../../../src/commands/transcript/help-content.js";
import { OUTPUT_TYPE_NAMES } from "../../../../src/commands/transcript/output-types.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import { getMcpTools, getCliTools } from "../../../../src/registry/index.js";

// Compile-time layer 1 check: a row whose field is missing from CommandInput fails typecheck:tests.
type RowsAreInputFields = { [K in TranscriptField]?: CommandInput[K] };
const probe: RowsAreInputFields = { agent: "claude", path: "/x", area: ["main"], budget_bytes: 1, include_sqlite: true };

const FIELDS = TRANSCRIPT_PARAMS.map((r) => r.field as string);

describe("TRANSCRIPT_PARAMS layers", () => {
  it("probe compiles and rows are unique", () => {
    expect(probe.agent).toBe("claude");
    expect(new Set(FIELDS).size).toBe(FIELDS.length);
  });
  it("layer 2: every row is in inputSchema.properties and nothing else is", () => {
    const props = Object.keys((transcriptInputSchema as { properties: object }).properties);
    expect(props.sort()).toEqual([...FIELDS].sort());
  });
  it("layer 2: no required list, no enum on agent or level, enum on subcommand", () => {
    const s = transcriptInputSchema as { required?: unknown; properties: Record<string, { enum?: string[] }> };
    expect(s.required).toBeUndefined();
    expect(s.properties["agent"]!.enum).toBeUndefined();
    expect(s.properties["level"]!.enum).toBeUndefined();
    expect(s.properties["subcommand"]!.enum).toEqual(["stats", "extract", "dig", "lookup"]);
  });
  it("layer 2: descriptions exist for every row", () => {
    for (const f of FIELDS) expect(PARAM_DESCRIPTIONS[f as TranscriptField].length).toBeGreaterThan(0);
  });
  it("layer 4: every non-positional row has a flag on each of its subcommands, positionals do not", () => {
    for (const row of TRANSCRIPT_PARAMS as readonly {
      field: string; subcommands: readonly string[]; cli?: { positional?: number; flag?: string; positionalFor?: string };
    }[]) {
      for (const sub of TRANSCRIPT_SUBCOMMANDS) {
        const has = cliOptionsFor(sub).some((o) => o.field === row.field);
        const expected =
          row.subcommands.includes(sub) && row.cli?.flag !== undefined && row.cli.positionalFor !== sub;
        expect(has, `${row.field} on ${sub}`).toBe(expected);
      }
      if (row.field !== "subcommand") expect(row.cli, row.field).toBeDefined();
    }
  });
  it("layer 6 / FR-TRNS-0003.AC3: help lists every input except subcommand, with a default", () => {
    const names = transcriptHelpContent.inputs.map((i) => i.name);
    expect(names.sort()).toEqual(FIELDS.filter((f) => f !== "subcommand").sort());
    for (const i of transcriptHelpContent.inputs) expect(i.default.length).toBeGreaterThan(0);
    const byName = Object.fromEntries(transcriptHelpContent.inputs.map((i) => [i.name, i.default]));
    expect(byName["large_words"]).toBe("100");
    expect(byName["large_chars"]).toBe("1000");
    expect(byName["budget_bytes"]).toBe("stats 20000, extract 25000, dig 28000");
    expect(byName["level"]).toBe('"truncated"');
    expect(byName["include_sqlite"]).toBe("false");
    expect(byName["agent"]).toBe("required");
  });
});

describe("registration and schemas", () => {
  it("FR-TRNS-0001.AC1: one MCP tool transcript with the exact subcommand enum", () => {
    const tools = getMcpTools().filter((t) => t.name === "transcript");
    expect(tools).toHaveLength(1);
    const props = (tools[0]!.inputSchema as { properties: Record<string, { enum: string[] }> }).properties;
    expect(props["subcommand"]!.enum).toEqual(["stats", "extract", "dig", "lookup"]);
    expect(getCliTools().some((t) => t.name === "transcript")).toBe(true);
  });
  it("every named output type has a dict entry and every $ref resolves", () => {
    for (const n of OUTPUT_TYPE_NAMES) expect(transcriptSchemasDict[n], n).toBeDefined();
    const refs: string[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") {
        for (const [k, x] of Object.entries(v)) {
          if (k === "$ref") refs.push(x as string);
          else walk(x);
        }
      }
    };
    walk(transcriptSchemasDict);
    expect(refs.length).toBeGreaterThan(40);
    for (const r of refs) expect(transcriptSchemasDict[r], r).toBeDefined();
  });
  it("per-subcommand input schemas list their required fields", () => {
    const req = (k: string) => (transcriptSchemasDict[k] as { required: string[] }).required;
    expect(req("TranscriptExtractInput")).toEqual(["agent", "path"]);
    expect(req("TranscriptDigInput")).toEqual(["agent", "path", "area"]);
    expect(req("TranscriptLookupInput")).toEqual(["agent", "path"]);
  });
  it("the tool def carries the envelope output schema, the help content and the schemas dict", () => {
    expect(Object.keys((transcriptToolDef.outputSchema as { properties: object }).properties)).toEqual([
      "ok", "result", "error", "include_help",
    ]);
    // the schemas moved to the help topic `schemas` (FR-HELP-0002): the default help carries none
    expect((transcriptToolDef.helpContent as { schemas?: unknown }).schemas).toBeUndefined();
    // four topics together hold the whole dict, none shared, each under the output ceiling
    const a = transcriptToolDef.helpTopics?.["schemas"]?.["schemas"] as Record<string, unknown>;
    const b = transcriptToolDef.helpTopics?.["schemas-dig-lookup"]?.["schemas"] as Record<string, unknown>;
    const c = transcriptToolDef.helpTopics?.["schemas-diagnostics"]?.["schemas"] as Record<string, unknown>;
    expect({ ...a, ...b, ...c, ...transcriptToolDef.helpTopics?.["schemas-stats"]?.["schemas"] as object }).toEqual(transcriptSchemasDict);
    const d = transcriptToolDef.helpTopics?.["schemas-stats"]?.["schemas"] as Record<string, unknown>;
    expect(Object.keys(d)).toEqual(["TranscriptStatsInput", "StatsResult", "StatsTableShown", "StatsText"]);
    expect(Object.keys(a).length + Object.keys(b).length + Object.keys(c).length + Object.keys(d).length).toBe(Object.keys(transcriptSchemasDict).length);
    for (const t of [a, b, c]) expect(JSON.stringify(t).length).toBeLessThan(28_000);
  });
  it("help carries a first-call recipe and a path_classes example that the command accepts", () => {
    const h = transcriptHelpContent;
    expect(h.first_call[0]).toContain("transcript stats <agent> <path>");
    expect(h.first_call[1]).toContain("transcript extract <agent> <path> --sections turns");
    expect(h.first_call.join(" ")).toMatch(/--sections threads[\s\S]*lookup[\s\S]*dig/);
    const list = PATH_CLASSES_TOPIC.path_classes_example.mcp.path_classes;
    expect(parsePathClasses(list)).toEqual({ ok: true, list: expect.arrayContaining([expect.objectContaining({ class: "skill", instruction: true })]) });
    expect(PATH_CLASSES_TOPIC.path_classes_example.cli).toContain(JSON.stringify(list));
    expect(h.notes.join(" ")).toContain("--budget_bytes");
  });
});
