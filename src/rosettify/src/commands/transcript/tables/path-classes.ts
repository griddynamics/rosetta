/**
 * Default `path_classes` table (FR-TRNS-0075): generic locations where AI coding agents keep instructions. Data only.
 * Applied to an extract when the caller gives no `path_classes`; the result names the table (`session.path_classes`).
 * First match wins. Every item but the last is an instruction class; the last is the default `project` for any other path,
 * so with this table no path is `unclassified` (FR-TRNS-0075).
 */
import type { PathClass } from "../types.js";

export const DEFAULT_PATH_CLASS_TABLE = "generic-agent-instructions";

export const DEFAULT_PATH_CLASSES: readonly PathClass[] = [
  { pattern: "**/SKILL.md", class: "skill", instruction: true },
  { pattern: "**/skills/**", class: "skill", instruction: true },
  { pattern: "**/.*/agents/**", class: "agent", instruction: true },
  { pattern: "**/plugins/**/agents/*.md", class: "agent", instruction: true },
  { pattern: "**/.claude/commands/**", class: "command", instruction: true },
  { pattern: "**/.cursor/rules/**", class: "rule", instruction: true },
  { pattern: "**/rules/**", class: "rule", instruction: true },
  { pattern: "**/*.mdc", class: "rule", instruction: true },
  { pattern: "**/AGENTS.md", class: "agents-file", instruction: true },
  { pattern: "**/CLAUDE.md", class: "agents-file", instruction: true },
  { pattern: "**/GEMINI.md", class: "agents-file", instruction: true },
  { pattern: "**/copilot-instructions.md", class: "agents-file", instruction: true },
  { pattern: "**/*.instructions.md", class: "agents-file", instruction: true },
  { pattern: "**/.github/prompts/**", class: "prompt", instruction: true },
  { pattern: "**/*.prompt.md", class: "prompt", instruction: true },
  { pattern: "**", class: "project", instruction: false },
];
