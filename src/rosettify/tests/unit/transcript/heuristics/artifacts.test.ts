/** Artifact heuristics. FR-TRNS-0080.AC2, FR-TRNS-0082.AC1, method merge. */
import { describe, it, expect } from "vitest";
import { fileRoleOf, mergeArtifacts, patchArtifacts, withRoles } from "../../../../src/commands/transcript/heuristics/artifacts.js";
import type { Artifact } from "../../../../src/commands/transcript/types.js";

describe("patchArtifacts", () => {
  it("0080.AC2 Update File header is an edit with method patch", () => {
    expect(patchArtifacts("*** Begin Patch\n*** Update File: src/a.ts\n@@\n-a\n+b\n*** End Patch")).toEqual([{ kind: "file", value: "src/a.ts", op: "edit", method: "patch" }]);
  });
  it("Add, Delete and Move headers; CRLF; non-headers ignored; Move without a preceding header", () => {
    const p = "*** Add File: n.ts\r\n+x\r\n*** Delete File: d.ts\n*** Update File: o.ts\n*** Move to: p.ts\n+ *** Add File: inside body\n";
    expect(patchArtifacts(p)).toEqual([
      { kind: "file", value: "n.ts", op: "create", method: "patch" },
      { kind: "file", value: "d.ts", op: "delete", method: "patch" },
      { kind: "file", value: "o.ts", op: "move", method: "patch" },
      { kind: "file", value: "p.ts", op: "create", method: "patch" },
    ]);
    expect(patchArtifacts("*** Move to: z.ts")).toEqual([{ kind: "file", value: "z.ts", op: "create", method: "patch" }]);
    expect(patchArtifacts("")).toEqual([]);
  });
});

describe("fileRoleOf", () => {
  it("0082 names and folders", () => {
    expect(fileRoleOf("a/skills/x/SKILL.md")).toBe("skill");
    for (const p of ["AGENTS.md", "d/CLAUDE.md", ".github/copilot-instructions.md", "x/a.instructions.md", "p/rules/any.txt", "C:\\p\\rules\\r.md"]) expect(fileRoleOf(p)).toBe("rule");
    for (const p of ["README.md", "rules", "a/skill.md", "", "/"]) expect(fileRoleOf(p)).toBeUndefined();
  });
});

describe("withRoles and mergeArtifacts", () => {
  const read = (value: string, extra: Partial<Artifact> = {}): Artifact => ({ kind: "file", value, op: "read", method: "native", ...extra });
  it("0082.AC1 skill by parent folder, rule by path, with the read's method and layer", () => {
    const r = withRoles([read("skills/x/SKILL.md", { layer: "item" }), read("AGENTS.md")]);
    expect(r).toContainEqual({ kind: "skill", value: "x", op: "read", method: "native", layer: "item" });
    expect(r).toContainEqual({ kind: "rule", value: "AGENTS.md", op: "read", method: "native" });
  });
  it("only reads of role files count; a bare SKILL.md has no skill name", () => {
    expect(withRoles([{ kind: "file", value: "x/SKILL.md", op: "write", method: "native" }, read("SKILL.md"), read("a.ts"), { kind: "url", value: "u", method: "native" }])).toHaveLength(4);
  });
  it("one artifact found by several methods lists each; identical entries collapse", () => {
    const a = read("a.ts");
    const b = read("a.ts", { method: "shell-heuristic" });
    const c = read("a.ts", { layer: "call" });
    expect(mergeArtifacts([a, a], [b], [c, { ...c }])).toEqual([a, b, c]);
    expect(mergeArtifacts([{ ...a, shared: true }, a])).toHaveLength(2);
  });
});
