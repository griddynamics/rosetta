/** Inline fake dialects for the wiring tests (resolve/discover run over an injected registry). */
import * as path from "node:path";
import { createRegistry } from "../../../../src/commands/transcript/dialects/index.js";
import { emptyTable, type Dialect } from "../../../../src/commands/transcript/dialects/types.js";
import type { DialectId } from "../../../../src/commands/transcript/types.js";

interface Rules {
  /** first-record `type` that matches */
  type: string;
  /** file base name that makes the file an unsupported store */
  unsupportedName?: string;
  /** parent path segment marking a subagent file */
  subDir?: string;
  twin?: boolean;
}

export function fakeDialect(id: DialectId, rules: Rules): Dialect {
  const typeOf = (first: unknown): string | undefined =>
    typeof first === "object" && first !== null ? ((first as Record<string, unknown>)["type"] as string) : undefined;
  return {
    id,
    table: emptyTable(),
    classify(first, file) {
      if (typeOf(first) !== rules.type) return null;
      if (rules.unsupportedName && path.basename(file) === rules.unsupportedName) return "unsupported_store";
      return "match";
    },
    mainFileOf(p) {
      if (!rules.subDir || path.basename(path.dirname(p)) !== rules.subDir) return null;
      return { main: path.join(path.dirname(path.dirname(p)), "main.jsonl") };
    },
    ...(rules.twin
      ? { twinOf: (p: string) => (p.endsWith(".json") ? `${p}l` : null) }
      : {}),
    sessionId: (_first, p) => path.basename(p).replace(/\.jsonl?$/, ""),
    async discover(main) {
      return { files: [{ index: 0, path: main, bytes: 1, kind: "main" }], threads: [{ nativeId: "m", files: [0] }], heads: [null] };
    },
    read: () => {
      throw new Error("not used");
    },
    facts: () => [],
    endThread: () => [],
  };
}

export const fakeRegistry = () =>
  createRegistry([
    fakeDialect("claude", { type: "user", subDir: "subagents" }),
    fakeDialect("codex", { type: "session_meta" }),
    fakeDialect("copilot-cli", { type: "session.start", unsupportedName: "other.jsonl" }),
    fakeDialect("copilot-vscode", { type: "kind0", twin: true }),
    fakeDialect("cursor", { type: "turn_ended" }),
  ]);
