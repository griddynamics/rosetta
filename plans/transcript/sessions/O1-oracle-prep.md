# O1 — Oracle prep: message questions + held-out answer keys

- **Depends on:** —
- **Parallel:** with any session. It writes nothing under `src/`. Must finish before G-loop (message questions) and S12 (held-out keys).
- **Executor:** fresh oracle subagent (researcher). It works from raw files and `agents/TEMP/transcript/oracle-qa/scripts/` only, never with `rosettify transcript`.

## Owns
- `agents/TEMP/transcript/oracle-qa/**` (additions only)
- `agents/TEMP/transcript/heldout/questions/` (questions-only copies)
- Held-out keys OUTSIDE the repo at `~/<heldout-store>/keys/`. The path is given only to the S12 scorer, never to the answerer.

## Inputs
- `agents/TEMP/transcript/oracle-qa/README.md` (schema `:3`, scoring `:19-27`, rules `:28-55`, privacy `:15`).
- Sample lists: `formats-claude.md` §13, `formats-codex.md` §13, `formats-copilot.md` S1 §13 / S4 §13, `formats-cursor.md` §13.
- SPECS §4.3 "messages" row (`transcript-SPECS.md:199-229`).

## Do
1. **Message questions** (P-18). Add inter-agent message questions (sent/received per thread, with refs) to the claude and codex keys (`<claude-medium>`, `<claude-large>`, `<codex-1>`, `<codex-2>`), computed from raw files. Claude: `SendMessage` calls, `origin.kind` peer. Codex: `agent_message` author/recipient, `send_message`/`followup_task`.
2. **Held-out sessions** (P-02): ≥ 1 small + 1 large per agent/store, none of the 8 S10 sessions. Candidates (check each exists; substitute from the same list):
   - claude `<claude-small>` (small), `<claude-large-2>` (large, 56 subagents);
   - codex `<codex-small>` (small multi), `<codex-large>` (large, continuation + guardian);
   - copilot-cli `<copilot-cli-2>`, `<copilot-cli-3>`;
   - copilot-vscode `<copilot-vscode-small>` (small `.jsonl`), `<copilot-vscode-largest>` (largest `.json`);
   - cursor `<cursor-small>` (small), `<cursor-medium>` (medium).
3. **Generate keys** for the held-out sessions with the adapted scripts: same question set and schema, same privacy rules. Write them to the keys dir. Write questions-only copies (`id, area, question, tolerance`) to `heldout/questions/`.
4. Write a scorer README in the keys dir.

## Rules
- No session text in any key (README privacy rules).
- Nothing from this session enters the repo (NFR-TRNS-0003).

## Done when
- Message questions are present in the 4 keys.
- Held-out keys and questions-only copies exist for ≥ 10 sessions.
- `O1-handoff.md` lists session ids and question counts only (no paths to the keys).

## Checklist
- [ ] Keys computed from raw files only.
- [ ] Questions-only copies contain no answers, no `method`, no `evidence_refs`.
- [ ] `agents/TEMP/transcript/coding-flow-state.md` updated.
