/** Path-shape rules treat a Windows path like a POSIX one, on any host. NFR-PORT-0001, FR-TRNS-0017, 0075, 0079, 0087. */
import { describe, expect, it } from "vitest";
import * as path from "node:path";
import { copilotVscodeDialect, twinOfWith } from "../../../../src/commands/transcript/dialects/copilot-vscode.js";
import { mainFileIn, stemOf, subagentsDirOf } from "../../../../src/commands/transcript/dialects/cursor.js";
import { normalizeError } from "../../../../src/commands/transcript/engine/diag/signatures.js";
import { classifier } from "../../../../src/commands/transcript/engine/diag/output-chars.js";
import { fileRoleOf, withRoles } from "../../../../src/commands/transcript/heuristics/artifacts.js";

describe("Windows path variants (NFR-PORT-0001)", () => {
  it("instruction files are recognised by name and folder with either separator", () => {
    expect(fileRoleOf("C:\\proj\\AGENTS.md")).toBe("rule");
    expect(fileRoleOf("C:\\proj\\skills\\coding\\SKILL.md")).toBe("skill");
    expect(fileRoleOf("D:\\w\\.github\\copilot-instructions.md")).toBe("rule");
    expect(fileRoleOf("C:\\proj\\rules\\any.txt")).toBe("rule");
    expect(fileRoleOf("C:\\proj\\src\\main.ts")).toBeUndefined();
    expect(withRoles([{ kind: "file", value: "C:\\proj\\skills\\coding\\SKILL.md", op: "read", method: "native" }]).some((a) => a.kind === "skill" && a.value === "coding")).toBe(true);
  });

  it("path_classes patterns and paths match across separators (first match wins)", () => {
    const cls = classifier([{ pattern: "**/skills/**", class: "instruction" }, { pattern: "**\\docs\\*.md", class: "docs" }, { pattern: "**/*.ts", class: "project" }]);
    expect(cls("C:\\proj\\skills\\coding\\SKILL.md")).toBe("instruction");
    expect(cls("C:\\proj\\docs\\a.md")).toBe("docs");
    expect(cls("C:\\proj\\src\\a.ts")).toBe("project");
    expect(cls("C:\\proj\\notes.txt")).toBe("unclassified");
    expect(cls("/proj/skills/x.md")).toBe("instruction");
  });

  it("failure signatures mask a Windows path as one path token", () => {
    expect(normalizeError("ENOENT: no such file 'C:\\Users\\x\\proj\\a.txt'")).toBe("ENOENT: no such file '<path>'");
    expect(normalizeError("cannot open D:\\w\\a b")).toContain("<path>");
    expect(normalizeError("Request aborted/interrupted")).toBe("Request aborted/interrupted");
  });

  it("the Copilot VS Code twin and the Cursor folder rules follow the separators of the path", () => {
    expect(twinOfWith(path.win32, "C:\\s\\chatSessions\\a.json")).toBe("C:\\s\\chatSessions\\a.jsonl");
    expect(twinOfWith(path.posix, "/s/chatSessions/a.json")).toBe("/s/chatSessions/a.jsonl");
    expect(twinOfWith(path.win32, "C:\\s\\a.jsonl")).toBeNull();
    expect(copilotVscodeDialect.twinOf?.("C:\\s\\chatSessions\\b.json")).toBe("C:\\s\\chatSessions\\b.jsonl");
    const sub = "C:\\u\\projects\\p\\agent-transcripts\\abc\\subagents\\def.jsonl";
    expect(mainFileIn(path.win32, sub)).toEqual({ main: "C:\\u\\projects\\p\\agent-transcripts\\abc\\abc.jsonl", parentThread: "abc" });
    expect(subagentsDirOf(path.win32, "C:\\u\\abc\\abc.jsonl")).toBe("C:\\u\\abc\\subagents");
    expect(stemOf("C:\\u\\abc\\abc.jsonl", path.win32)).toBe("abc");
  });
});
