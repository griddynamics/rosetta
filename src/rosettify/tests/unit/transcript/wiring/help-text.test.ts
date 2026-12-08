/** Help text names only forms that work; field notes define the path classes mixed and opaque. FR-TRNS-0003. */
import { describe, expect, it } from "vitest";
import { transcriptHelpContent } from "../../../../src/commands/transcript/help-content.js";

describe("transcript help text", () => {
  it("the schemas topic is named by the forms `help transcript --topic schemas` and `transcript --help --topic schemas`", () => {
    const how = transcriptHelpContent.topics[0]!.how;
    expect(how).toContain("help transcript --topic schemas");
    expect(how).toContain("transcript --help --topic schemas");
    expect(how).not.toContain("transcript help --topic");
  });

  it("field notes define path classes mixed and opaque", () => {
    const notes = transcriptHelpContent.field_notes.join("\n");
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
    expect(r).toContain("--sections stats,facets,warnings --top-n 200");
    expect(r).toContain("--sections stats,facets --area main --top-n 200");
    expect(r).toContain("--sections diagnostics --top-n 5");
    expect(r).toContain("--regex --role <role> --max-matches 300");
    const n = transcriptHelpContent.field_notes.join("\n");
    for (const k of ["token_split", "phases", "file_line", "regex-heuristic", "context_window_limit"]) expect(n).toContain(k);
  });
});
