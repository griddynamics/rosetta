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
    expect(notes).toMatch(/`mixed`[^\n]*more than one class/);
    expect(notes).toMatch(/`opaque`[^\n]*not text/);
  });

  it("derived and built-in defaults are named, not `none` (FR-TRNS-0003.AC3)", () => {
    const def = (n: string) => (transcriptHelpContent.inputs as { name: string; default: string }[]).find((x) => x.name === n)!.default;
    expect(def("sections")).toBe("every section");
    expect(def("codex_root")).toBe("derived from path");
    expect(def("sqlite_path")).toContain("state.vscdb");
    expect(def("kind")).toBe("none");
  });
});
