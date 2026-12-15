# S3c — Artifact and shell heuristics

- **Depends on:** S2.
- **Parallel:** with S3a and S3b (disjoint files). In-group gate.
- **Executor:** engineer (sonnet).

## Owns
- `src/rosettify/src/commands/transcript/heuristics/{shell,artifacts}.ts`
- `T/tables/{shell,files}.ts`
- `src/rosettify/tests/unit/transcript/heuristics/**`

## Inputs
- SPECS §3 heuristics signatures (`transcript-SPECS.md:82-85`), §4.1 `Artifact` (`:169`), §4.2 (`:174-198`).
- `agents/TEMP/transcript/formats-{claude,codex,cursor}.md` §7; `oracle-qa/README.md` shell rules.
- FR-TRNS-0080, 0081, 0082.

## Do
1. **Tables:** verbs per op, interpreters, URL verbs, git; skill/rule file patterns.
2. **`shellArtifacts`:**
   - split at `|`, `;`, `&&`, `||`; skip heredoc bodies;
   - redirects, `tee`; `sed -i` edit vs `sed` read;
   - one-liners; `http(s)://`; `git <sub>` + paths; `shared`.
3. **`patchArtifacts`, `fileRoleOf`,** method merge.

## Traps
- Unparseable → `[]`, no warning.
- Relative paths kept as given.
- `cat > f <<EOF` = write.
- A quoted `>` is not a redirect.
- Codex `exec` JS is excluded by the caller.

## Done when
In-group gate green.

## Checklist
- [ ] Tests: 0081.AC1-AC3, 0080.AC2-AC3, 0082.AC1, 0039.AC1.
- [ ] No I/O or network; coverage report; `coding-flow-state.md`; `S3c-handoff.md`.

FR: 0080, 0081, 0082.
