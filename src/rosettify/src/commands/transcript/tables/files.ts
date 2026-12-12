/** Instruction and skill file names recognised in file artifacts (FR-TRNS-0082). Data only. */
export const filesTable = {
  skillFiles: ["SKILL.md"],
  ruleFiles: ["AGENTS.md", "CLAUDE.md", "copilot-instructions.md"],
  ruleSuffixes: [".instructions.md"],
  ruleFolders: ["rules"],
  /** Bare file names the regex sweep reports without a folder (FR-TRNS-0080, method `regex-heuristic`). */
  knownNames: ["package.json", "tsconfig.json", "pyproject.toml", "README.md", "Dockerfile", "Makefile", "CHANGELOG.md"],
};
