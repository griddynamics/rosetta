/** The transcript CLI row parser (commander) builds the same input object as MCP. 0001.AC2, 0003, 0092, 0096. */
import { describe, it, expect } from "vitest";
import { Command } from "commander";
import { registerTranscriptSubs } from "../../../../src/frontends/cli.js";
import type { TranscriptInput } from "../../../../src/commands/transcript/params.js";

async function parse(...argv: string[]): Promise<TranscriptInput> {
  let got: TranscriptInput | undefined;
  const program = new Command("rosettify").exitOverride().configureOutput({ writeErr: () => {}, writeOut: () => {} });
  const t = program.command("transcript").helpOption(false);
  registerTranscriptSubs(t, async (i) => {
    got = i;
  });
  await program.parseAsync(["node", "rosettify", "transcript", ...argv]);
  if (!got) throw new Error("action did not run");
  return got;
}

describe("transcript CLI rows", () => {
  it("FR-TRNS-0096: a quoted query after a repeatable --area is kept as the query", async () => {
    expect(await parse("lookup", "claude", "/x", "--area", "s01", "git push")).toEqual({
      subcommand: "lookup", agent: "claude", path: "/x", query: "git push", area: ["s01"],
    });
  });
  it("the query may come first and may start with a dash", async () => {
    const i = await parse("lookup", "claude", "/x", "-rf now", "--regex", "--max-matches", "7");
    expect(i).toMatchObject({ query: "-rf now", regex: true, max_matches: 7 });
  });
  it("list options accumulate, split on commas and whitespace", async () => {
    const i = await parse("extract", "claude", "/x", "--area", "main:1-3,s01", "--area", "s02", "--exclude-add", "a.b c.d");
    expect(i["area"]).toEqual(["main:1-3", "s01", "s02"]);
    expect(i["exclude_add"]).toEqual(["a.b", "c.d"]);
  });
  it("FR-TRNS-0092: dig takes a trailing variadic positional area", async () => {
    const i = await parse("dig", "codex", "/x", "main:5-9,s01", "s02", "--level", "full");
    expect(i).toEqual({ subcommand: "dig", agent: "codex", path: "/x", area: ["main:5-9", "s01", "s02"], level: "full" });
  });
  it("numbers are numbers; a non-number is passed raw so dispatch can reject it", async () => {
    const i = await parse("extract", "claude", "/x", "--budget-bytes", "123", "--top-n", "abc");
    expect(i).toMatchObject({ budget_bytes: 123, top_n: "abc" });
  });
  it("snake_case spellings printed by help are accepted as hidden aliases of the kebab flags", async () => {
    const i = await parse("extract", "claude", "/x", "--budget_bytes", "123", "--top_n", "5", "--exclude_add", "a.b c.d", "--include_sqlite", "--path_classes", "[]");
    expect(i).toMatchObject({ budget_bytes: 123, top_n: 5, exclude_add: ["a.b", "c.d"], include_sqlite: true, path_classes: "[]" });
    const l = await parse("lookup", "claude", "/x", "q", "--max_matches", "3");
    expect(l).toMatchObject({ query: "q", max_matches: 3 });
  });
  it("boolean flags are set only when present; options are named per subcommand", async () => {
    const off = await parse("extract", "claude", "/x");
    expect(off).toEqual({ subcommand: "extract", agent: "claude", path: "/x" });
    const on = await parse("extract", "cursor", "/x", "--include-sqlite", "--sqlite-path", "/db", "--include-workspace-meta", "--codex-root", "/r");
    expect(on).toMatchObject({ include_sqlite: true, sqlite_path: "/db", include_workspace_meta: true, codex_root: "/r" });
    await expect(parse("extract", "claude", "/x", "--regex")).rejects.toThrow(/unknown option/);
  });
  it("missing positionals reach the delegate as absent fields", async () => {
    expect(await parse("dig", "claude", "/x")).toEqual({ subcommand: "dig", agent: "claude", path: "/x" });
    expect(await parse("lookup")).toEqual({ subcommand: "lookup" });
  });
});
