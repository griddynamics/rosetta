/** Drift guard: every entry role a Claude or Codex dialect module can emit is declared in its table's knownTypes (probe `not_recorded` reads them). FR-TRNS-0036, 0098. */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { codexTable } from "../../../../src/commands/transcript/tables/codex.js";
import { ENTRY_ROLES } from "../../../../src/commands/transcript/probes.js";
import type { AgentTable } from "../../../../src/commands/transcript/dialects/types.js";

const DIR = path.resolve(__dirname, "../../../../src/commands/transcript/dialects");
const emitted = (prefix: string): Set<string> => {
  const out = new Set<string>();
  for (const f of fs.readdirSync(DIR).filter((n) => n.startsWith(prefix) && n.endsWith(".ts"))) {
    const src = fs.readFileSync(path.join(DIR, f), "utf8");
    for (const m of src.matchAll(/\brole(?::| =) "([a-z_]+)"/g)) if ((ENTRY_ROLES as readonly string[]).includes(m[1]!)) out.add(m[1]!);
  }
  return out;
};
const declared = (t: AgentTable): Set<string> => new Set(Object.values(t.knownTypes).flatMap((m) => Object.values(m)));

describe("dialect roles are declared in the table", () => {
  for (const [name, prefix, table] of [["claude", "claude", claudeTable], ["codex", "codex", codexTable]] as const) {
    it(`${name}: every role emitted by the dialect source is in knownTypes`, () => {
      const e = emitted(prefix);
      expect(e.size).toBeGreaterThan(5);
      const missing = [...e].filter((r) => !declared(table).has(r));
      expect(missing).toEqual([]);
    });
    it(`${name}: spawn (derived from tool kind by the entry filter) is declared`, () => {
      expect(declared(table).has("spawn")).toBe(true);
    });
  }
});
