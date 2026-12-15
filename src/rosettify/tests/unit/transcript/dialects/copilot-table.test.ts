/** Drift guard for the copilot tables and the flat-YAML sidecar reader. FR-TRNS-0022, 0036, 0098. */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { copilotCliTable, copilotVscodeTable } from "../../../../src/commands/transcript/tables/copilot.js";
import { ENTRY_ROLES } from "../../../../src/commands/transcript/probes.js";
import type { AgentTable } from "../../../../src/commands/transcript/dialects/types.js";
import {
  parseFlatYaml, readWorkspace, workspaceJsonPathOf, workspaceOfJson, workspaceOfYaml, yamlPathOf,
} from "../../../../src/commands/transcript/session/sidecars/copilot.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { tmp } from "../../../fixtures/transcript/copilot.js";

const DIR = path.resolve(__dirname, "../../../../src/commands/transcript/dialects");
const emitted = (files: string[]): Set<string> => {
  const out = new Set<string>();
  for (const f of files) {
    const src = fs.readFileSync(path.join(DIR, f), "utf8");
    for (const m of src.matchAll(/\brole(?::| =) "([a-z_]+)"/g)) if ((ENTRY_ROLES as readonly string[]).includes(m[1]!)) out.add(m[1]!);
  }
  return out;
};
const declared = (t: AgentTable): Set<string> => new Set(Object.values(t.knownTypes).flatMap((m) => Object.values(m)));

describe("dialect roles are declared in the copilot tables", () => {
  const all = fs.readdirSync(DIR).filter((n) => n.startsWith("copilot") && n.endsWith(".ts"));
  for (const [name, files, table] of [
    ["copilot-cli", all.filter((n) => n.startsWith("copilot-cli") || n === "copilot-shared.ts"), copilotCliTable],
    ["copilot-vscode", all.filter((n) => n.startsWith("copilot-vscode") || n === "copilot-shared.ts"), copilotVscodeTable],
  ] as const) {
    it(`${name}: every role its source emits is in knownTypes`, () => {
      const e = emitted([...files]);
      expect(e.size).toBeGreaterThan(4);
      expect([...e].filter((r) => !declared(table).has(r))).toEqual([]);
    });
  }

  it("every declared role is a known role", () => {
    for (const t of [copilotCliTable, copilotVscodeTable]) for (const r of declared(t)) expect(ENTRY_ROLES as readonly string[]).toContain(r);
  });

  it("the two tables differ where the stores differ: discriminators and workspace metrics", () => {
    expect(copilotCliTable.discriminators).toEqual([{ path: "type" }]);
    expect(copilotVscodeTable.discriminators.map((d) => d.path)).toEqual(["kind", "toolSpecificData.kind"]);
    expect(copilotCliTable.capabilities.client).toEqual({ switch: "include_workspace_meta" });
    expect(copilotVscodeTable.capabilities.client).toBe("not_recorded");
    expect(copilotCliTable.capabilities.workspace_folder).toBe("recorded");
  });
});

describe("flat YAML reader (0022)", () => {
  it("plain, quoted, block scalars (| |- >), continuation lines, comments", () => {
    const y = parseFlatYaml([
      "id: abc", "cwd: /work/proj", "name: 'it''s quoted'", 'other: "dq: yes"', "# comment", "literal: |", "  line one", "", "  line two", "strip: |-", "  only", "folded: >", "  a", "  b", "",
      "plain: first", "  second part", "count: 3 # trailing", "empty:",
    ].join("\n"));
    expect(y).toEqual({
      id: "abc", cwd: "/work/proj", name: "it's quoted", other: "dq: yes", literal: "line one\n\nline two\n", strip: "only", folded: "a b\n",
      plain: "first second part", count: "3", empty: "",
    });
  });

  it("a multi-line quoted scalar is joined; CRLF is accepted", () => {
    expect(parseFlatYaml("name: \"a\r\n  b\"\r\nx: y\r\n")).toEqual({ name: "a b", x: "y" });
  });

  it("anything it cannot read throws: indentation at the top, a list, an unclosed quote", () => {
    expect(() => parseFlatYaml("  indented: x")).toThrow();
    expect(() => parseFlatYaml("- a\n- b")).toThrow();
    expect(() => parseFlatYaml("name: 'open\nnext: y")).toThrow();
  });

  it("workspace values: name, summary, client_name, git_root; folder or workspace for the json", () => {
    expect(workspaceOfYaml({ name: "n", summary: "s", client_name: "github/cli", git_root: "/r", cwd: "/c" })).toEqual({ name: "n", summary: "s", client: "github/cli", git_root: "/r" });
    expect(workspaceOfYaml({})).toEqual({});
    expect(workspaceOfJson({ folder: "file:///a" })).toEqual({ workspace_folder: "file:///a" });
    expect(workspaceOfJson({ workspace: "file:///a.code-workspace" })).toEqual({ workspace_folder: "file:///a.code-workspace" });
    expect(workspaceOfJson(null)).toEqual({});
  });

  it("sidecar locations follow the path module (Windows paths on any host)", () => {
    expect(yamlPathOf("/h/s/abc/events.jsonl")).toBe("/h/s/abc/workspace.yaml");
    expect(workspaceJsonPathOf("/w/h/chatSessions/a.jsonl")).toBe("/w/h/workspace.json");
    expect(yamlPathOf("C:\\s\\abc\\events.jsonl", path.win32)).toBe("C:\\s\\abc\\workspace.yaml");
    expect(workspaceJsonPathOf("C:\\w\\h\\chatSessions\\a.jsonl", path.win32)).toBe("C:\\w\\h\\workspace.json");
  });

  it("readWorkspace adds one warning per failed read and nothing for a good file", async () => {
    const T = tmp();
    try {
      const good = path.join(T.dir, "workspace.yaml");
      fs.writeFileSync(good, "name: x\n");
      const w = new WarningSink();
      expect(await readWorkspace("yaml", good, w)).toEqual({ name: "x" });
      expect(w.list()).toEqual([]);
      expect(await readWorkspace("json", path.join(T.dir, "missing.json"), w)).toBeUndefined();
      expect(w.list()).toHaveLength(1);
      expect(w.list()[0]).toMatchObject({ code: "sidecar_unreadable", count: 1 });
    } finally { T.cleanup(); }
  });
});
