/** CLI and MCP give identical results for one probe file; the six layers carry probes, tool and role. FR-TRNS-0003, 0097, 0098. */
import { describe, it, expect, afterEach } from "vitest";
import { Command } from "commander";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { registerTranscriptSubs } from "../../../../src/frontends/cli.js";
import { dispatch } from "../../../../src/shared/dispatch.js";
import { transcriptToolDef, type TranscriptInput } from "../../../../src/commands/transcript/index.js";
import { PROBES_TOPIC, transcriptHelpContent } from "../../../../src/commands/transcript/help-content.js";
import { transcriptSchemasDict } from "../../../../src/commands/transcript/schemas.js";
import { Thread, mainWithCalls, session, toolUse, usage } from "../engine/dig-lookup/helpers.js";

const dirs: string[] = [];
afterEach(() => { while (dirs.length > 0) fs.rmSync(dirs.pop()!, { recursive: true, force: true }); });

async function parseCli(...argv: string[]): Promise<TranscriptInput> {
  let got: TranscriptInput | undefined;
  const program = new Command("rosettify").exitOverride().configureOutput({ writeErr: () => {}, writeOut: () => {} });
  registerTranscriptSubs(program.command("transcript").helpOption(false), async (i) => { got = i; });
  await program.parseAsync(["node", "rosettify", "transcript", ...argv]);
  return got as TranscriptInput;
}

const PROBES = [
  { id: "echoed", pattern: "echo 1" },
  { id: "bash-tool", pattern: "echo", tool: "Bash", role: "tool_call", max: 5 },
  { id: "order", pattern: "echo 0", before: "echoed", order_scope: "thread" },
];

describe("CLI and MCP agree", () => {
  it("--probes <file> through the CLI parser and probes as an object list give the same result", async () => {
    const s = session({ main: mainWithCalls(3) });
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-probes-"));
    dirs.push(d);
    const file = path.join(d, "probes.json");
    fs.writeFileSync(file, JSON.stringify(PROBES));
    const cli = await parseCli("lookup", "claude", s.main, "--probes", file);
    expect(cli).toEqual({ subcommand: "lookup", agent: "claude", path: s.main, probes: file });
    const a = await dispatch(transcriptToolDef, cli);
    const b = await dispatch(transcriptToolDef, { subcommand: "lookup", agent: "claude", path: s.main, probes: PROBES });
    const c = await dispatch(transcriptToolDef, { subcommand: "lookup", agent: "claude", path: s.main, probes: JSON.stringify(PROBES) });
    expect(a.ok).toBe(true);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).toBe(JSON.stringify(c));
    expect((a.result as { probe_summary: unknown }).probe_summary).toEqual({ pass: 3, fail: 0, not_recorded: 0 });
  });
  it("--tool and --role reach the input; the query stays optional", async () => {
    expect(await parseCli("lookup", "claude", "/x", "needle", "--tool", "Bash", "--role", "tool_result")).toMatchObject({ query: "needle", tool: "Bash", role: "tool_result" });
    expect(await parseCli("lookup", "claude", "/x", "--role", "plan")).toEqual({ subcommand: "lookup", agent: "claude", path: "/x", role: "plan" });
  });
  it("tool/role filters give the same result on both surfaces", async () => {
    const t = new Thread().prompt("go").tick(1).assistant("m", [toolUse("t0", "Bash", { command: "echo marker-word" })], usage(1, 0, 0, 1)).tick(1).result("t0", "marker-word out");
    const s = session({ main: t });
    const cli = await parseCli("lookup", "claude", s.main, "marker-word", "--tool", "Bash", "--role", "tool_result");
    const a = await dispatch(transcriptToolDef, cli);
    const b = await dispatch(transcriptToolDef, { subcommand: "lookup", agent: "claude", path: s.main, query: "marker-word", tool: "Bash", role: "tool_result" });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect((a.result as { matches: Array<{ ref: string }> }).matches.map((m) => m.ref)).toEqual(["main:3"]);
  });
});

describe("malformed probes reach the delegate through dispatch (both frontends validate the schema first)", () => {
  it("a probe with no pattern, and one with a string min, are invalid_probe naming the probe, not a schema error", async () => {
    const s = session({ main: mainWithCalls(1) });
    const noPattern = await dispatch(transcriptToolDef, { subcommand: "lookup", agent: "claude", path: s.main, probes: [{ id: "np" }] });
    expect(noPattern.ok).toBe(false);
    expect(noPattern.error).toContain("invalid_probe: np pattern");
    const badMin = await dispatch(transcriptToolDef, { subcommand: "lookup", agent: "claude", path: s.main, probes: [{ id: "bm", pattern: "x", min: "1" }] });
    expect(badMin.error).toContain("invalid_probe: bm min");
    expect(badMin.include_help).toBe(false);
  });
});

describe("six layers (FR-TRNS-0003.AC3)", () => {
  it("input schema, per-subcommand schema, help inputs, notes and error list carry probes, tool and role", () => {
    const props = (transcriptToolDef.inputSchema as { properties: Record<string, unknown> }).properties;
    for (const f of ["probes", "tool", "role"]) expect(props[f]).toBeDefined();
    const lookup = transcriptSchemasDict["TranscriptLookupInput"] as { properties: Record<string, unknown>; required: string[] };
    expect(Object.keys(lookup.properties)).toEqual(expect.arrayContaining(["probes", "tool", "role", "query"]));
    expect(lookup.required).toEqual(["agent", "path"]);
    const names = transcriptHelpContent.inputs.map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(["probes", "tool", "role"]));
    expect(transcriptHelpContent.inputs.find((i) => i.name === "query")?.default).toBe("required unless probes is given");
    expect(transcriptHelpContent.errors.other).toContain("invalid_probe");
    // probe rules and examples live in the help topic probes; the default help names the topic
    expect(transcriptHelpContent.notes.join(" ")).toContain("help topic probes");
    expect(PROBES_TOPIC.notes.join(" ")).toContain("the tool ships no probes");
    expect(JSON.stringify(PROBES_TOPIC.examples.mcp)).toContain("order_scope");
  });
  it("the probe item schema and output shapes are in the dict", () => {
    for (const n of ["TranscriptProbe", "ProbeRow", "ProbeOrder", "ProbeSummary"]) expect(transcriptSchemasDict[n]).toBeDefined();
  });
});
