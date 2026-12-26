/** Help text names only forms that work; field notes define the path classes mixed and opaque. FR-TRNS-0003. */
import { describe, expect, it } from "vitest";
import { EXTRACT_FIELD_NOTES, transcriptHelpContent, PATH_CLASSES_TOPIC } from "../../../../src/commands/transcript/help-content.js";
import { dispatch } from "../../../../src/shared/dispatch.js";
import { helpToolDef } from "../../../../src/commands/help/index.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import { DEFAULT_PATH_CLASSES } from "../../../../src/commands/transcript/tables/path-classes.js";
import type { ExtractResult } from "../../../../src/commands/transcript/output-types.js";
import { usage } from "../../../fixtures/transcript/claude.js";

const run = async (input: Record<string, unknown>): Promise<{ ok: boolean; result?: ExtractResult; error?: string }> =>
  (await transcriptToolDef.run({ subcommand: "extract", ...input } as never)) as never;

describe("transcript help text", () => {
  it("the schemas topic is named by the forms `help transcript --topic schemas` and `transcript --help --topic schemas`", () => {
    const how = transcriptHelpContent.topics[0]!.how;
    expect(how).toContain("help transcript --topic schemas");
    expect(how).toContain("transcript --help --topic schemas");
    expect(how).not.toContain("transcript help --topic");
  });

  it("field notes define path classes mixed and opaque", () => {
    const notes = EXTRACT_FIELD_NOTES.join("\n");
    expect(notes).toMatch(/`mixed` = paths of several classes/);
    expect(notes).toMatch(/`opaque` \(images, encrypted results\) is counted apart/);
  });

  it("derived and built-in defaults are named, not `none` (FR-TRNS-0003.AC3)", () => {
    const def = (n: string) => (transcriptHelpContent.inputs as { name: string; default: string }[]).find((x) => x.name === n)!.default;
    expect(def("sections")).toBe("every section");
    expect(def("codex_root")).toBe("derived from path");
    expect(def("sqlite_path")).toContain("state.vscdb");
    expect(def("kind")).toBe("none");
  });

  it("directives state the 28,000-character ceiling once, how outputs stay under it, and the NEVER rule (FR-TRNS-0100)", () => {
    const f = transcriptHelpContent.directives;
    expect(f[0]).toMatch(/^MUST keep each call's output at or under 28,000 characters/);
    expect(f[0]).toContain("2 KB");
    expect(f[0]).toContain("nothing is lost, it pages");
    expect(f[0]).toContain("`--offset` continues long lists");
    expect(f[0]).toContain("`--part`");
    expect(f[0]).toContain("next_offset");
    expect(f[1]).toMatch(/^NEVER redirect, pipe, slice or save output/);
    expect(f[1]).toContain("budget_bytes above 28000 is lowered to it");
    expect(Object.keys(transcriptHelpContent).indexOf("directives")).toBe(Object.keys(transcriptHelpContent).indexOf("first_call") - 1);
    // stated once: the notes do not repeat it
    expect(transcriptHelpContent.notes.join(" ")).not.toContain("28,000");
  });

  it("the recipe gives main and all-thread calls, diagnostics, paged threads, role lookups and dig; field notes cover the new fields", () => {
    const r = transcriptHelpContent.first_call.join("\n");
    // stats comes first, the summary second, entries last (FR-TRNS-0135)
    expect(transcriptHelpContent.first_call.map((x) => x.split(" (")[0])).toEqual([
      expect.stringMatching(/^1\. ORIENT: transcript stats <agent> <path>/), expect.stringMatching(/^2\. SUMMARY: transcript extract/), expect.stringMatching(/^3\. LIST any kind of thing/), expect.stringMatching(/^4\. DIG: transcript lookup/), expect.any(String),
    ]);
    expect(r).toContain("--sections diagnostics --top-n 5");
    expect(r).toContain("--regex --role <role> --max-matches 300");
    const n = [...transcriptHelpContent.field_notes, ...EXTRACT_FIELD_NOTES].join("\n");
    for (const k of ["token_split", "phases", "file_line", "regex-heuristic", "context_window_limit"]) expect(n).toContain(k);
  });
});

describe("FR-HELP-0002 (amended): help topic schemas", () => {
  it("the default help has no schemas, is small and names the topic; the topic serves the schemas", async () => {
    const d = (await helpToolDef.run({ subcommand: "transcript" })).result as Record<string, unknown>;
    expect(d["schemas"]).toBeUndefined();
    expect(JSON.stringify(d).length).toBeLessThan(15_000);
    expect(JSON.stringify(d["topics"])).toContain("--topic schemas");
    const t = (await helpToolDef.run({ subcommand: "transcript", topic: "schemas" })).result as Record<string, unknown>;
    expect(t).toMatchObject({ name: "transcript", topic: "schemas" });
    expect(Object.keys(t["schemas"] as object)).toContain("ExtractResult");
  });
  it("an unknown topic is an error naming the valid ones", async () => {
    const r = await helpToolDef.run({ subcommand: "transcript", topic: "nope" });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("valid: schemas");
  });
  it("a usage error with help attached stays small", async () => {
    // a usage error that still attaches help (an invalid level); invalid_probe no longer does (FR-TRNS-0124)
    const r = (await dispatch(transcriptToolDef, { subcommand: "dig", agent: "claude", path: "/x", area: "main", level: "summary" })) as { ok: boolean; help?: unknown };
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.help).length).toBeLessThan(15_000);
    expect(JSON.stringify(r.help)).not.toContain("TranscriptExtractInput");
  });
  it("the help gives units, the first-call recipe with thread paging and the default path class table", () => {
    const h = transcriptHelpContent;
    expect(h.field_notes.join(" ")).toMatch(/context_jumps\.increase are in tokens/);
    expect(EXTRACT_FIELD_NOTES.join(" ")).toMatch(/no_hook_context[^"]*no hook-injected context/);
    expect(h.first_call.join(" ")).toMatch(/transcript stats[\s\S]*--sections diagnostics[\s\S]*--sections threads/);
    expect(PATH_CLASSES_TOPIC.default_path_classes.items).toEqual(DEFAULT_PATH_CLASSES);
  });
});
