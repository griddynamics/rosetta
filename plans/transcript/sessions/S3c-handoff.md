# S3c handoff — heuristics (in-group gate green)

## Delivered (src/rosettify)
- `heuristics/shell.ts`: `shellArtifacts(cmd): Artifact[]`. Own tokenizer: quotes, escapes, comments, `$(..)`/backticks kept inside words, splits at `| |& || && ; & newline`, heredoc bodies skipped (`<<`, `<<-`, quoted delimiters), `<<<` ignored, redirects (`>`, `>>`, `>|`, `&>`, `N>`, `<`; `/dev/null`, `>&2` ignored). Unparseable (unclosed quote/substitution, `<<` with no delimiter) -> `[]`, no throw. `bash|sh|zsh -c '<str>'` is parsed again (depth 3). Every artifact has method `shell-heuristic`, no `layer` (caller sets it).
- `heuristics/artifacts.ts`: `patchArtifacts` (apply_patch headers: Update=edit, Add=create, Delete=delete, Move to = old `move` + new `create`), `fileRoleOf`, `withRoles(list)` (adds `skill`/`rule` artifacts for READS of role files, same method/layer), `mergeArtifacts(...lists)` (collapses identical kind/value/op/method/layer/shared; same artifact by several methods stays listed per method).
- `tables/shell.ts`, `tables/files.ts`: all verb lists, option-with-value lists, wrappers, shells, URL verbs, interpreter one-liner patterns, git rows, ignored targets. Row edits need no code change.
- Tests: `tests/unit/transcript/heuristics/{shell,artifacts}.test.ts` (27 tests), synthetic commands only. Cover 0081.AC1-3, 0080.AC2-3, 0082.AC1, 0039.AC1.

## Decisions to review
- Git: one `git <sub>` artifact (kind git, no path) plus one file artifact per path arg (op per git table row; `add` has no op). Paths: `all` (add, rm, mv, restore, blame) or only after `--` (diff, log, show, checkout, reset, status, commit).
- cp/mv: sources op `copy`/`move`, destination op `create`. `find` roots op `search`; grep/rg pattern -> `query` artifact (op search), paths op `search`.
- `shared` is never set by heuristics (SPECS puts it on FileAgg; S3b/S6 own it).
- Callers: do NOT pass Codex code-mode `exec` JavaScript. Call `withRoles(mergeArtifacts(native, patch, format, shellArtifacts(cmd)))`.
- Known limits: no variable/glob expansion, no `cd` tracking, `xargs`/`find -exec` payloads not parsed, perl/ruby one-liners not covered (table row for python/node only).

## Gate
In-group gate: vitest 27/27, tsc (src and tests configs) filtered to own paths prints nothing. Coverage own paths: stmts 97.3, branches 94.0, funcs 100, lines 98.4. Version unchanged, no git changes.
