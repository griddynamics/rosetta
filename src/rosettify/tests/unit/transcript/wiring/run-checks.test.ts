/** runTranscript routing and input check order. 0001, 0002, 0003, 0030.AC2, 0090, 0096, 0099. */
import { describe, it, expect } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import { dispatch } from "../../../../src/shared/dispatch.js";
import { buildTranscriptInput, resolveParams, toList } from "../../../../src/commands/transcript/params.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import type { EnrichedEnvelope, RunEnvelope } from "../../../../src/registry/types.js";

const run = (i: Record<string, unknown>): Promise<RunEnvelope<unknown>> => transcriptToolDef.run(i);

describe("runTranscript checks", () => {
  it("no subcommand returns the help content", async () => {
    const r = await run({});
    expect(r.ok).toBe(true);
    expect((r.result as { name: string }).name).toBe("transcript");
  });
  it("an unknown subcommand is a usage error naming the valid ones", async () => {
    const r = await run({ subcommand: "summary" });
    expect(r).toMatchObject({ ok: false, include_help: true });
    expect(r.error).toBe("unknown_command: summary | valid: stats, extract, dig, lookup");
  });
  it("FR-TRNS-0001.AC3: through dispatch (MCP path), summary is a usage error with help attached", async () => {
    const r = await dispatch(transcriptToolDef, { subcommand: "summary" });
    expect(r.ok).toBe(false);
    expect(r.include_help).toBe(true);
    expect(r.help).toMatchObject({ name: "transcript" });
  });
  it("missing agent, then missing path, are usage errors", async () => {
    expect(await run({ subcommand: "extract" })).toMatchObject({ error: "missing required field: agent", include_help: true });
    expect(await run({ subcommand: "extract", agent: "claude" })).toMatchObject({
      error: "missing required field: path", include_help: true,
    });
  });
  it("FR-TRNS-0002.AC1: unsupported_agent lists the four values and attaches help", async () => {
    const r = await dispatch(transcriptToolDef, { subcommand: "extract", agent: "gemini", path: "/x" });
    expect(r.error).toBe("unsupported_agent: gemini | valid: claude, codex, copilot, cursor");
    expect(r.help).toBeDefined();
  });
  it("FR-TRNS-0003.AC2: budget_bytes 0 is invalid_parameter naming the field, for every integer field", async () => {
    // max_matches 0 is the count-only lookup (FR-TRNS-0125)
    for (const f of ["budget_bytes", "large_words", "large_chars", "truncate_words", "collapse_min", "top_n", "gap_seconds"]) {
      const r = await run({ subcommand: "extract", agent: "claude", path: "/x", [f]: 0 });
      expect(r.error, f).toBe(`invalid_parameter: ${f} must be a positive integer`);
      expect(r.include_help).toBe(true);
    }
    expect((await run({ subcommand: "extract", agent: "claude", path: "/x", top_n: -3 })).error).toContain("top_n");
  });
  it("FR-TRNS-0090.AC2: dig without area is a missing field with help; an empty area string too", async () => {
    expect(await run({ subcommand: "dig", agent: "claude", path: "/x" })).toMatchObject({
      error: "missing required field: area", include_help: true,
    });
    expect((await run({ subcommand: "dig", agent: "claude", path: "/x", area: " , " })).error).toContain("area");
  });
  it("FR-TRNS-0099.AC1 / 0030.AC2: invalid level lists truncated and full, help attached", async () => {
    for (const level of ["summary", "overview"]) {
      const r = await run({ subcommand: "dig", agent: "claude", path: "/x", area: "main", level });
      expect(r).toMatchObject({ error: `invalid_level: ${level} | valid: truncated, full`, include_help: true });
    }
  });
  it("FR-TRNS-0096: missing_query is a usage error; invalid_regex carries no help (FR-TRNS-0124)", async () => {
    expect(await run({ subcommand: "lookup", agent: "claude", path: "/x" })).toMatchObject({
      error: "missing_query: query must not be empty", include_help: true,
    });
    const r = await run({ subcommand: "lookup", agent: "claude", path: "/x", query: "(", regex: true });
    expect(r.error).toMatch(/^invalid_regex: /);
    expect(r.include_help).toBe(false);
  });
  it("a regex-looking query is fine without the regex switch", async () => {
    const r = await run({ subcommand: "lookup", agent: "claude", path: "/definitely/missing", query: "(" });
    expect(r.error).toMatch(/^path_not_found/);
  });
  it("FR-TRNS-0099.AC2: path_not_found has no help", async () => {
    const r = await dispatch(transcriptToolDef, { subcommand: "extract", agent: "claude", path: "/definitely/missing" });
    expect(r.error).toBe("path_not_found: path: /definitely/missing");
    expect(r.help).toBeUndefined();
  });
  it("area given as a string array is accepted by the schema and the check", async () => {
    const r = await dispatch(transcriptToolDef, { subcommand: "dig", agent: "claude", path: "/definitely/missing", area: ["main:1-3"] });
    expect(r.error).toMatch(/^path_not_found/);
  });
});

describe("params", () => {
  it("applies defaults per subcommand", () => {
    const e = resolveParams({ agent: "claude", path: "/x" }, "extract");
    expect(e).toMatchObject({ budget_bytes: 25000, large_words: 100, large_chars: 1000, collapse_min: 2, top_n: 20, gap_seconds: 60, include_sqlite: false });
    expect(e.exclude_add).toEqual([]);
    expect(e.area).toBeUndefined();
    const d = resolveParams({ agent: "claude", path: "/x", area: "main:1-3, s01" }, "dig");
    expect(d).toMatchObject({ budget_bytes: 28000, level: "truncated", truncate_words: 100, area: ["main:1-3", "s01"] });
    const l = resolveParams({ agent: "claude", path: "/x", query: "q" }, "lookup");
    expect(l).toMatchObject({ max_matches: 50, regex: false, query: "q" });
    expect(l.budget_bytes).toBeUndefined();
  });
  it("FR-TRNS-0003.AC1 input path: large_words 50 is carried", () => {
    expect(resolveParams({ agent: "claude", path: "/x", large_words: 50 }, "extract").large_words).toBe(50);
  });
  it("CLI and MCP shaped inputs resolve and dispatch identically (0001.AC2 at delegate level)", async () => {
    const cli = buildTranscriptInput("extract", { agent: "claude", path: "/definitely/missing" }, { topN: 5, includeSqlite: true });
    const mcp = { subcommand: "extract", agent: "claude", path: "/definitely/missing", top_n: 5, include_sqlite: true };
    expect(cli).toEqual(mcp);
    const a = (await dispatch(transcriptToolDef, cli)) as EnrichedEnvelope<unknown>;
    const b = (await dispatch(transcriptToolDef, mcp)) as EnrichedEnvelope<unknown>;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it("toList splits on commas and whitespace and flattens arrays", () => {
    expect(toList("a,b  c")).toEqual(["a", "b", "c"]);
    expect(toList(["a b", "c,d"])).toEqual(["a", "b", "c", "d"]);
    expect(toList(undefined)).toEqual([]);
  });
});

describe("errors module", () => {
  it("usage flag follows the code table", () => {
    expect(new TranscriptError("invalid_area", "x").usage).toBe(true);
    expect(new TranscriptError("not_main_file", "x").usage).toBe(false);
    expect(new TranscriptError("not_main_file", "x").toEnvelope().error).toBe("not_main_file: x");
  });
});

describe("FR-TRNS-0038.AC2: authored strings carry no internal ids", () => {
  const ID = /\b(?:[A-Z]{2,5}-)?(?:FR|NFR|INT|DATA)-[A-Z]+-\d{4}|CTORNDGAIN|\bAC\d\b|\bS\d+[ab]?\b|\bD\d{1,2}\b/;
  const collect = (v: unknown, out: string[] = []): string[] => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach((x) => collect(x, out));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => collect(x, out));
    return out;
  };
  it("help content, schema descriptions and error strings are clean", async () => {
    const strings = collect(transcriptToolDef.helpContent).concat(collect(transcriptToolDef.inputSchema));
    strings.push(transcriptToolDef.brief, transcriptToolDef.description);
    for (const i of [
      { subcommand: "x" }, { subcommand: "dig", agent: "gemini", path: "/p" }, { subcommand: "extract", agent: "claude", path: "/p", top_n: 0 },
      { subcommand: "dig", agent: "claude", path: "/p", area: "m", level: "q" }, { subcommand: "lookup", agent: "claude", path: "/p" },
      { subcommand: "lookup", agent: "claude", path: "/p", query: "(", regex: true }, { subcommand: "extract" },
    ]) strings.push((await run(i)).error ?? "");
    expect(strings.filter((s) => ID.test(s))).toEqual([]);
  });

  it("FR-TRNS-0092.AC4: a reversed range is invalid_area with help, before any file is touched", async () => {
    const r = await dispatch(transcriptToolDef, { subcommand: "dig", agent: "claude", path: "/missing", area: "main:40-10" });
    expect(r.error).toBe("invalid_area: main:40-10 | range starts after its end");
    expect(r.help).toMatchObject({ name: "transcript" });
  });
  it("FR-TRNS-0092: a malformed area item is invalid_area for any subcommand; a valid area passes the check", async () => {
    for (const sub of ["stats", "extract", "dig", "lookup"]) {
      const r = await run({ subcommand: sub, agent: "claude", path: "/missing", query: "q", area: ["main:1", "nope"] });
      expect(r.error, sub).toMatch(/^invalid_area: nope \|/);
    }
    const r = await run({ subcommand: "dig", agent: "claude", path: "/missing/x.jsonl", area: "main:1-3,s01e9dd6b" });
    expect(r.error).toMatch(/^path_not_found/);
  });
});
