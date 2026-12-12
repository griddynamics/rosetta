/** Dialect registry: the five store dialects, behind an injectable registry. */
import type { AgentName } from "../types.js";
import type { Dialect, DialectRegistry } from "./types.js";
import { claudeDialect } from "./claude.js";
import { codexDialect } from "./codex.js";
import { copilotCliDialect } from "./copilot-cli.js";
import { copilotVscodeDialect } from "./copilot-vscode.js";
import { cursorDialect } from "./cursor.js";

export function agentOf(d: Pick<Dialect, "id">): AgentName {
  return d.id.startsWith("copilot") ? "copilot" : (d.id as AgentName);
}

export function createRegistry(dialects: readonly Dialect[]): DialectRegistry {
  return {
    all: () => dialects,
    forAgent: (agent) => dialects.filter((d) => agentOf(d) === agent),
  };
}

export const defaultRegistry: DialectRegistry = createRegistry([
  claudeDialect,
  codexDialect,
  copilotCliDialect,
  copilotVscodeDialect,
  cursorDialect,
]);
