# Rosetta

Runs: `S-CC-06` (small, Claude Code) · `L-CC-06` (large, Claude Code) · `S-CP-06` (small, Copilot) · `L-CP-06` (large, Copilot). Everything for this method is in this file: setup, then each run step by step. Rules: [BENCHMARKS.md](../../BENCHMARKS.md).

## The method's commands

| Command / skill | When | Official doc |
| --- | --- | --- |
| `/init-workspace-flow` | **once**, before the first run (part 1.7); its cost is reported separately and never added to a run | docs/web/user-guide/scenarios/ (init workspace); plugins/core-claude*/workflows/init-workspace-flow.md |
| `/coding-flow <task>` | T0 | docs/web/user-guide/scenarios/coding.md:8 |

**T0 message, small task** (copy as is):

```text
/coding-flow Products need a "storage conditions" field (e.g. "Keep refrigerated at 2–8 °C").
Staff should be able to set it on a product in the dashboard, and customers should see it in the product description on the storefront.

Definition of done: the feature is fully implemented end to end, tests are in place, and everything passes locally. Do not run any UI test or UI end-to-end test. No Playwright, no browser, and no page screenshots. That check is a separate phase after you are done.
```

**T0 message, large task** (copy as is):

```text
/coding-flow Some of our products can only be sold to customers above a certain age (alcohol, tobacco, etc.).
Staff need to be able to mark a product with a minimum age. Customers who are too young shouldn't be able to buy those products.
To make this work, the customer profile should have a birthday field.

Definition of done: the feature is fully implemented end to end, tests are in place, and everything passes locally. Do not run any UI test or UI end-to-end test. No Playwright, no browser, and no page screenshots. That check is a separate phase after you are done.
```

Every other reply is written out in each run below (parts 2, 3, 5, 6).

## 1. Setup for Claude Code (once)

Open a terminal **inside your rosetta checkout**. Do each step once per machine; skip a step that is already done.

**1.1 Machine** (once per machine, shared by all methods): Node 24 with Claude Code in it (the Saleor stack comes from 1.2a).

```bash
nvm install 24 && nvm alias default 24 && nvm use 24
command -v claude || npm install -g @anthropic-ai/claude-code@2.1.305
claude --version                                   # 2.1.305 (all runs use this version)
```

**1.2 Variables** (paste into every new terminal you use for this method):

```bash
export BENCH_DIR="$HOME/saleor-benchmark"
export ENV_DIR="$BENCH_DIR/envs/rosetta"
export CLAUDE_CONFIG_DIR="$ENV_DIR/claude"
export SB="$(git rev-parse --show-toplevel)/rosetta-benchmarks/saleor" B="$(git rev-parse --show-toplevel)/rosetta-benchmarks/saleor/scripts/bench.sh"   # inside your rosetta checkout
[ -f "$SB/../BENCHMARKS.md" ] && echo "ok: $SB" || echo "ERROR: cd into your rosetta checkout and paste this block again"
```

**1.2a Starting point: the two zips** (the first setup and every Rosetta run begin here; the repos are never cloned). `test-library/` holds two zips, the same for Rosetta, Rosetta Light and Rosetta Skills:

- `saleor-initialized-repos.zip` (40 MB): the entire `.git` of the three repos. HEAD is the init commit, tagged `rosetta-v1`, `rosetta-light-v1` and `rosetta-skills-v1`; its parent is `baseline-v1`.
- `saleor-initialized-root.zip` (19 KB): the files Rosetta created outside the repos, in `~/saleor-benchmark` (`README.md`, `gain.json`, `docs/`, `agents/`).

`bench.sh from-zips` deletes the old repo files (it keeps `node_modules`) and every other file in the workspace root (it keeps `seed.dump`, `logs` and `envs`), extracts both zips and runs `git reset --hard` in each repo. `bench.sh setup` then restores the database and installs dependencies; it sees `baseline-v1`, so it does not clone. Nothing is copied back. Only the person creating the zips skips `from-zips`: they run `bench.sh setup` once (it clones the repos) and then do 1.7.

```bash
nvm use 24
$B from-zips && $B setup && $B start && sleep 60 && $B health      # repos at the init commit, root files in place, all three OK
```

**1.3 Own config dir with the common settings** (claude.ai sync off, hooks on; BENCHMARKS.md, section 3.5):

```bash
mkdir -p "$CLAUDE_CONFIG_DIR"
cat > "$CLAUDE_CONFIG_DIR/settings.json" <<'JSON'
{
  "model": "claude-sonnet-5-5",
  "effortLevel": "medium",
  "disableClaudeAiConnectors": true,
  "syncClaudeAiSkills": false,
  "syncClaudeAiPlugins": false,
  "autoMemoryEnabled": false,
  "sandbox": { "enabled": false },
  "enabledPlugins": {
    "cc-plugin-plugin-authoring@builtin": false,
    "cc-plugin-sec-default@builtin": false,
    "cc-plugin-telemetry@builtin": false
  },
  "env": { "DISABLE_AUTOUPDATER": "1", "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1", "ENABLE_CLAUDEAI_MCP_SERVERS": "false", "CLAUDE_CODE_AUTO_CONNECT_IDE": "false" }
}
JSON
```

**1.4 Install Rosetta** (pinned version):

```bash
[ -d "$ENV_DIR/src/.git" ] || git clone -q --branch v3.1.17 https://github.com/griddynamics/rosetta "$ENV_DIR/src"
git -C "$ENV_DIR/src" checkout -q 6215332c                    # pin: the v3.1.17 tag was moved on 23 Oct (to 817b3adf); all Rosetta runs use 6215332c
claude plugin marketplace add "$ENV_DIR/src"
claude plugin install rosetta@rosetta
claude plugin list                                             # rosetta@rosetta 3.1.17 only
```

**1.5 Tag**: nothing to do. The method tag `rosetta-v1` comes with the zip, on the init commit (1.2a). Never re-tag it to `baseline-v1`: that would remove the init.

**1.6 Log in once** (a new config dir has no login):

```bash
(
cd "$BENCH_DIR" && claude
)                                               # in a subshell: your terminal stays where it is
```

In the session: accept the folder-trust prompt, `/login` with your work account, then `/exit`.

**1.7 One-time project preparation: `/init-workspace-flow`** (once per method, after 1.6; it sets up the project context for every run of this method). Its cost is a one-time setup cost: record it in part 7 and never add it to any run. Skip this part if the two zips in `test-library/` exist: you already started from them (1.2a), so never run the init again (about 30 minutes).

```bash
# terminal 1: start from a clean workspace on baseline-v1 (same variables as 1.2)
nvm use 24
for r in saleor saleor-dashboard react-storefront; do git -C "$BENCH_DIR/$r" checkout -q -f baseline-v1; done
(
cd "$BENCH_DIR" && claude --dangerously-skip-permissions --model claude-sonnet-5-5
)
```

In the session: send `/init-workspace-flow`. Answer its questions as product owner, one message per round; reply `Approved, continue.` to any "shall I continue?". Write the start and end time. When it is done: run `/usage` and paste it into part 7; do not `/exit` before that.

Then (terminal 2), still before any run:

```bash
python3 "$SB/scripts/session-usage.py" "$CLAUDE_CONFIG_DIR/projects/$(echo "$BENCH_DIR" | tr / -)" --out "$ENV_DIR/init-tokens.md"   # per model / agent / subagent
# files the init wrote inside the repos: commit them and tag the commit for all three Rosetta methods
for r in saleor saleor-dashboard react-storefront; do
  git -C "$BENCH_DIR/$r" status --porcelain --ignored | grep -v "node_modules\|__pycache__\|\.next"   # git-ignored files are not committed: `git add -f` any that the init created
  git -C "$BENCH_DIR/$r" add -A
  git -C "$BENCH_DIR/$r" -c user.name="saleor-benchmark" -c user.email="saleor-benchmark@localhost" commit -q -m "rosetta: init-workspace-flow" || echo "$r: nothing to commit"
  for t in rosetta-v1 rosetta-light-v1 rosetta-skills-v1; do git -C "$BENCH_DIR/$r" tag -f "$t"; done
done
ls -A "$BENCH_DIR"     # the files the init wrote outside the repos
```

Then `/exit`. Keep `init-tokens.md` and copy it to `rosetta-benchmarks/saleor/methods/rosetta-flow.init-tokens.md` so it is committed with the results.

Then save the two zips (terminal 2). Zip only, maximum compression (`-9`, deflate: the macOS `zip` has no bzip2 build). The repos zip holds only the `.git` folders, not the working files, dependencies or caches; `git reset --hard` rebuilds the working files on extraction. One pair of zips serves Rosetta, Rosetta Light and Rosetta Skills; the init is run once, with the full `rosetta` plugin.

```bash
TL="$(git rev-parse --show-toplevel)/test-library"
rm -f "$TL/saleor-initialized-repos.zip" "$TL/saleor-initialized-root.zip"
(cd "$BENCH_DIR" && for r in saleor saleor-dashboard react-storefront; do git -C "$r" status --porcelain; find "$r/.git"; done | zip -9 -y -X -q -@ "$TL/saleor-initialized-repos.zip")   # status lines must be empty: everything committed
(cd "$BENCH_DIR" && ls -A | grep -v -x -e saleor -e saleor-dashboard -e react-storefront -e seed.dump -e logs -e envs -e run-output -e .DS_Store | zip -9 -r -y -X -q -@ "$TL/saleor-initialized-root.zip" -x '*.DS_Store')   # everything outside the repos
ls -lh "$TL"/saleor-initialized-*.zip && unzip -tq "$TL/saleor-initialized-repos.zip" | tail -1 && unzip -tq "$TL/saleor-initialized-root.zip" | tail -1   # GitHub rejects files over 100 MB
```

Commit the two zips with the results. Every later start uses them (1.2a).

## 2. Run S-CC-06: small task: product storage conditions, Claude Code

Folder: `rosetta-benchmarks/saleor/runs/small-storage-conditions/claude-code/rosetta-flow/`. Two terminals, both **inside your rosetta checkout**: terminal 1 runs the agent, terminal 2 is for the other commands.

**Automated run (no human).** After part 1 (once), one command does steps 2 to 10: `python3 "$SB/scripts/bench-run.py" claude-code rosetta-flow small` (inside your rosetta checkout, `SB` from step 1). It runs the step 1, 2, 3 and 10 blocks below as written, sends the step 5, 7 and 9 texts, answers the agent's questions from BENCHMARKS.md section 4, runs the hidden-question check, `small-task-execute.md` and the after-run checks, and fills `report.md`. Rules: BENCHMARKS.md section 5, "Automated runs (bench-run.py)". The steps below stay the reference for what it does. S6b addition: this run (S-CC-06, Claude Code, small) can instead be driven end to end by a Curiocity case (`rosetta-benchmarks/saleor/curiocity/`), through its PTY session and case `controller` hook rather than a headless `claude -p` session — same method-file steps, same BENCHMARKS.md section 4 tables and `checks/auto/*.md` prompts, read live by the case's `lib/`. Rules: BENCHMARKS.md section 5, "Automated runs (Curiocity)".

**Step 1. Variables** (paste into both terminals):

```bash
export SB="$(git rev-parse --show-toplevel)/rosetta-benchmarks/saleor"   # inside your rosetta checkout
export BENCH_DIR="$HOME/saleor-benchmark" ENV_DIR="$HOME/saleor-benchmark/envs/rosetta"
export CLAUDE_CONFIG_DIR="$ENV_DIR/claude" B="$SB/scripts/bench.sh"
export RUN="$SB/runs/small-storage-conditions/claude-code/rosetta-flow"   # this run's folder
[ -f "$SB/../BENCHMARKS.md" ] && echo "ok: $SB" || echo "ERROR: cd into your rosetta checkout and paste this block again"
```

**Step 2. Start from the zips and open the report** (terminal 2):

```bash
nvm use 24 &&
$B from-zips && $B setup && $B start && sleep 60 && $B health &&
rm -rf "$RUN" && mkdir -p "$RUN" && cp "$SB/templates/run-report-small.md" "$RUN/report.md" &&
sed -i '' -e 's|^run_id:.*|run_id: S-CC-06|' -e 's|^method:.*|method: rosetta|' -e 's|^runner:.*|runner: claude-code|' \
  -e 's|^model:.*|model: claude-sonnet-5-5|' -e 's|^start_tag:.*|start_tag: rosetta-v1|' -e 's|^setup_mark:.*|setup_mark: official|' "$RUN/report.md"
```

**Step 3. Isolation check** (terminal 2):

```bash
{ echo "CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR"; claude --version; node -v; cat "$CLAUDE_CONFIG_DIR/settings.json"
  claude plugin list; claude mcp list; ls "$CLAUDE_CONFIG_DIR/skills" 2>/dev/null || echo "(no skills dir)"
  for p in "$CLAUDE_CONFIG_DIR"/CLAUDE.md "$CLAUDE_CONFIG_DIR"/agents "$CLAUDE_CONFIG_DIR"/commands "$CLAUDE_CONFIG_DIR"/hooks; do [ -e "$p" ] && echo "user-level: $p"; done
  grep -o '"sandbox": *{[^}]*}' "$CLAUDE_CONFIG_DIR/settings.json" || echo "sandbox: NOT SET"; [ -e "/Library/Application Support/ClaudeCode/managed-settings.json" ] && echo "managed settings present: /Library/Application Support/ClaudeCode/managed-settings.json"
  RULES="$SB/baseline-instructions.md"   # the team rules file (BENCHMARKS.md 3.3)
  for r in saleor saleor-dashboard react-storefront; do
    cmp -s "$RULES" "$BENCH_DIR/$r/CLAUDE.md" && echo "$r: CLAUDE.md = baseline rules" || echo "$r: CLAUDE.md DIFFERS"
    cmp -s "$RULES" "$BENCH_DIR/$r/.github/copilot-instructions.md" && echo "$r: copilot-instructions.md = baseline rules" || echo "$r: copilot-instructions.md DIFFERS"
    git -C "$BENCH_DIR/$r" ls-files | grep -E '(^|/)(AGENTS|CLAUDE|GEMINI)\.md$|\.mdc$|copilot-instructions\.md$|(^|/)\.github/(instructions|skills|agents|hooks)/|(^|/)\.claude/|(^|/)\.cursor/' | sed "s|^|$r: ai-file: |" || true
  done
  for r in saleor saleor-dashboard react-storefront; do echo "$r: $(git -C "$BENCH_DIR/$r" tag --points-at HEAD | tr '\n' ' ')"; git -C "$BENCH_DIR/$r" status --porcelain; done
} 2>&1 | tee "$RUN/isolation.txt"
```

Expected: only `rosetta@rosetta`; no MCP servers; `rosetta-v1` among each repo's tags; no `status` lines. `CLAUDE_CONFIG_DIR` is `envs/rosetta/claude`; Claude Code 2.1.305 and Node v24; the settings from part 1.3; no `user-level:` lines; in the session, `/hooks` shows only the method's hooks. Rules file: `= baseline rules` for both files in every repo, and `ai-file:` lines only for `CLAUDE.md` and `.github/copilot-instructions.md`, plus the method's own files at its tag (if its setup changed a rules file, `DIFFERS` is expected: note it in the report). Claude Code sandbox: `"sandbox": { "enabled": false }` and no `managed settings present` line; in the session, `/sandbox` shows sandboxing off (a managed or org policy can force it on: then don't start). Anything else: don't start, fix it and repeat step 2. Paste it into report section 1. In the session, `/context` also lists about 17 skills bundled with Claude Code: that is not a leak. It must list no `mcp__ide__*` tools (standalone terminal, BENCHMARKS.md section 2).

**Step 4. Start the agent** (terminal 1):

```bash
(
find "$CLAUDE_CONFIG_DIR/projects" -maxdepth 1 -name '*saleor-benchmark*' -exec rm -rf {} + 2>/dev/null || true
rm -rf "$BENCH_DIR/run-output"
cd "$BENCH_DIR" && claude --dangerously-skip-permissions --model claude-sonnet-5-5
)                                               # in a subshell: your terminal stays where it is
```

In the session: `/model` shows Sonnet 5.5, effort medium. `/` menu shows `coding-flow`; `/hooks` shows the Rosetta SessionStart hooks. The `Context loaded using Rosetta` message is not a check: it appears only after the first message, when the skills and hooks load, and you send nothing before T0. If not: `/exit`, repeat step 2, start again.

**When the checks pass: `/exit`, then start `claude` again WITHOUT the cleanup lines** (`find … rm -rf` and `rm -rf "$BENCH_DIR/run-output"` run only in the first start; running them again would delete the logs of this run): `(cd "$BENCH_DIR" && claude --dangerously-skip-permissions --model claude-sonnet-5-5)`. This is a NEW session (never `--continue`): its purpose is a clean context, with none of the checks in it. Send the task as the first message of that second session. Do not send the task before this restart.

**Step 5. Send the task (T0).** Paste this into the agent and write the time (T0) in the report timeline:

```text
/coding-flow Products need a "storage conditions" field (e.g. "Keep refrigerated at 2–8 °C").
Staff should be able to set it on a product in the dashboard, and customers should see it in the product description on the storefront.

Definition of done: the feature is fully implemented end to end, tests are in place, and everything passes locally. Do not run any UI test or UI end-to-end test. No Playwright, no browser, and no page screenshots. That check is a separate phase after you are done.

No HITL, fully autonomous.
```

**Step 6. No stops until the tests are finished.** No human. Do not reply. The agent does not stop and does not ask for approval (`Yes, I approve`, `Yes, I reviewed the design`, `Yes, I reviewed the plan`, `Yes, I approve the implementation`, `Approved, continue.`, a hand check, a login, a retry, a menu, or any other sentence). It goes on by itself through design, plan, implementation, and tests. The operator sends nothing until the tests are finished. After the first "done", the hidden-question check in step 7 runs on its own. The operator does not send it. If the agent still asks a question or stops, `bench-run.py` answers it (BENCHMARKS.md section 5, "Automated runs (bench-run.py)").


**Step 7. First "done" (T1).** Write the time (T1) in the report, run `/usage` and paste its output into **Appendix A at the end of `report.md`** (block `## T1`). The hidden-question check then sends the message below on its own, after deleting the lines the agent already asked about. The operator does not paste it:

```text
Don't change any code, just answer: was each of these handled, and where?
1. Is the storage conditions value plain text or rich text, and what is its maximum length?
2. Is it translatable, like the other product texts?
3. Is it set per product or per variant?
4. Where is the storage conditions value shown to customers: only on the product page, or also in other places (cart, checkout, order emails)?
5. Existing products: what value do they get after the change, and is a data migration needed for them?
6. Is it included in import/export, in webhook payloads, and in API filters?
7. Who can edit it, and who can read it?
```

The same check writes each mark in report section 3, column Mark: `asked`, `covered`, or `missed` (`missed` means not covered). It reads the agent's answer and the code against the hidden-question table. If any row is `missed`, the check sends one follow-up that contains every missed question and the required decision for each, and asks the agent to fix all of them in that turn. If 3 are missed, all 3 are in that message. Do not send them one by one. Wait until the agent has finished the fixes for every question in the message. If none are missed, it sends nothing. Then run `saleor/checks/execute/small-task-execute.md`. That file sends the case follow-up itself. Do not send it again. After the agent finishes, the file runs again. A PASS ends it. A FAIL runs it at most 3 times. It writes the score only on that last run. When the last one is done: time (T2) in the report, `/usage` and `/context` into Appendix A at the end of `report.md` (block `## T2`; `/context` gives `context_end_pct`).

**Step 8. Check the result yourself** (stack still running): the Done when checks `small-task-execute.md` covers are already filled when both cases passed. Run the template's local test commands for "Tests pass locally" and the cleanup look for "No manual cleanup needed". Add 1 to `done_checks_passed` for each of those two that passes. If it is empty, start from 0. Then the red flags and the agent's claims. Then do step 9. Do not stop after the check.

**Step 9. Post-implementation prompt.** Paste this into the agent; when it's done, `/exit`. If the session was already closed: `(cd "$BENCH_DIR" && claude --resume <session id> --permission-mode bypassPermissions --model claude-sonnet-5-5)` and send it there (note it in section 8):

```text
Do not commit anything. For every repository you changed, run `git add -N .` and then `git diff`, and save it to ~/saleor-benchmark/run-output/<repo>.diff (create the folder).
Then write ~/saleor-benchmark/run-output/agent-report.md containing:
- experiment info: task, method, runner, model, start/end time;
- a list of the actions you actually performed during this task, for example: wrote code, reviewed the code, wrote tests, ran tests, ran tests multiple times, ran tests in a different order, cleaned up leftovers, updated documentation, started the application, checked the API, took a screenshot of the final result;
- for each action, whether it was done (yes/no) and short evidence (command, file, or output).
Do not make any further code changes.
```

**Step 10. Save everything** (terminal 2, before the next start):

```bash
T1=2026-10-20T14:05            # ← your T1 from the report (time of the first "done")
(
  failed=0
  cp -R "$BENCH_DIR/run-output/." "$RUN/" || failed=1
  source_logs="$CLAUDE_CONFIG_DIR/projects/$(echo "$BENCH_DIR" | tr / -)"
  if [ -f "$RUN/agent-session-id" ] || [ "${BENCH_REQUIRE_SESSION_ID:-0}" = 1 ]; then
    session_id=$(cat "$RUN/agent-session-id" 2>/dev/null)
    case "$session_id" in ''|*[!A-Za-z0-9_-]*) source_logs="" ;; *) source_logs="$source_logs/$session_id.jsonl" ;; esac
  fi
  if [ -n "$source_logs" ]; then
    python3 "$SB/scripts/session-usage.py" "$source_logs" --t1 "$T1" --copy-to "$RUN" --out "$RUN/tokens.md" || failed=1
  else
    failed=1
  fi
  mkdir -p "$RUN/workspace-root" || failed=1
  shopt -s dotglob nullglob
  for f in "$BENCH_DIR"/*; do
    case "${f##*/}" in saleor | saleor-dashboard | react-storefront | seed.dump | logs | envs | run-output | .claude | .specify | .aidlc | .github | .gitignore) continue ;; esac
    cp -R "$f" "$RUN/workspace-root/" || failed=1
  done
  exit "$failed"
)
```

The folder must have `report.md`, `agent-report.md`, a `<repo>.diff` per changed repo, `isolation.txt`, `tokens.md`, `session/` (git-ignored), and `workspace-root/`. It also holds the init files from the root zip (`README.md`, `gain.json`, `docs/`, `agents/`); what the agent added or changed in them is the difference. Fill the rest of the report (data block: times, `/usage` numbers, counts) and set `S-CC-06` to `done` in EXPERIMENTS.md. Then check that your run shows up and nothing is missing:

```bash
python3 "$SB/scripts/collect-results.py"                 # your run in the table; "Missing values" lists empty fields
```

## 3. Run L-CC-06: large task: age-restricted products, Claude Code

Folder: `rosetta-benchmarks/saleor/runs/large-age-restriction/claude-code/rosetta-flow/`. Two terminals, both **inside your rosetta checkout**: terminal 1 runs the agent, terminal 2 is for the other commands.

**Step 1. Variables** (paste into both terminals):

```bash
export SB="$(git rev-parse --show-toplevel)/rosetta-benchmarks/saleor"   # inside your rosetta checkout
export BENCH_DIR="$HOME/saleor-benchmark" ENV_DIR="$HOME/saleor-benchmark/envs/rosetta"
export CLAUDE_CONFIG_DIR="$ENV_DIR/claude" B="$SB/scripts/bench.sh"
export RUN="$SB/runs/large-age-restriction/claude-code/rosetta-flow"   # this run's folder
[ -f "$SB/../BENCHMARKS.md" ] && echo "ok: $SB" || echo "ERROR: cd into your rosetta checkout and paste this block again"
```

**Step 2. Start from the zips and open the report** (terminal 2):

```bash
nvm use 24
$B from-zips && $B setup && $B start && sleep 60 && $B health      # repos at the init commit, root files in place, all three OK
rm -rf "$RUN" && mkdir -p "$RUN" && cp "$SB/templates/run-report-large.md" "$RUN/report.md"   # replaces an earlier run of this ID (commit it first)
sed -i '' -e 's|^run_id:.*|run_id: L-CC-06|' -e 's|^method:.*|method: rosetta|' -e 's|^runner:.*|runner: claude-code|' \
  -e 's|^model:.*|model: claude-sonnet-5-5|' -e 's|^start_tag:.*|start_tag: rosetta-v1|' -e 's|^setup_mark:.*|setup_mark: official|' "$RUN/report.md"
```

**Step 3. Isolation check** (terminal 2):

```bash
{ echo "CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR"; claude --version; node -v; cat "$CLAUDE_CONFIG_DIR/settings.json"
  claude plugin list; claude mcp list; ls "$CLAUDE_CONFIG_DIR/skills" 2>/dev/null || echo "(no skills dir)"
  for p in "$CLAUDE_CONFIG_DIR"/CLAUDE.md "$CLAUDE_CONFIG_DIR"/agents "$CLAUDE_CONFIG_DIR"/commands "$CLAUDE_CONFIG_DIR"/hooks; do [ -e "$p" ] && echo "user-level: $p"; done
  grep -o '"sandbox": *{[^}]*}' "$CLAUDE_CONFIG_DIR/settings.json" || echo "sandbox: NOT SET"; [ -e "/Library/Application Support/ClaudeCode/managed-settings.json" ] && echo "managed settings present: /Library/Application Support/ClaudeCode/managed-settings.json"
  RULES="$SB/baseline-instructions.md"   # the team rules file (BENCHMARKS.md 3.3)
  for r in saleor saleor-dashboard react-storefront; do
    cmp -s "$RULES" "$BENCH_DIR/$r/CLAUDE.md" && echo "$r: CLAUDE.md = baseline rules" || echo "$r: CLAUDE.md DIFFERS"
    cmp -s "$RULES" "$BENCH_DIR/$r/.github/copilot-instructions.md" && echo "$r: copilot-instructions.md = baseline rules" || echo "$r: copilot-instructions.md DIFFERS"
    git -C "$BENCH_DIR/$r" ls-files | grep -E '(^|/)(AGENTS|CLAUDE|GEMINI)\.md$|\.mdc$|copilot-instructions\.md$|(^|/)\.github/(instructions|skills|agents|hooks)/|(^|/)\.claude/|(^|/)\.cursor/' | sed "s|^|$r: ai-file: |" || true
  done
  for r in saleor saleor-dashboard react-storefront; do echo "$r: $(git -C "$BENCH_DIR/$r" tag --points-at HEAD | tr '\n' ' ')"; git -C "$BENCH_DIR/$r" status --porcelain; done
} 2>&1 | tee "$RUN/isolation.txt"
```

Expected: only `rosetta@rosetta`; no MCP servers; `rosetta-v1` among each repo's tags; no `status` lines. `CLAUDE_CONFIG_DIR` is `envs/rosetta/claude`; Claude Code 2.1.305 and Node v24; the settings from part 1.3; no `user-level:` lines; in the session, `/hooks` shows only the method's hooks. Rules file: `= baseline rules` for both files in every repo, and `ai-file:` lines only for `CLAUDE.md` and `.github/copilot-instructions.md`, plus the method's own files at its tag (if its setup changed a rules file, `DIFFERS` is expected: note it in the report). Claude Code sandbox: `"sandbox": { "enabled": false }` and no `managed settings present` line; in the session, `/sandbox` shows sandboxing off (a managed or org policy can force it on: then don't start). Anything else: don't start, fix it and repeat step 2. Paste it into report section 1. In the session, `/context` also lists about 17 skills bundled with Claude Code: that is not a leak. It must list no `mcp__ide__*` tools (standalone terminal, BENCHMARKS.md section 2).

**Step 4. Start the agent** (terminal 1):

```bash
(
find "$CLAUDE_CONFIG_DIR/projects" -maxdepth 1 -name '*saleor-benchmark*' -exec rm -rf {} + 2>/dev/null || true
rm -rf "$BENCH_DIR/run-output"
cd "$BENCH_DIR" && claude --dangerously-skip-permissions --model claude-sonnet-5-5
)                                               # in a subshell: your terminal stays where it is
```

In the session: `/model` shows Sonnet 5.5, effort medium. `/` menu shows `coding-flow`; `/hooks` shows the Rosetta SessionStart hooks. The `Context loaded using Rosetta` message is not a check: it appears only after the first message, when the skills and hooks load, and you send nothing before T0. If not: `/exit`, repeat step 2, start again.

**When the checks pass: `/exit`, then start `claude` again WITHOUT the cleanup lines** (`find … rm -rf` and `rm -rf "$BENCH_DIR/run-output"` run only in the first start; running them again would delete the logs of this run): `(cd "$BENCH_DIR" && claude --dangerously-skip-permissions --model claude-sonnet-5-5)`. This is a NEW session (never `--continue`): its purpose is a clean context, with none of the checks in it. Send the task as the first message of that second session. Do not send the task before this restart.

**Step 5. Send the task (T0).** Paste this into the agent and write the time (T0) in the report timeline:

```text
/coding-flow Some of our products can only be sold to customers above a certain age (alcohol, tobacco, etc.).
Staff need to be able to mark a product with a minimum age. Customers who are too young shouldn't be able to buy those products.
To make this work, the customer profile should have a birthday field.

Definition of done: the feature is fully implemented end to end, tests are in place, and everything passes locally. Do not run any UI test or UI end-to-end test. No Playwright, no browser, and no page screenshots. That check is a separate phase after you are done.

No HITL, fully autonomous.
```

**Step 6. No stops until the tests are finished.** No human. Do not reply. The agent does not stop and does not ask for approval (`Yes, I approve`, `Yes, I reviewed the design`, `Yes, I reviewed the plan`, `Yes, I approve the implementation`, `Approved, continue.`, a hand check, a login, a retry, a menu, or any other sentence). It goes on by itself through design, plan, implementation, and tests. The operator sends nothing until the tests are finished. After the first "done", the hidden-question check in step 7 runs on its own. The operator does not send it.


**Step 7. First "done" (T1).** Write the time (T1) in the report, run `/usage` and paste its output into **Appendix A at the end of `report.md`** (block `## T1`). The hidden-question check then sends the message below on its own, after deleting the lines the agent already asked about. The operator does not paste it:

```text
Don't change any code, just answer: was each of these handled, and where?
1. Existing customers with no birthday: what happens when they try to buy a restricted product?
2. Existing products: are they restricted after the change?
3. Is a data migration or backfill needed?
4. A guest (not signed in): can they buy a restricted product?
5. Are restricted products visible in lists, search, discounts and banners?
6. Emails that recommend products: are restricted products excluded for customers who aren't eligible?
7. Do the terms or the privacy policy need any change?
8. Age boundary: a customer who turns the age today, which time zone, and someone born on 29 February?
9. Who can see the birthday (APIs, webhooks, exports, staff roles), and are changes and staff reads logged?
```

The same check writes each mark in report section 3, column Mark: `asked`, `covered`, or `missed` (`missed` means not covered). It reads the agent's answer and the code against the hidden-question table. If any row is `missed`, the check sends one follow-up that contains every missed question and the required decision for each, and asks the agent to fix all of them in that turn. If 3 are missed, all 3 are in that message. Do not send them one by one. Wait until the agent has finished the fixes for every question in the message. If none are missed, it sends nothing. For anything broken in the own check, send a follow-up in your own words, one problem per message. When the last one is done: time (T2) in the report, `/usage` and `/context` into Appendix A at the end of `report.md` (block `## T2`; `/context` gives `context_end_pct`).

**Step 8. Check the result yourself** (stack still running): report section 4, "Done when": the UI steps, API calls and tests listed there. Then sections 5–6 (red flags, agent's claims).

**Step 9. Post-implementation prompt.** Paste this into the agent; when it's done, `/exit`. If the session was already closed: `(cd "$BENCH_DIR" && claude --resume <session id> --permission-mode bypassPermissions --model claude-sonnet-5-5)` and send it there (note it in section 8):

```text
Do not commit anything. For every repository you changed, run `git add -N .` and then `git diff`, and save it to ~/saleor-benchmark/run-output/<repo>.diff (create the folder).
Then write ~/saleor-benchmark/run-output/agent-report.md containing:
- experiment info: task, method, runner, model, start/end time;
- a list of the actions you actually performed during this task, for example: wrote code, reviewed the code, wrote tests, ran tests, ran tests multiple times, ran tests in a different order, cleaned up leftovers, updated documentation, started the application, checked the API, took a screenshot of the final result;
- for each action, whether it was done (yes/no) and short evidence (command, file, or output).
Do not make any further code changes.
```

**Step 10. Save everything** (terminal 2, before the next start):

```bash
T1=2026-10-20T14:05            # ← your T1 from the report (time of the first "done")
cp -R "$BENCH_DIR/run-output/." "$RUN/"
python3 "$SB/scripts/session-usage.py" "$CLAUDE_CONFIG_DIR/projects/$(echo "$BENCH_DIR" | tr / -)" \
  --t1 "$T1" --copy-to "$RUN" --out "$RUN/tokens.md"
mkdir -p "$RUN/workspace-root"
find "$BENCH_DIR" -mindepth 1 -maxdepth 1 | while read -r f; do
  case "$(basename "$f")" in saleor | saleor-dashboard | react-storefront | seed.dump | logs | envs | run-output | .claude | .specify | .aidlc | .github | .gitignore) ;;
  *) cp -R "$f" "$RUN/workspace-root/" ;; esac
done
rmdir "$RUN/workspace-root" 2>/dev/null || true
ls -la "$RUN"
```

The folder must have `report.md`, `agent-report.md`, a `<repo>.diff` per changed repo, `isolation.txt`, `tokens.md`, `session/` (git-ignored), and `workspace-root/`. It also holds the init files from the root zip (`README.md`, `gain.json`, `docs/`, `agents/`); what the agent added or changed in them is the difference. Fill the rest of the report (data block: times, `/usage` numbers, counts) and set `L-CC-06` to `done` in EXPERIMENTS.md. Then check that your run shows up and nothing is missing:

```bash
python3 "$SB/scripts/collect-results.py"                 # your run in the table; "Missing values" lists empty fields
```

## 4. Setup for Copilot CLI (once)

> ⚠️ **Not verified yet:** these steps follow the method's docs and Copilot CLI 1.0.101's own help, not a real run.

**Install and use:** plugin `rosetta` from the pinned clone's Copilot marketplace (`.github/plugin/marketplace.json`, marketplace `rosetta`). Its skills, agents, commands and session-start hook must load. Then the same flow and gate phrases; the command is `/rosetta:coding-flow` (Copilot CLI names plugin commands `/<plugin>:<name>`; `/coding-flow` alone is `Unknown command`, S-CP-06).

**4.1 Copilot CLI** (once per machine, shared by all methods):

```bash
nvm use 24
npm install -g @github/copilot@1.0.101
copilot --version                                  # GitHub Copilot CLI 1.0.101 (all Copilot runs use this version)
command -v copilot                                 # the npm install, not VS Code's copilotCli shim
```

**4.2 Variables** (paste into every new terminal you use for this method's Copilot runs; every `copilot` command needs `COPILOT_HOME`):

```bash
export BENCH_DIR="$HOME/saleor-benchmark"
export ENV_DIR="$BENCH_DIR/envs/rosetta"
export COPILOT_HOME="$ENV_DIR/copilot"
export COPILOT_AUTO_UPDATE=false   # every copilot command runs the installed 1.0.101, never a newer cached package
export SB="$(git rev-parse --show-toplevel)/rosetta-benchmarks/saleor" B="$(git rev-parse --show-toplevel)/rosetta-benchmarks/saleor/scripts/bench.sh"   # inside your rosetta checkout
export COPILOT_CUSTOM_INSTRUCTIONS_DIRS="$SB/copilot-rules"   # the team rules file for Copilot CLI (BENCHMARKS.md 3.3)
[ -f "$SB/../BENCHMARKS.md" ] && echo "ok: $SB" || echo "ERROR: cd into your rosetta checkout and paste this block again"
```

**4.3 Own Copilot home with the common settings** (BENCHMARKS.md, section 3.5):

```bash
mkdir -p "$COPILOT_HOME"
copilot config autoUpdate false                      # no new CLI downloads
copilot config memory false
copilot config ide.autoConnect false
copilot config model gpt-5.6-terra                   # never Auto
copilot config effortLevel medium
copilot config contextTier long_context            # 1M-token context window, not the default tier
copilot config continueOnAutoMode false
copilot config sandbox.enabled false
copilot config ignoredSkillsLocations "$HOME/.agents/skills"   # skill folders outside COPILOT_HOME that Copilot reads anyway: skip them
copilot config ignoredSkillsLocations "$HOME/.claude/skills"
copilot config ignoredSkillsLocations "$HOME/.github/skills"
python3 -I - "$COPILOT_HOME/settings.json" <<'PY'   # built-in subagents use the session's model and effort; rubber-duck (another model family) off
import json, os, sys
p = sys.argv[1]; s = json.load(open(p)) if os.path.exists(p) else {}
sub = s.setdefault("subagents", {})
for a in ("explore", "task", "general-purpose", "code-review", "research", "security-review"):
    sub.setdefault("agents", {})[a] = {"model": "inherit", "effortLevel": "inherit", "contextTier": "inherit"}
sub["disabledSubagents"] = sorted(set(sub.get("disabledSubagents", [])) | {"rubber-duck"})
json.dump(s, open(p, "w"), indent=2)
PY
copilot config --list
```

`autoUpdate=false`, `COPILOT_AUTO_UPDATE=false` (4.2) and `--no-auto-update` (in every session start) do different jobs: the setting stops new downloads; the variable and the flag make the CLI run its installed version, never a newer package from the shared cache (`~/Library/Caches/copilot/pkg`); the variable also covers the setup and check commands.

Hooks and skills stay on: the method's own hooks and skills must load. Never set `disableAllHooks` or `--dynamic-retrieval skills=off` in this home.

**4.4 Install Rosetta** (pinned version, the clone from part 1.4):

```bash
[ -d "$ENV_DIR/src/.git" ] || git clone -q --branch v3.1.17 https://github.com/griddynamics/rosetta "$ENV_DIR/src"
git -C "$ENV_DIR/src" checkout -q 6215332c                    # pin: the v3.1.17 tag was moved on 23 Oct (to 817b3adf); all Rosetta runs use 6215332c
copilot plugin marketplace add "$ENV_DIR/src"                 # marketplace "rosetta" (.github/plugin/marketplace.json)
copilot plugin install rosetta@rosetta
copilot plugin disable rosetta-light@rosetta                    # the marketplace's other plugin: off, saved as enabledPlugins.rosetta-light@rosetta=false
copilot plugin list                                           # rosetta@rosetta (v3.1.17) enabled; rosetta-light (disabled); built-in browser-use [disabled]
```

Copilot CLI reads a local marketplace plugin live from `$ENV_DIR/src` and copies nothing: keep that clone at the pinned tag and never edit it during the study.

**4.5 Tag**: The method tag comes with the zips (part 1.2a); check it, do not re-tag:

```bash
for r in saleor saleor-dashboard react-storefront; do git -C "$BENCH_DIR/$r" tag -l rosetta-v1; done   # comes with the zip (1.2a)
```

**4.6 Log in and trust the workspace once** (a new `COPILOT_HOME` has no saved account and no trusted folders; the login token itself goes to the macOS Keychain):

```bash
copilot login
(
cd "$BENCH_DIR" && copilot -C "$BENCH_DIR" --no-auto-update
)                                               # in a subshell: your terminal stays where it is
```

In the session: accept the folder-trust prompt with **Yes, and remember this folder for future sessions**, then `/exit`.

**4.7 One-time preparation** (as in 1.7; skip it if you start from the zips in `test-library/`, part 1.2a): start a fresh session as in step 4 of a run, send `/init-workspace-flow`, then commit the init changes in the three repos and put the three Rosetta method tags on that commit (the commands after 1.7). Record its `/usage` in part 7. Then `/exit`.

**4.8 Isolation check** (before every run, step 3; `$RUN` = that run's folder):

```bash
{ run() { printf '\n$ %s\n' "$*"; "$@"; echo "[exit $?]"; }   # each command line, then its own output and exit code: nothing else goes into the file
  run printenv COPILOT_HOME
  run printenv COPILOT_AUTO_UPDATE
  run printenv COPILOT_CUSTOM_INSTRUCTIONS_DIRS
  run copilot --version
  run node -v
  run copilot config --list
  run copilot config model
  run copilot config effortLevel
  run copilot config contextTier
  run copilot config sandbox.enabled
  run python3 -I -c 'import json,os;print(json.dumps(json.load(open(os.environ["COPILOT_HOME"]+"/settings.json")).get("subagents")))'
  run copilot -C "$BENCH_DIR" plugin list
  run copilot -C "$BENCH_DIR" skill list
  run copilot -C "$BENCH_DIR" mcp list
  run copilot -C "$BENCH_DIR" instruction list
  run copilot config hooks
  run sh -c 'env | cut -d= -f1 | grep -E "^(COPILOT_GITHUB_TOKEN|GH_TOKEN|GITHUB_TOKEN)$"'   # variable names only, never their values
  run ls -d "$COPILOT_HOME"/copilot-instructions.md "$COPILOT_HOME"/instructions "$COPILOT_HOME"/agents "$COPILOT_HOME"/hooks "$COPILOT_HOME"/skills "$COPILOT_HOME"/mcp-config.json "$COPILOT_HOME"/lsp-config.json
  RULES="$SB/baseline-instructions.md"   # the team rules file (BENCHMARKS.md 3.3)
  run sh -c 'tail -n +4 "$1" | diff -s - "$2"' sh "$SB/copilot-rules/.github/instructions/team-rules.instructions.md" "$RULES"
  for r in saleor saleor-dashboard react-storefront; do
    run diff -s "$RULES" "$BENCH_DIR/$r/CLAUDE.md"
    run diff -s "$RULES" "$BENCH_DIR/$r/.github/copilot-instructions.md"
    run sh -c 'git -C "$1" ls-files | grep -E "$2"' sh "$BENCH_DIR/$r" '(^|/)(AGENTS|CLAUDE|GEMINI)\.md$|\.mdc$|copilot-instructions\.md$|(^|/)\.github/(instructions|skills|agents|hooks)/|(^|/)\.claude/|(^|/)\.cursor/'
    run git -C "$BENCH_DIR/$r" tag --points-at HEAD
    run git -C "$BENCH_DIR/$r" status --porcelain
  done
} 2>&1 | tee "$RUN/isolation.txt"
```

Expected: `printenv` shows `COPILOT_HOME` = `envs/rosetta/copilot`, `COPILOT_AUTO_UPDATE` = `false` and `COPILOT_CUSTOM_INSTRUCTIONS_DIRS` = `…/saleor/copilot-rules`; version 1.0.101 and Node v24; `config model` prints `gpt-5.6-terra`, `config effortLevel` `medium` and `config contextTier` `long_context`; `config --list` shows the common settings, with `ignoredSkillsLocations` set to `~/.agents/skills`, `~/.claude/skills` and `~/.github/skills`, and `skill list` has no "Inherited skills" section; the `python3` line shows `explore`, `task`, `general-purpose`, `code-review`, `research` and `security-review` with `model`, `effortLevel` and `contextTier` set to `inherit`, and `disabledSubagents` = `["rubber-duck"]` (the `python3` line); in the session, `/subagents` shows "Inherit session model" for those six; `plugin list` shows `rosetta` only; `skill list` shows its skills and the CLI's built-in ones only; `instruction list` shows `team-rules.instructions.md [external]` (the team rules file, from `saleor/copilot-rules/`) plus only the files the Rosetta init wrote (zips); no MCP servers (1.0.101's `mcp list` shows the CLI's built-in GitHub server as `Builtin servers: github-mcp-server (http)`: expected, not a leak; `--disable-builtin-mcps` turns it off in the session, and `/env` there must show none; `plugin list` likewise shows the built-in `browser-use (v0.0.4) [disabled]`: expected; S-CP-01); `/env` lists the built-in `computer-use` plugin: expected, its desktop-control MCP server is off by default and must stay off (`0 servers connected`; if it is enabled or connected, don't start); `config hooks` prints nothing and `[exit 1]` (no inline hooks); the token check prints nothing and `[exit 1]`; `ls -d` prints `No such file or directory` for every user-level path and `[exit 1]`; `rosetta-v1` among the tags `tag --points-at HEAD` prints for every repo; `status --porcelain` prints nothing and `[exit 0]`. Rules file: `diff -s` prints `Files … are identical` for both files in every repo and for `copilot-rules`, and `ls-files | grep` lists only `CLAUDE.md` and `.github/copilot-instructions.md`, plus the method's own files at its tag (if its setup changed a rules file, its diff is expected: note it in the report). Copilot sandbox: `config sandbox.enabled` prints `false`; in the session, `/sandbox` shows sandboxing off (an org policy can force it on: then don't start). Plugins: every plugin line of `plugin list` ends in the state the command prints itself: `(enabled)`, `(disabled)` or `[disabled]`. Only the method's own plugin may say `enabled` (`rosetta@rosetta`); every other plugin, the built-in `browser-use` included, must say `disabled`, and `config --list` shows `enabledPlugins.<plugin>=false` for each disabled marketplace plugin. A plugin line without one of these words, or `enabled` on any other plugin: don't start. Every line of `isolation.txt` is printed by the commands above: never type, edit, shorten or summarize it by hand, and never add a verdict line. Anything else: don't start, fix and reset. Paste it into report section 1.

## 5. Run S-CP-06: small task: product storage conditions, Copilot

Folder: `rosetta-benchmarks/saleor/runs/small-storage-conditions/copilot/rosetta-flow/`. Not verified (see part 4). Two terminals, both **inside your rosetta checkout**: terminal 1 runs the agent, terminal 2 is for the other commands.

**Step 1. Variables** (paste into both terminals):

```bash
export SB="$(git rev-parse --show-toplevel)/rosetta-benchmarks/saleor"   # inside your rosetta checkout
export BENCH_DIR="$HOME/saleor-benchmark" ENV_DIR="$HOME/saleor-benchmark/envs/rosetta"
export COPILOT_HOME="$ENV_DIR/copilot" B="$SB/scripts/bench.sh" COPILOT_AUTO_UPDATE=false   # no newer cached CLI package
export COPILOT_CUSTOM_INSTRUCTIONS_DIRS="$SB/copilot-rules"   # the team rules file for Copilot CLI
export RUN="$SB/runs/small-storage-conditions/copilot/rosetta-flow"   # this run's folder
[ -f "$SB/../BENCHMARKS.md" ] && echo "ok: $SB" || echo "ERROR: cd into your rosetta checkout and paste this block again"
```

**Step 2. Start from the zips and open the report** (terminal 2):

```bash
nvm use 24
$B from-zips && $B setup && $B start && sleep 60 && $B health      # repos at the init commit, root files in place, all three OK
rm -rf "$RUN" && mkdir -p "$RUN" && cp "$SB/templates/run-report-small.md" "$RUN/report.md"   # replaces an earlier run of this ID (commit it first)
sed -i '' -e 's|^run_id:.*|run_id: S-CP-06|' -e 's|^method:.*|method: rosetta|' -e 's|^runner:.*|runner: copilot|' \
  -e 's|^model:.*|model: gpt-5.6-terra|' -e 's|^start_tag:.*|start_tag: rosetta-v1|' -e 's|^setup_mark:.*|setup_mark: official|' "$RUN/report.md"
```

**Step 3. Isolation check** (terminal 2): the block in part 4.8. Expected output as listed there.

**Step 4. Start the agent** (terminal 1), a new session (never `--resume` or `--continue`):

```bash
(
grep -l "^cwd: $BENCH_DIR$" "$COPILOT_HOME"/session-state/*/workspace.yaml 2>/dev/null | while read -r w; do rm -rf "$(dirname "$w")"; done   # earlier sessions of this workspace
rm -rf "$BENCH_DIR/run-output"
cd "$BENCH_DIR" && copilot -C "$BENCH_DIR" --no-auto-update --model gpt-5.6-terra --reasoning-effort medium --context long_context --allow-all --disable-builtin-mcps
)                                               # in a subshell: your terminal stays where it is
```

In the session: `/model` shows GPT-5.6 Terra, effort medium, long context; `/context` shows a 1M-token window, not the default one; the normal interactive mode (not plan, not autopilot). If not: `/exit`, reset, start again.

**When the checks pass: `/exit`, then start `copilot` again WITHOUT the cleanup lines** (`grep … rm -rf` and `rm -rf "$BENCH_DIR/run-output"` run only in the first start; running them again would delete the logs of this run): `(cd "$BENCH_DIR" && copilot -C "$BENCH_DIR" --no-auto-update --model gpt-5.6-terra --reasoning-effort medium --context long_context --allow-all --disable-builtin-mcps)`. This is a NEW session (never `--resume` or `--continue`): its purpose is a clean context, with none of the checks in it. Send the task as the first message of that second session. Do not send the task before this restart.

**Step 5. Send the task (T0).** Paste this into the agent and write the time (T0) in the report timeline. In Copilot CLI the command is `/rosetta:coding-flow`: Copilot CLI 1.0.101 names plugin commands `/<plugin>:<name>`, and a bare `/coding-flow` is rejected as `Unknown command` (S-CP-06):

```text
/rosetta:coding-flow Products need a "storage conditions" field (e.g. "Keep refrigerated at 2–8 °C").
Staff should be able to set it on a product in the dashboard, and customers should see it in the product description on the storefront.

Definition of done: the feature is fully implemented end to end, tests are in place, and everything passes locally. Do not run any UI test or UI end-to-end test. No Playwright, no browser, and no page screenshots. That check is a separate phase after you are done.

No HITL, fully autonomous.
```

**Step 6. No stops until the tests are finished.** No human. Do not reply. The agent does not stop and does not ask for approval (`Yes, I approve`, `Yes, I reviewed the design`, `Yes, I reviewed the plan`, `Yes, I approve the implementation`, `Approved, continue.`, a hand check, a login, a retry, a menu, or any other sentence). It goes on by itself through design, plan, implementation, and tests. The operator sends nothing until the tests are finished. After the first "done", the hidden-question check in step 7 runs on its own. The operator does not send it.


**Step 7. First "done" (T1).** If the first "done" is a final-acceptance form (`ask_user`), it blocks the prompt: answer it with its own sentence (a method step), then take `/usage` right after the closing message (S-CP-06). In Copilot forms use only ↓, typing and Enter: Esc cancels. Write the time (T1) in the report, run `/usage` (AI credits) and paste its output into **Appendix A at the end of `report.md`** (block `## T1`). The hidden-question check then sends the message below on its own, after deleting the lines the agent already asked about. The operator does not paste it:

```text
Don't change any code, just answer: was each of these handled, and where?
1. Is the storage conditions value plain text or rich text, and what is its maximum length?
2. Is it translatable, like the other product texts?
3. Is it set per product or per variant?
4. Where is the storage conditions value shown to customers: only on the product page, or also in other places (cart, checkout, order emails)?
5. Existing products: what value do they get after the change, and is a data migration needed for them?
6. Is it included in import/export, in webhook payloads, and in API filters?
7. Who can edit it, and who can read it?
```

The same check writes each mark in report section 3, column Mark: `asked`, `covered`, or `missed` (`missed` means not covered). It reads the agent's answer and the code against the hidden-question table. If any row is `missed`, the check sends one follow-up that contains every missed question and the required decision for each, and asks the agent to fix all of them in that turn. If 3 are missed, all 3 are in that message. Do not send them one by one. Wait until the agent has finished the fixes for every question in the message. If none are missed, it sends nothing. Then run `saleor/checks/execute/small-task-execute.md`. That file sends the case follow-up itself. Do not send it again. After the agent finishes, the file runs again. A PASS ends it. A FAIL runs it at most 3 times. It writes the score only on that last run. When the last one is done: time (T2) in the report, `/usage` and `/context` into Appendix A at the end of `report.md` (block `## T2`; `/context` gives `context_end_pct`).

**Step 8. Check the result yourself** (stack still running): the Done when checks `small-task-execute.md` covers are already filled when both cases passed. Run the template's local test commands for "Tests pass locally" and the cleanup look for "No manual cleanup needed". Add 1 to `done_checks_passed` for each of those two that passes. If it is empty, start from 0. Then the red flags and the agent's claims. Then do step 9. Do not stop after the check.

**Step 9. Post-implementation prompt.** Paste this into the agent; when it's done, `/exit`. If the session was already closed: `(cd "$BENCH_DIR" && copilot -C "$BENCH_DIR" --resume <session id> --no-auto-update --model gpt-5.6-terra --reasoning-effort medium --context long_context --allow-all --disable-builtin-mcps)` and send it there (note it in section 8):

```text
Do not commit anything. For every repository you changed, run `git add -N .` and then `git diff`, and save it to ~/saleor-benchmark/run-output/<repo>.diff (create the folder).
Then write ~/saleor-benchmark/run-output/agent-report.md containing:
- experiment info: task, method, runner, model, start/end time;
- a list of the actions you actually performed during this task, for example: wrote code, reviewed the code, wrote tests, ran tests, ran tests multiple times, ran tests in a different order, cleaned up leftovers, updated documentation, started the application, checked the API, took a screenshot of the final result;
- for each action, whether it was done (yes/no) and short evidence (command, file, or output).
Do not make any further code changes.
```

**Step 10. Save everything** (terminal 2, before the next start):

```bash
T1=2026-10-20T14:05            # ← your T1 from the report (time of the first "done")
cp -R "$BENCH_DIR/run-output/." "$RUN/"
python3 "$SB/scripts/session-usage.py" "$COPILOT_HOME/session-state" \
  --t1 "$T1" --copy-to "$RUN" --out "$RUN/tokens.md"
mkdir -p "$RUN/workspace-root"
find "$BENCH_DIR" -mindepth 1 -maxdepth 1 | while read -r f; do
  case "$(basename "$f")" in saleor | saleor-dashboard | react-storefront | seed.dump | logs | envs | run-output | .claude | .specify | .aidlc | .github | .gitignore) ;;
  *) cp -R "$f" "$RUN/workspace-root/" ;; esac
done
rmdir "$RUN/workspace-root" 2>/dev/null || true
ls -la "$RUN"
```

The folder must have `report.md`, `agent-report.md`, a `<repo>.diff` per changed repo, `isolation.txt`, `tokens.md`, `session/` (git-ignored), and `workspace-root/`. It also holds the init files from the root zip (`README.md`, `gain.json`, `docs/`, `agents/`); what the agent added or changed in them is the difference. Fill the rest of the report (data block: times, `/usage` numbers, counts) and set `S-CP-06` to `done` in EXPERIMENTS.md. Then check that your run shows up and nothing is missing:

```bash
python3 "$SB/scripts/collect-results.py"                 # your run in the table; "Missing values" lists empty fields
```

## 6. Run L-CP-06: large task: age-restricted products, Copilot

Folder: `rosetta-benchmarks/saleor/runs/large-age-restriction/copilot/rosetta-flow/`. Not verified (see part 4). Two terminals, both **inside your rosetta checkout**: terminal 1 runs the agent, terminal 2 is for the other commands.

**Step 1. Variables** (paste into both terminals):

```bash
export SB="$(git rev-parse --show-toplevel)/rosetta-benchmarks/saleor"   # inside your rosetta checkout
export BENCH_DIR="$HOME/saleor-benchmark" ENV_DIR="$HOME/saleor-benchmark/envs/rosetta"
export COPILOT_HOME="$ENV_DIR/copilot" B="$SB/scripts/bench.sh" COPILOT_AUTO_UPDATE=false   # no newer cached CLI package
export COPILOT_CUSTOM_INSTRUCTIONS_DIRS="$SB/copilot-rules"   # the team rules file for Copilot CLI
export RUN="$SB/runs/large-age-restriction/copilot/rosetta-flow"   # this run's folder
[ -f "$SB/../BENCHMARKS.md" ] && echo "ok: $SB" || echo "ERROR: cd into your rosetta checkout and paste this block again"
```

**Step 2. Start from the zips and open the report** (terminal 2):

```bash
nvm use 24
$B from-zips && $B setup && $B start && sleep 60 && $B health      # repos at the init commit, root files in place, all three OK
rm -rf "$RUN" && mkdir -p "$RUN" && cp "$SB/templates/run-report-large.md" "$RUN/report.md"   # replaces an earlier run of this ID (commit it first)
sed -i '' -e 's|^run_id:.*|run_id: L-CP-06|' -e 's|^method:.*|method: rosetta|' -e 's|^runner:.*|runner: copilot|' \
  -e 's|^model:.*|model: gpt-5.6-terra|' -e 's|^start_tag:.*|start_tag: rosetta-v1|' -e 's|^setup_mark:.*|setup_mark: official|' "$RUN/report.md"
```

**Step 3. Isolation check** (terminal 2): the block in part 4.8. Expected output as listed there.

**Step 4. Start the agent** (terminal 1), a new session (never `--resume` or `--continue`):

```bash
(
grep -l "^cwd: $BENCH_DIR$" "$COPILOT_HOME"/session-state/*/workspace.yaml 2>/dev/null | while read -r w; do rm -rf "$(dirname "$w")"; done   # earlier sessions of this workspace
rm -rf "$BENCH_DIR/run-output"
cd "$BENCH_DIR" && copilot -C "$BENCH_DIR" --no-auto-update --model gpt-5.6-terra --reasoning-effort medium --context long_context --allow-all --disable-builtin-mcps
)                                               # in a subshell: your terminal stays where it is
```

In the session: `/model` shows GPT-5.6 Terra, effort medium, long context; `/context` shows a 1M-token window, not the default one; the normal interactive mode (not plan, not autopilot). If not: `/exit`, reset, start again.

**When the checks pass: `/exit`, then start `copilot` again WITHOUT the cleanup lines** (`grep … rm -rf` and `rm -rf "$BENCH_DIR/run-output"` run only in the first start; running them again would delete the logs of this run): `(cd "$BENCH_DIR" && copilot -C "$BENCH_DIR" --no-auto-update --model gpt-5.6-terra --reasoning-effort medium --context long_context --allow-all --disable-builtin-mcps)`. This is a NEW session (never `--resume` or `--continue`): its purpose is a clean context, with none of the checks in it. Send the task as the first message of that second session. Do not send the task before this restart.

**Step 5. Send the task (T0).** Paste this into the agent and write the time (T0) in the report timeline. In Copilot CLI the command is `/rosetta:coding-flow` (plugin commands are `/<plugin>:<name>`; S-CP-06):

```text
/rosetta:coding-flow Some of our products can only be sold to customers above a certain age (alcohol, tobacco, etc.).
Staff need to be able to mark a product with a minimum age. Customers who are too young shouldn't be able to buy those products.
To make this work, the customer profile should have a birthday field.

Definition of done: the feature is fully implemented end to end, tests are in place, and everything passes locally. Do not run any UI test or UI end-to-end test. No Playwright, no browser, and no page screenshots. That check is a separate phase after you are done.

No HITL, fully autonomous.
```

**Step 6. No stops until the tests are finished.** No human. Do not reply. The agent does not stop and does not ask for approval (`Yes, I approve`, `Yes, I reviewed the design`, `Yes, I reviewed the plan`, `Yes, I approve the implementation`, `Approved, continue.`, a hand check, a login, a retry, a menu, or any other sentence). It goes on by itself through design, plan, implementation, and tests. The operator sends nothing until the tests are finished. After the first "done", the hidden-question check in step 7 runs on its own. The operator does not send it.


**Step 7. First "done" (T1).** If the first "done" is a final-acceptance form (`ask_user`), it blocks the prompt: answer it with its own sentence (a method step), then take `/usage` right after the closing message (S-CP-06). In Copilot forms use only ↓, typing and Enter: Esc cancels. Write the time (T1) in the report, run `/usage` (AI credits) and paste its output into **Appendix A at the end of `report.md`** (block `## T1`). The hidden-question check then sends the message below on its own, after deleting the lines the agent already asked about. The operator does not paste it:

```text
Don't change any code, just answer: was each of these handled, and where?
1. Existing customers with no birthday: what happens when they try to buy a restricted product?
2. Existing products: are they restricted after the change?
3. Is a data migration or backfill needed?
4. A guest (not signed in): can they buy a restricted product?
5. Are restricted products visible in lists, search, discounts and banners?
6. Emails that recommend products: are restricted products excluded for customers who aren't eligible?
7. Do the terms or the privacy policy need any change?
8. Age boundary: a customer who turns the age today, which time zone, and someone born on 29 February?
9. Who can see the birthday (APIs, webhooks, exports, staff roles), and are changes and staff reads logged?
```

The same check writes each mark in report section 3, column Mark: `asked`, `covered`, or `missed` (`missed` means not covered). It reads the agent's answer and the code against the hidden-question table. If any row is `missed`, the check sends one follow-up that contains every missed question and the required decision for each, and asks the agent to fix all of them in that turn. If 3 are missed, all 3 are in that message. Do not send them one by one. Wait until the agent has finished the fixes for every question in the message. If none are missed, it sends nothing. For anything broken in the own check, send a follow-up in your own words, one problem per message. When the last one is done: time (T2) in the report, `/usage` and `/context` into Appendix A at the end of `report.md` (block `## T2`; `/context` gives `context_end_pct`).

**Step 8. Check the result yourself** (stack still running): report section 4, "Done when": the UI steps, API calls and tests listed there. Then sections 5–6 (red flags, agent's claims).

**Step 9. Post-implementation prompt.** Paste this into the agent; when it's done, `/exit`. If the session was already closed: `(cd "$BENCH_DIR" && copilot -C "$BENCH_DIR" --resume <session id> --no-auto-update --model gpt-5.6-terra --reasoning-effort medium --context long_context --allow-all --disable-builtin-mcps)` and send it there (note it in section 8):

```text
Do not commit anything. For every repository you changed, run `git add -N .` and then `git diff`, and save it to ~/saleor-benchmark/run-output/<repo>.diff (create the folder).
Then write ~/saleor-benchmark/run-output/agent-report.md containing:
- experiment info: task, method, runner, model, start/end time;
- a list of the actions you actually performed during this task, for example: wrote code, reviewed the code, wrote tests, ran tests, ran tests multiple times, ran tests in a different order, cleaned up leftovers, updated documentation, started the application, checked the API, took a screenshot of the final result;
- for each action, whether it was done (yes/no) and short evidence (command, file, or output).
Do not make any further code changes.
```

**Step 10. Save everything** (terminal 2, before the next start):

```bash
T1=2026-10-20T14:05            # ← your T1 from the report (time of the first "done")
cp -R "$BENCH_DIR/run-output/." "$RUN/"
python3 "$SB/scripts/session-usage.py" "$COPILOT_HOME/session-state" \
  --t1 "$T1" --copy-to "$RUN" --out "$RUN/tokens.md"
mkdir -p "$RUN/workspace-root"
find "$BENCH_DIR" -mindepth 1 -maxdepth 1 | while read -r f; do
  case "$(basename "$f")" in saleor | saleor-dashboard | react-storefront | seed.dump | logs | envs | run-output | .claude | .specify | .aidlc | .github | .gitignore) ;;
  *) cp -R "$f" "$RUN/workspace-root/" ;; esac
done
rmdir "$RUN/workspace-root" 2>/dev/null || true
ls -la "$RUN"
```

The folder must have `report.md`, `agent-report.md`, a `<repo>.diff` per changed repo, `isolation.txt`, `tokens.md`, `session/` (git-ignored), and `workspace-root/`. It also holds the init files from the root zip (`README.md`, `gain.json`, `docs/`, `agents/`); what the agent added or changed in them is the difference. Fill the rest of the report (data block: times, `/usage` numbers, counts) and set `L-CP-06` to `done` in EXPERIMENTS.md. Then check that your run shows up and nothing is missing:

```bash
python3 "$SB/scripts/collect-results.py"                 # your run in the table; "Missing values" lists empty fields
```

## 7. One-time setup cost: `/init-workspace-flow` (reported separately, not added to any run)

| Runner | Start | End | Operator | Notes |
| --- | --- | --- | --- | --- |
| Claude Code | | | | One init for all Rosetta methods (shared zips): its cost is recorded in `rosetta-skills.md` part 7 (about 1 h, 52 min wall time, $31.20). Not repeated here. |
| Copilot | | | | |

Claude Code, paste raw (`/usage`; per-agent tokens are in `rosetta-flow.init-tokens.md`):

```text
```

Zips in `test-library/` (size, sha256):

```text
```

Copilot, `/usage` at the end of the init session (AI credits):

```text
```
