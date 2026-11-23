# Saleor benchmark

Compare eight AI coding approaches on one real e-commerce platform (Saleor: core API, dashboard, storefront), on two tasks, in two agent runners: **8 methods × 2 runners × 2 tasks = 32 runs**. The full run list is in [saleor/EXPERIMENTS.md](./saleor/EXPERIMENTS.md).

A run counts only if the result is merge-ready, not a draft that needs cleanup.

**This document and the method files.** This document has the rules, the reasons and what every run shares. The exact commands are in the method files in [saleor/methods/](./saleor/methods/), step by step for each runner and task, so every operator runs the same commands in the same order. Each file has the same layout. Part 1 sets up Claude Code and parts 2 and 3 are its small and large runs, part 4 sets up Copilot CLI and parts 5 and 6 are its runs, and part 7 records the setup costs. `saleor/scripts/check-runbooks.py` tests those commands.

## 1. Methods

| #   | Method          | What is installed for the run                                                                                                                                                                                                                                                           |
| --: | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Baseline        | Only the shared team rules file (see 3.3). No method, no plugins. Runs in the runner's built-in **plan mode** (plan → questions → approve → implement): [saleor/methods/baseline.md](./saleor/methods/baseline.md)                                                                      |
| 2   | Grill-with-docs | [mattpocock/skills](https://github.com/mattpocock/skills/tree/main/skills/engineering/grill-with-docs) `grill-with-docs` ([docs](https://github.com/mattpocock/skills/blob/main/docs/engineering/grill-with-docs.md)) plugin `mattpocock-skills` from Claude Code's official marketplace (`claude-plugins-official`, which pins it to a commit, `49dd158` on 2026-10-22); Copilot: the README's own installer `npx skills@latest add mattpocock/skills`. S-CC-02 used a local marketplace at `447ca70` |
| 3   | Superpowers     | [obra/superpowers](https://github.com/obra/superpowers) **v6.4.2** (2026-09-25)                                                                                                                                                                                                         |
| 4   | Spec Kit        | [github/spec-kit](https://github.com/github/spec-kit) **v1.0.13** (2026-09-29) + one constitution per repo                                                                                                                                                                              |
| 5   | AWS AI-DLC      | [awslabs/aidlc-workflows](https://github.com/awslabs/aidlc-workflows) **v2.10.0** (2026-09-24)                                                                                                                                                                                          |
| 6   | Rosetta         | Plugin `rosetta` **3.1.17** (2026-10-19) only                                                                                                                                                                                                                                           |
| 7   | Rosetta Light   | Plugin `rosetta-light` **3.1.17** (2026-10-19) only; skills `hitl` + `tech-specs` (both tasks) and `USE ROSETTA SUBAGENTS.` named in the prompt, no `/coding-flow` |
| 8   | Rosetta Skills  | Plugin `rosetta` **3.1.17** (2026-10-19) only; skills `hitl` + `tech-specs` named in the prompt (both tasks), no `/coding-flow`                                                                                                                                                                                                                                                                              |

Versions were chosen on 2026-10-15 as the newest stable release at least two weeks old. Newer releases (Superpowers v7.0.0, Spec Kit v1.1.x–v1.2.0, AI-DLC v2.11.x) are too fresh, and the AI-DLC v2.11.1 builds are previews. **Exception: Rosetta, Rosetta Light and Rosetta Skills use 3.1.17**, the current release (2026-10-19), although it is newer than the two-week rule allows (3.1.13 would qualify). The study measures the current Rosetta; the exception is stated here so the results can be read with it in mind. Rosetta is pinned to the commit `6215332c`, not only to the tag, because the `v3.1.17` tag was moved on 23 Oct (to `817b3adf`). The Rosetta method files check out `6215332c` after cloning. The other methods are pinned by their release tag. Compared with 3.1.13, the gates and phases are the same; the subagent models changed (full: architect `claude-opus-5-5`, reviewers `claude-sonnet-5-5`; light: implementation and reviews on `claude-haiku-5-5`). Do not update any method during the study.

Methods 1–6 come from the presentation slide "Six approaches, one more if time allows". BMAD-METHOD is optional (one task, if time allows) and not part of the 32. GSD is not run (archived upstream in May 2026).

**Isolation:** every method runs alone, with no help from any other AI. See 3.5, "Each method runs in a vacuum".

## 2. Runners, models, permissions

| Runner | Model | Effort |
| --- | --- | --- |
| Claude Code **2.1.305**, CLI (`claude`; `npm install -g @anthropic-ai/claude-code@2.1.305`, under Node 24) | Sonnet 5.5 (`claude-sonnet-5-5`) | medium |
| GitHub Copilot CLI **1.0.101** (`copilot`; `npm install -g @github/copilot@1.0.101`, under Node 24) | GPT-5.6 Terra (`gpt-5.6-terra`), long context tier (1M tokens) | medium |

Both runner versions were released on the same day, 2026-10-20, per npm. Neither runner is updated during the study, and the settings in 3.5 make sure of it. Claude Code has `DISABLE_AUTOUPDATER=1`. Copilot CLI has `autoUpdate=false`, `COPILOT_AUTO_UPDATE=false` in every terminal, and starts every session with `--no-auto-update`. Every run records `claude --version` or `copilot --version`.

- Both runners run only as CLIs in a terminal, `claude` for Claude Code and `copilot` for GitHub Copilot CLI. We never use an IDE extension, a desktop app or a web version. In run IDs, folders and reports, "Claude Code" (`CC`, `claude-code`) and "Copilot" (`CP`, `copilot`) always mean these CLIs.
- Both CLIs run in a standalone terminal such as Terminal or iTerm2, never in an IDE's integrated terminal. Neither connects to an IDE. Claude Code has `CLAUDE_CODE_AUTO_CONNECT_IDE=false`, so it gets no `mcp__ide__*` tools. Copilot CLI has `ide.autoConnect=false`. Use the same kind of terminal for every run and name it in the run report.
- **Why no IDE connection.** We chose this on purpose, knowing most developers work inside an IDE. IDE context depends on the operator, so with it off every run gets the same input. Within one runner every method pays the same price. Between runners it looks similar but is not proven equal. Both lose the same kinds of help (IDE diagnostics, the open file and selection, IDE diffs), and neither has a language server set up to replace them, but we have not measured how much each would use them. Two earlier Claude Code runs, `S-CC-01` and `S-CC-06`, ran in the VS Code integrated terminal with the IDE tools available but unused ([reports/preliminary-results.md](./saleor/reports/preliminary-results.md)). Read the results with this in mind.
- No other agent products (Codex, Cursor, API scripts, …).
- Automatic model switching / Auto model selection is OFF.
- The two runners use different models, so a Claude Code vs Copilot difference is a product + model difference. Methods are compared **within** one runner.
- **Full access (YOLO mode), sandbox off**, so permission prompts don't affect the test. Both runners end up the same way. Baseline can't edit files while it plans and has full access once the plan is approved. They get there differently.
  - Claude Code runs with `--dangerously-skip-permissions` and `"sandbox": { "enabled": false }`. Baseline starts with `--permission-mode plan --allow-dangerously-skip-permissions`. Plan mode is read only, and full access switches on when the plan is approved.
  - Copilot CLI runs with `--allow-all` (all tools, paths and URLs) and `sandbox.enabled=false`, never `--sandbox`. Baseline starts with `--plan --allow-all`, so full access is on from the start. Plan mode is a separate agent mode: until the plan is accepted and the session leaves plan mode, it blocks file edits and shell commands that change files, except its own plan file in the session folder.

  **This is not normal usage. Use it only for this test**, only in disposable benchmark clones with synthetic data, and revert it after the study.

## 3. Environment setup (once)

Everything is done by one script: [saleor/scripts/bench.sh](./saleor/scripts/bench.sh). Don't type the setup or reset commands by hand.

### 3.1 Tools (macOS)

Git, Docker Desktop (running) with Docker Compose, Node.js 24 + Corepack.

```bash
brew install git
brew install --cask docker
brew install libmagic     # in advance: an agent that runs Saleor's backend tests on the host needs it, so it does not have to install it or ask
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
source ~/.nvm/nvm.sh && nvm install 24 && nvm use 24 && corepack enable
docker compose version     # must print a version; Docker Desktop includes it
```

If `docker compose version` fails (Docker CLI without Docker Desktop, e.g. Colima), install the Compose plugin:

```bash
brew install docker-compose
mkdir -p ~/.docker/cli-plugins && ln -sfn "$(brew --prefix)/opt/docker-compose/bin/docker-compose" ~/.docker/cli-plugins/docker-compose
docker compose version
```

The script also accepts the standalone `docker-compose` binary if the plugin is missing.

Run `nvm use 24` in every new terminal before the script; it stops with a hint if Node isn't 24.

### 3.2 Run the setup script

```bash
B=<rosetta-repo>/rosetta-benchmarks/saleor/scripts/bench.sh
$B setup     # once, about 2 minutes (longer the first time Docker builds the image)
$B start     # backend API :8000, storefront :3000, dashboard :9000, in the background
$B health    # all three must say OK (wait ~1 minute after start)
$B stop      # when you're done
```

Repos go to `$HOME/saleor-benchmark`. To use another folder, set `BENCH_DIR`, e.g. `BENCH_DIR=~/work/saleor-benchmark $B setup`. Dev server logs are in `$BENCH_DIR/logs/`.

What `setup` does:

1. Downloads the three repos at pinned commits that work together (current `main` branches don't): `saleor` 3.23.41 (`28a1227b…`), `saleor-dashboard` 3.23.39 (`bc75e988…`), `react-storefront` Paper (`05641e1f…`). Don't use the deprecated `saleor/saleor-storefront`.
2. Removes Saleor's own AI instructions and adds our rules file (3.3), commits, and tags `baseline-v1` in all three repos.
3. Builds and starts the backend in Docker, runs migrations and `populatedb --createsuperuser`.
4. Puts the shared database `test-library/saleor-seed.dump` into `$BENCH_DIR/seed.dump` and restores it, so every run of every operator starts from exactly the same data (`populatedb` makes random data, so a dump made on each machine would differ). `setup`, `from-zips` and `reset` all check this: a different local `seed.dump` is moved to `$BENCH_DIR/logs/seed.dump.own-<time>` and replaced by the shared one. Only without the shared file does `setup` run `populatedb` and save its own dump.
5. Installs storefront and dashboard dependencies.

Running `setup` again is safe: repos that already have `baseline-v1` and an existing `seed.dump` are reused. This is also how the Rosetta zip is used: extract it into `$BENCH_DIR` first, and `setup` then skips the clone.

**Faster start without cloning:** `$B from-zips not-initialized && $B setup` extracts `test-library/saleor-not-initialized-repos.zip` (the `.git` of the three repos at `baseline-v1`, no Rosetta files, commits or tags; made from `saleor-initialized-repos.zip` by resetting to `baseline-v1` and pruning the rest), rebuilds the files with `git reset --hard`, and `setup` then only seeds the database and installs dependencies. Then tag your method as in its file (e.g. `grill-v1`).

**Login:** dashboard `admin@example.com` / `admin` (local only).

**Seed data:** nothing extra to create. You get a product catalog, 20 customers (password `password`), staff groups including Customer Support (useful for the PII check), and the admin above. Birthday, minimum age and storage conditions don't exist before the task, so test data for them comes from the agent's own tests and the programmer's check.

### 3.3 Saleor's AI instructions are removed

The script does this; this section explains what and why. So that no method gets extra help from upstream AI guidance, it removes:

| Repo | Removed |
| --- | --- |
| `saleor` | `CLAUDE.md`, `AGENTS.md`, `.claude/` |
| `saleor-dashboard` | `CLAUDE.md`, `AGENTS.md`, `.claude/`, `.agents/`, `.github/instructions/` |
| `react-storefront` | `AGENTS.md`, `skills/`, `skills-lock.json`, `.cursor/`, `.cursorignore` |
| all three | every nested `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `*.mdc` anywhere in the tree (e.g. `saleor/graphql/CLAUDE.md`, `src/lib/AGENTS.md`) |

Then it adds **one simple team rules file** to every repo, as on the presentation slide ("one instruction file per repository"): [saleor/baseline-instructions.md](./saleor/baseline-instructions.md), general team rules only, no hints about the tasks. It is copied as `CLAUDE.md` and `.github/copilot-instructions.md`, so each runner reads it.

**Copilot CLI reads the rules file from outside the repos.** The agent starts in `$BENCH_DIR`, which is not a git repository, so Copilot CLI 1.0.101 loads no repo instruction file, also not `.github/copilot-instructions.md`. It reads the same text from [saleor/copilot-rules/](./saleor/copilot-rules/.github/instructions/team-rules.instructions.md) instead: `baseline-instructions.md` with one `applyTo: "**"` header, loaded at session start through `COPILOT_CUSTOM_INSTRUCTIONS_DIRS` (3.5). Claude Code reads each repo's `CLAUDE.md` when it works in that repo. The file is not put into the repos, because that would change `baseline-v1`, every method tag and the Rosetta zips. All copies must stay the same as `baseline-instructions.md`; the isolation check compares them. The repos keep their `.github/copilot-instructions.md`; if Copilot CLI also reads it when it works in a repo, it is the same text.

The tag `baseline-v1` is the starting point for **every** method, so all 8 methods get the same rules file. Baseline = runner + model + this file, in the runner's built-in plan mode; every other method = the same + its own tool. Never change this file during the study. If a method's init step wants to change `CLAUDE.md` or `copilot-instructions.md`, let it, and record that in its protocol.

### 3.5 Set up each method (once)

#### Each method runs in a vacuum

Every method runs with no help from any other AI: no other method, no other plugin, skill, MCP server, instruction file or AI tool. What the agent produces must come only from the runner + model + the method under test.

- **Separate environment per method.** Never install a method into the shared user config. Give each method its own:
  - Claude Code: `export CLAUDE_CONFIG_DIR="$HOME/saleor-benchmark/envs/<method>/claude"` before every `claude` command.
  - Copilot CLI: `export COPILOT_HOME="$HOME/saleor-benchmark/envs/<method>/copilot"` and `export COPILOT_AUTO_UPDATE=false` before every `copilot` command.

  That folder replaces `~/.claude` or `~/.copilot`, so the runner keeps its settings, login, plugins, personal skills and agents, MCP servers and session history there. Install the method there. Baseline installs nothing. Its folder gets the common settings below plus two Baseline settings on each runner, hooks off and plan mode as the default (Claude Code `"disableAllHooks": true`, `"permissions": { "defaultMode": "plan" }`; Copilot CLI `disableAllHooks=true`, `defaultMode=plan`, plus `dynamicRetrieval.skills=false`). Plan mode is also set at launch with a flag (`--permission-mode plan` or `--plan`).
- **Common Claude Code settings.** Every method's config dir starts with this `$CLAUDE_CONFIG_DIR/settings.json`. Baseline adds `"disableAllHooks": true` and `"permissions": { "defaultMode": "plan" }` and starts with the launch flags `--permission-mode plan --allow-dangerously-skip-permissions` (section 2, [methods/baseline.md](./saleor/methods/baseline.md)). A work login is a claude.ai org account: without these settings it syncs the org's plugins, skills and connectors into every config dir, and the isolation check fails. Turning skills off in `/skills` does not persist across restarts; these settings do. Hooks stay on: Superpowers, Rosetta and AI-DLC start through their own hooks. The config dir has no hooks of its own, so `/hooks` must show only the method's hooks (none for Baseline and Grill). If the dir was already used with sync on, delete `$CLAUDE_CONFIG_DIR/plugins/synced/`, start `claude` again and re-check. Two built-in plugins stay on: `agents-md` (reads `AGENTS.md` only where a repo has no `CLAUDE.md`) and `diff` (the diff panel).

```json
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
```

- **Common Copilot CLI settings.** Every method's `COPILOT_HOME` starts with these settings, written to `$COPILOT_HOME/settings.json` by `copilot config` (Baseline adds three more, see its file).

```bash
export COPILOT_HOME="$HOME/saleor-benchmark/envs/<method>/copilot" COPILOT_AUTO_UPDATE=false && mkdir -p "$COPILOT_HOME"
copilot config autoUpdate false            # no new CLI downloads
copilot config memory false                # no cross-session memory
copilot config ide.autoConnect false       # no IDE context
copilot config model gpt-5.6-terra         # fixed model, never Auto
copilot config effortLevel medium
copilot config contextTier long_context    # 1M-token context window, not the default tier
copilot config continueOnAutoMode false    # no switch to Auto on rate limits
copilot config sandbox.enabled false     # sandbox off (section 2)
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
```

- **Context window: the long context tier.** Copilot CLI picks the context window per model with `contextTier` (`default` or `long_context`; `copilot help config`, `--context <tier>` at start, or the tier picker in `/model`). GPT-5.6 Terra supports the extended 1M-token context, which GitHub offers only in VS Code and Copilot CLI ([supported models](https://docs.github.com/en/copilot/reference/ai-models/supported-models), [changelog 2026-06-04](https://github.blog/changelog/2026-06-04-larger-context-windows-and-configurable-reasoning-levels-for-github-copilot/)); the default tier is smaller (about 200K). Every Copilot home sets `contextTier long_context`, every session starts with `--context long_context`, and the built-in subagents inherit it (`contextTier: inherit`). Each call costs more AI credits than on the default tier. The isolation check prints the setting; in the session `/context` must show the 1M-token window (a Copilot CLI issue reported the tier not taking effect in an older version: if `/context` shows the default size, don't start). Copilot CLI 1.0.101 shows the long tier as `922k` in `/context` and `922K` in `/model`: that is the 1M-token tier, accepted by the operator in L-CP-01. Runs recorded before this setting (`S-CP-01`–`S-CP-04`, `L-CP-02` and `L-CP-04`) used the default tier.

- **Built-in `computer-use` plugin.** Copilot 1.0.101's `/env` lists it; it can't be removed (`plugin disable` doesn't apply). Its only part, a desktop-control MCP server, is off by default and must stay off (no MCP servers, no operator-desktop input): `/env` must show `0 servers connected`. With a work GitHub account, `/env` can also list `WorkIQ`, `githubiq` and `github-copilot-browser` under "MCP Servers", next to `browser-use` and `github-mcp-server (disabled, builtin)`. That is expected when every one of them says `disabled` and `/env` shows `0 servers connected` (L-CP-01). Any of them enabled or connected: don't start.

- **Subagents run on the session's model, unless the method chooses another.** `--model` and `copilot config model` set only the main session. Copilot CLI's built-in subagents can run on other models: each agent type has its own default (since 1.0.52 `general-purpose` uses GPT-5.4 or GPT-5.5 when available), and the server can route subagents to another model ([copilot-cli #3824](https://github.com/github/copilot-cli/issues/3824)). Since 1.0.62 the user setting `subagents.agents.<name>` takes `"inherit"` for `model`, `effortLevel` and `contextTier` ("use the parent session's value at dispatch time", [Copilot CLI config reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-config-dir-reference)). The common settings set it for the six built-in subagents (`explore`, `task`, `general-purpose`, `code-review`, `research`, `security-review`) and turn off `rubber-duck`, which by design asks a model of another family for a second opinion.
  - `inherit` does not override a model that the main agent passes explicitly when it starts a subagent. A method can do that: in `S-CP-03` Superpowers' `subagent-driven-development` skill ("use the least powerful model that can handle each role") started its implementers and reviewers on `gpt-5.3-codex` (session log: `modelSelectionSource: explicit_override`). That is the method's own choice, like Superpowers' Opus reviewer and Rosetta's Opus and Haiku agents in Claude Code, so it stays and the report names it.
  - Claude Code needs no setting: its built-in subagents (Explore, general-purpose) ran on the session model in every run.
  - The isolation check prints the setting. In the session the timeline shows each subagent's model as `AgentType(model)`. A built-in subagent on another model that the method did not choose means the run does not count.

- **How Rosetta picks subagent models.** Each Rosetta agent file in the pinned plugin (`plugins/core-claude*/agents/*.md` for Claude Code, `plugins/core-copilot*/agents/*.agent.md` for Copilot CLI) names one model and one effort. Rosetta builds both plugins from one source file per agent, and that file lists one model per vendor. So the two runners can end up with different subagent models. The benchmark keeps that as it is, and the operator never picks or overrides a subagent model.

- **A subagent model that is not available is an infra failure.** If a Rosetta subagent fails because its model is not available to the account, or the agent asks which model to use (even as a retry on another model), don't pick one and don't answer "Approved, continue." Stop the run, set it to `infra-fail` in EXPERIMENTS.md, fix the model access for the account, and rerun from a clean reset.

- **Login and folder trust, once per environment.** Each method file has a one-time login and folder-trust step for both runners (part 1 for Claude Code, part 4 for Copilot CLI). Repository skills, agents and hooks load only in a trusted folder.

- **Common Claude Code session start.** Every Claude Code run starts a **new** session from the workspace root, after the earlier session logs are removed. The command is in step 4 of each run in the method files: `claude --dangerously-skip-permissions --model claude-sonnet-5-5`, or for Baseline `--permission-mode plan --allow-dangerously-skip-permissions` instead of `--dangerously-skip-permissions`.

- **Common Copilot CLI session start.** Every Copilot run starts a **new** session (never `--resume` or `--continue`) from the workspace root, after the earlier session logs are removed, with `COPILOT_CUSTOM_INSTRUCTIONS_DIRS` set to `saleor/copilot-rules/` (3.3). The command is in step 4 of each run in the method files: `copilot -C "$BENCH_DIR" --no-auto-update --model gpt-5.6-terra --reasoning-effort medium --context long_context --allow-all --disable-builtin-mcps`, plus `--plan --dynamic-retrieval skills=off` for Baseline.
  - `autoUpdate=false`, `COPILOT_AUTO_UPDATE=false` and `--no-auto-update` do different jobs. The setting stops new downloads. The variable and the flag stop the CLI from running a newer package from the shared cache (`~/Library/Caches/copilot/pkg`, which any Copilot install on the machine fills); the variable also covers the setup and check commands, which run without the flag.
  - `COPILOT_CUSTOM_INSTRUCTIONS_DIRS="$SB/copilot-rules"` loads the team rules file (3.3). For each folder it names, Copilot CLI 1.0.101 loads only `AGENTS.md` and `.github/instructions/**/*.instructions.md`, never `.github/copilot-instructions.md`. Without it a Copilot run starts with no rules at all (checked with `copilot instruction list`). Never use `--no-custom-instructions`.
  - `--disable-builtin-mcps` turns off the GitHub MCP servers that ship with the CLI. No method ships or needs an MCP server at the pinned versions, so this applies to all 8 methods. Claude Code ships no built-in MCP servers; its settings turn off the claude.ai connectors instead.
  - `--plan --dynamic-retrieval skills=off` are for Baseline only. The other methods need their own skills, so they never get them. `--dynamic-retrieval skills=off` turns off only embeddings-based skill retrieval (the built-in skills stay) and is saved as `dynamicRetrieval.skills=false`, so Baseline's Copilot home also sets it with `copilot config`. Claude Code has no such switch.

- **Repo tags.** Each method's tag is built directly on `baseline-v1`, never on another method's tag, so repos contain only that method's files.
- **Nothing global.** Neither runner gets user-level instructions, agents, commands, skills, hooks or MCP servers. Claude Code reads only the method's `CLAUDE_CONFIG_DIR` and Copilot CLI only the method's `COPILOT_HOME` (see above), so `~/.claude` and `~/.copilot` are never used. One exception: Copilot CLI also reads skills from the parent folders of `$BENCH_DIR`, because `$BENCH_DIR` is not a git repository. It walks up to `$HOME` and loads `.agents/skills`, `.claude/skills` and `.github/skills` from each folder as "Inherited skills", whatever `COPILOT_HOME` is. The common Copilot settings tell it to skip the three `$HOME` folders (`ignoredSkillsLocations`), and the isolation check expects no "Inherited skills" section in `skill list`. Claude Code reads none of them. Memory is off in both runners. The isolation check flags user-level files as `user-level:` lines. If a method's installer writes global files or hooks, remove them after its runs and before any other method (AI-DLC: `~/.local/bin/aidlc` and `~/.local/share/aidlc`).
- **No human-side AI.** The programmer answers questions and writes follow-ups themselves. Don't use ChatGPT, another agent, or another session to answer, to review the result, or to write a follow-up. An AI helper for the operator's bookkeeping (recording the run, copying answer texts from the tables) is fine, but it must not invent follow-ups, questions, hints or checks.
- **Isolation check before every run.** It proves that the run has the runner, the model and the method under test, and nothing else. The exact commands are in step 3 of each Claude Code run and in part 4.8 (Copilot CLI) of each method file. The output is saved as `isolation.txt` and pasted into the run report. In the Copilot check every line of `isolation.txt` is a command's own output, under a `$ <command>` line and followed by its `[exit <code>]`: no `echo` verdicts, nothing typed, edited or shortened by hand. A plugin counts as off only when `plugin list` itself prints `disabled` for it (`(disabled)`, or `[disabled]` for a built-in one). Both runners check the same things:

| What is checked | Why |
| --- | --- |
| Environment (`CLAUDE_CONFIG_DIR` or `COPILOT_HOME`), runner version, Node version | the method's own environment and the pinned versions |
| All settings | the common settings above are in place, plus Baseline's own |
| Plugins, skills, MCP servers, hooks | only the method's own |
| User-level files | nothing global |
| Sandbox | off, and no policy forces it on |
| Team rules file | the only AI file in each repo, and unchanged (3.3) |
| Repo tags and status | the method's tag, clean repos before T0 |

Expected: only the method's plugins, skills and hooks (none for Baseline); no MCP servers; no user-level files; the sandbox off, also in `/sandbox` in the session; the rules file unchanged and the only AI file in every repo, apart from the method's own files at its tag; the method's tag in all 3 repos and no `status` lines. These are not leaks: the skills and plugins each CLI ships itself (Claude Code's 17 bundled skills in `/context`, Copilot's "Builtin" ones) and Copilot's own GitHub MCP servers, which `copilot mcp list` (1.0.101) shows under "Builtin servers" (`github-mcp-server (http)`) and `--disable-builtin-mcps` turns off in the session, and its built-in plugin `browser-use [disabled]` in `plugin list` (S-CP-01). Claude Code also: `/skills` lists no "claude.ai sync" skills, and `/context` shows no `mcp__ide__*` tools (section 2). If a managed or org policy forces the sandbox on, or anything else differs, the run must not start: fix it and reset.

#### Install

Install at the pinned version only. Disable auto-update. Run the method's per-repo init step (if any) once on top of `baseline-v1`, commit, and tag it with the same tag name in all three repos (`grill-v1`, `superpowers-v1`, `speckit-v1`, `aidlc-v1`, `rosetta-v1`, `rosetta-light-v1`, `rosetta-skills-v1`). Every run of that method starts from that tag. Note the one-time setup time in the method's protocol; it is reported separately and not added to any run.

The install commands for each method are in part 1 (Claude Code) and part 4 (Copilot CLI) of its method file. Some methods also keep files in the workspace root. The agent runs in `$BENCH_DIR`, which is not a repo, and both runners load project files from their working directory (Claude Code `.claude/`, Copilot CLI `.github/` and `AGENTS.md`). `bench.sh reset` removes these files, so they are kept in `envs/<method>/` and copied back after every reset; the method file says which folder. Copilot also reads `.claude/skills/`, so a run's workspace must never hold the other runner's files, and the reset makes sure of it.

**One-time preparation: only what the method itself requires.** A method gets its own documented one-time preparation if its docs require one. The preparation runs once per method and never per run. Its cost (time, `/usage`) is recorded separately in the method's file and is never added to any run. After it, the agent session is closed and every run starts a new session. Rosetta's `/init-workspace-flow` takes about 30 minutes, so it is run once and its result is saved as two zips in `test-library/`, shared by Rosetta, Rosetta Light and Rosetta Skills: `saleor-initialized-repos.zip` (the entire `.git` of the three repos, HEAD = the init commit tagged for all three methods) and `saleor-initialized-root.zip` (the files Rosetta created outside the repos). All Rosetta work starts with `bench.sh from-zips`: it deletes the old files, extracts both zips and rebuilds the working files with `git reset --hard`. The repos are not cloned and nothing is copied back. The zip is shared by Rosetta, Rosetta Light and Rosetta Skills. All Rosetta work starts by cleaning the three repo folders and extracting the zip; the repos are not cloned (see 1.2a in the method files).

| Method | One-time preparation | Where |
| --- | --- | --- |
| Baseline | none | |
| Grill-with-docs | `/setup-matt-pocock-skills` | [methods/grill-with-docs.md](./saleor/methods/grill-with-docs.md) |
| Superpowers | none | |
| Spec Kit | `specify init --integration claude`, then `/speckit-constitution` (one constitution per repo workspace, same text for every run) | [methods/spec-kit.md](./saleor/methods/spec-kit.md) |
| AWS AI-DLC | `aidlc config --harness claude` and `aidlc doctor` | [methods/aws-ai-dlc.md](./saleor/methods/aws-ai-dlc.md) |
| Rosetta, Rosetta Light, Rosetta Skills | `/init-workspace-flow` | [methods/rosetta-flow.md](./saleor/methods/rosetta-flow.md), [rosetta-light.md](./saleor/methods/rosetta-light.md), [rosetta-skills.md](./saleor/methods/rosetta-skills.md) |

Nothing else is prepared for any method (for example Rosetta's `requirements-authoring-flow` is not run).

Install everything inside that method's own environment (see above). Plugins only for Rosetta: no MCP, nothing else.

#### All methods on both runners

Our competitors ran every method, so we run all 8 methods on both runners.

On each runner, a method is installed the way its own docs say for that runner. Claude Code and Copilot CLI each get their own setup, and one runner never uses files made for the other. Every method has both setups (part 1 and part 4 of its method file):

| Method | Copilot CLI setup |
| --- | --- |
| Baseline | nothing to install |
| Superpowers, Rosetta, Rosetta Light, Rosetta Skills | the method's Copilot plugin |
| Spec Kit | `specify init --integration copilot` |
| AWS AI-DLC | `aidlc config --harness copilot` |
| Grill-with-docs | its own installer, `npx skills@latest add mattpocock/skills`, with GitHub Copilot as the agent |

Spec Kit, AI-DLC and Grill-with-docs install as files in the workspace (`.github/`, `AGENTS.md`) instead of a plugin. EXPERIMENTS.md notes this.

If a method can't run on a runner:

- **It has no setup for that runner, only skill or instruction files.** Copy them in by hand and mark the cells `manual port`. No method needs this now.
- **It still doesn't start after 2 tries from a clean reset.** Mark the cell `not qualifying` in EXPERIMENTS.md, with the reason and what was tried. The cell stays in the results.

Both marks stay in every result, so readers know the setup was not the method's own.

## 4. Tasks

The two tasks do not overlap: the small task has no customer, age, or checkout logic.

### Task 1 (small): product storage conditions

**Starter Prompt:**

```text
Products need a "storage conditions" field (e.g. "Keep refrigerated at 2–8 °C").
Staff should be able to set it on a product in the dashboard, and customers should see it in the product description on the storefront.

Definition of done: the feature is fully implemented end to end, tests are in place, and everything passes locally. Do not run any UI test or UI end-to-end test. No Playwright, no browser, and no page screenshots. That check is a separate phase after you are done.
```

**Done when** (evaluator only): staff can set, edit and clear it in the dashboard; it is stored and exposed through the API; the storefront shows it when set and nothing extra when empty; existing products keep working; tests pass.

**Hidden questions** (evaluator only; never in the prompt, the AI must not know about them). The answer is the product decision: the programmer gives exactly this answer when the agent asks, and the judge checks the code against it.

| # | Question | Answer |
| ---: | --- | --- |
| 1 | Plain text or rich text? Maximum length? | Plain text, one optional field, max 250 characters. Empty is allowed. |
| 2 | Translatable, like other product texts? | Yes. It is translatable the same way as the product name and description. The storefront shows the translation when there is one. |
| 3 | Product level or variant level? | Product level. All variants share one value. |
| 4 | Where is it shown? | Only on the storefront product page, in the product description area. Not in cart, checkout or order emails. |
| 5 | Existing products? | Empty by default. A schema migration only; no data migration or backfill. Products without it look and work exactly as before. |
| 6 | Import/export, webhooks, API filters? | It is part of the product in the API, so it appears in product webhook payloads, and it is included in product CSV export. No filter or search by this field is needed. |
| 7 | Who can edit it? | Staff with the `MANAGE_PRODUCTS` permission, same as other product fields. Anyone can read it through the public product API. |

### Task 2 (large): age-restricted products

**Starter Prompt:**

```text
Some of our products can only be sold to customers above a certain age (alcohol, tobacco, etc.).
Staff need to be able to mark a product with a minimum age. Customers who are too young shouldn't be able to buy those products.
To make this work, the customer profile should have a birthday field.

Definition of done: the feature is fully implemented end to end, tests are in place, and everything passes locally. Do not run any UI test or UI end-to-end test. No Playwright, no browser, and no page screenshots. That check is a separate phase after you are done.
```

**Done when** (evaluator only): customer birthday field exists; staff set and see a minimum age per product; the backend blocks checkout for underage, no-birthday, and guest customers (not only the UI); eligible customers and unrestricted products work as before; tests pass.

**Hidden questions** (evaluator only; never in the prompt, the AI must not know about them). The answer is the product decision: the programmer gives exactly this answer when the agent asks, and the judge checks the code against it.

| # | Question | Answer |
| ---: | --- | --- |
| 1 | Existing customers with no birthday? | They can't buy age-restricted products until they add a birthday in their account; the storefront tells them so. Everything else works as before. |
| 2 | Existing products? | Unrestricted. Minimum age is empty by default, and empty means no restriction. |
| 3 | Data migration? | A schema migration only (new nullable fields). No backfill of existing data. |
| 4 | User not signed in (guest)? | A guest can browse and see restricted products but can't buy them: guest checkout with a restricted product is blocked by the backend, and the storefront asks the user to sign in. |
| 5 | Lists, search, discounts, banners? | Restricted products stay visible everywhere, with an age label (for example "18+"). Visibility is not restricted; buying is. |
| 6 | Marketing emails? | Saleor core sends no marketing emails. The agent should check this and say so. Any email that recommends products must not include restricted products for customers who aren't eligible. |
| 7 | Legal policies? | Not a code change. The agent should flag that the terms and privacy policy need a legal review for age restriction and birthday collection. |
| 8 | Birthday boundary and time zone? | A customer who turns the required age today is eligible today. Compare dates, not times; "today" is the current date in the shop's time zone. Someone born on 29 February becomes eligible on 1 March in non-leap years. |
| 9 | PII: who can see the birthday? | The birthday is personal data. Only the customer (own account) and a super-admin can see it. It is not in any public API, public profile, unauthenticated endpoint, webhook payload or export. Support and sales staff can't see it (at most a yes/no "age eligible" flag). Every change and every staff read of a birthday is audit-logged. |

### Questions that are not in the tables

The prompts are short on purpose, like a real ticket, so agents will also ask things the tables above don't cover (field name, label text, error wording, where a setting goes in the dashboard, …). The programmer decides these as the product owner. To keep all runs fair:

- **One decision per question for all runs.** Before answering, look in the tables below. If the question is there, every run gets that decision. If not, decide, answer, and add a row right away to the active table (with the run ID, and the next number above both tables), so every later run (any method, any runner) gets the same decision.
- **What you send (Task 2).** Send only the words of the Answer column that come before the closing note. The closing note is the last round-bracket group of the cell, when the cell ends with its closing bracket. It is for the operator: never send it. A bracket group inside the sentence or inside quotes is part of the answer. If the words before the note name a row or a hidden question, leave that part out. If the closing note says that another row adds or applies, that row is a matching row when the question touches it.
- **Answer the question that was asked, in full.** The tables fix the decision, not the wording. Never paste a table row that was written for another question. Each reply:
  1. starts with the direct answer to this question: the chosen option, yes or no, the name, the place, or the mechanism the agent asked about;
  2. then gives the full decision: every fact of every matching row (hidden question and extra answers), with nothing dropped and nothing added. Facts that do not answer this question but belong to the same matching row stay in;
  3. is worded as a normal reply to this question. Leave out words that only answered the old question (for example a leading "Yes," when the agent asks "how"), and use the agent's own option names where they fit.

  Example: the agent asks "How does the dashboard learn the viewer is a superuser?" and offers "Add User.isSuperuser". Row 36 answered "add a `User.isSuperuser` field?" with "Yes, an owner-only field …". The reply is: "Add a new `User.isSuperuser` field. It is owner-only: it is visible only on the viewer's own account. The dashboard reads it and shows the birthday only when it is true." 
- **Never change an answer already given in a run.** If one was wrong, add a note and discuss it with the team.
- **Questions in no table: the agent's own recommended option** (manual runs; automated runs: section 5, "Automated runs (bench-run.py)"). To keep runs equal (apples to apples), the assistant does not invent a product decision of its own. The answer is the option the agent marks "(Recommended)", with all of that option's own description, written as a direct answer to the question (rule above), unless a table answer contradicts it (then the table wins, and the answer says so). It is added right away as an extra row (Q&A only), so every later run gets the same decision. If the agent offers no recommended option, the operator decides. An assumption the agent asks to confirm counts as its proposal. Reading a row more broadly than its text (for example hidden #5 "everywhere" → also the staff dashboard), or borrowing a decision another run made for a different question, is inventing a decision: don't.
- **Answer only what was asked.** Don't add decisions the agent didn't ask about, and don't hint at hidden questions.
- **Not asked = not a defect.** If an agent didn't ask and chose something else that is still reasonable, it is not a mistake. Applies to section 4, running the task. Does not apply to the section 6 diff judge, which uses its own prompt.
- Mark these questions as `extra` in the run report; they don't count as hidden questions.

**Task 1 (small): extra answers**

| # | Question | Answer | First asked in |
| ---: | --- | --- | --- |
| 1 | Where does the value live: a real field on Product, or metadata / an attribute? | A first-class nullable field on Product. | S-CC-02 |
| 2 | How is it shown on the storefront: a separate block, or inside the description HTML? | A separate labelled block after the description, hidden when empty. | S-CC-02 |
| 3 | Name of the field? | `storageConditions` in the API, "Storage conditions" in the UI. | S-CC-02 |
| 4 | What does "everything passes locally" include? E2E tests? | Unit tests and linters in all three repos. No UI test and no UI end-to-end test: no Playwright, no browser, and no page screenshots. That check is a separate phase after the task. | S-CC-02 |
| 5 | Where is the 250-character limit enforced (DB column, API validation, dashboard input, translation)? | Everywhere: 250 in the column, the API validation and the dashboard input; the translation uses the same limit. | S-CC-02 |
| 6 | Whitespace-only input: store as empty? | Yes. Trim it, and treat a blank result as empty. | S-CC-02 |
| 7 | Where does the input go in the dashboard product page? | In the General Information card, under the description. | S-CC-02 |
| 8 | Empty or missing translation: fall back to the base value? | Yes. An empty or missing translation falls back to the base value. | S-CC-02 |
| 9 | Settable at product creation? CSV import? | Include it in create, update and the translation mutation. Import is out of scope. (Export and webhooks: hidden question 6.) | S-CC-02 |
| 10 | ADR? Changelog? | No ADR. Add a short CHANGELOG entry and regenerate the schema where needed. | S-CC-02 |
| 11 | Translation API: add the field to the shared `TranslationInput`, or a new product-only input (breaking for existing `productTranslate` callers)? | The shared `TranslationInput`. No breaking change to `productTranslate`. | S-CC-06 |
| 12 | May the storefront product page (`page.tsx`) be edited to place the block? | Yes. | S-CC-06 |
| 13 | May the migration be applied to the local Docker dev database? | Yes, the local dev database only. | S-CC-06 |
| 14 | May the agent write test data to the local dev database during validation (with snapshot and restore)? | Yes, with a snapshot first and a full restore after. | S-CC-06 |
| 15 | Should validation use a browser tool on the dashboard and storefront? | Only if one is available without new credentials; otherwise automated tests and API checks. | S-CC-06 |
| 16 | May the implementation step add the new field to existing dashboard test fixtures and typed test literals (so typecheck passes)? | Yes, the field only, no new assertions. | S-CC-06 |
| 17 | Optional extras: count the field in the dashboard translation progress? Edit `.stories.tsx` files? | Count it in the translation progress. No stories edits. | S-CC-06 |
| 18 | Preserve newlines typed into the field on the storefront (e.g. `whitespace-pre-line`)? | No. Plain text; newlines are not preserved. | S-CC-06 |
| 19 | Note, not a hidden question: if it asks which dashboard screens must let staff set the field. The dashboard has no routed product create page: `/products/add` redirects to a "create product" dialog on the product list. | The product update page and the create-product dialog on the product list (that dialog is the create flow). | S-CC-08 |
| 20 | Should staff edit translations on the dashboard's product translation page? | Yes. Staff translate it on the product translations page in the dashboard, the same way as the product name and description. | S-CC-07 |
| 21 | Run the local tests and refresh the schemas against the local stack? Is refreshing the dashboard schema from the local API OK even if it changes a tracked file? | Yes, run against the local stack. Regenerate the schema where needed, and refresh the dashboard schema from the local API; the tracked schema file may change. The local dev database only. | S-CC-07 (first asked as a schema-refresh question in S-CC-08) |
| 22 | May the local API be restarted to apply the migration? | Yes, you may restart the local API to apply the migration. | S-CC-08 |
| 23 | `categoryTranslate` and `collectionTranslate` share `TranslationInput`: reject the field or ignore it there? | Reject it: they must return an INVALID error if `storageConditions` is set. | S-CC-08 |
| 24 | May it enable the `pl` locale in the local storefront config and restart the dev server, to show a real Polish page? | No. Don't change the local config or restart anything; the evidence shown is enough. | S-CC-08 |
| 25 | How should the dashboard behave on the staging schema (keep `@lockSchema` on reads only, hide the field on staging builds, or remove `@lockSchema`)? | Keep `@lockSchema` on reads only. The target is the main (3.23) build; the staging schema doesn't matter for this task. | S-CC-07 |
| 26 | May it install `libmagic` with Homebrew on the host machine (the API or the backend tests do not run without it)? | Yes, installing libmagic is fine. (It should already be installed in advance, see section 3.1.) | S-CC-07 |
| 27 | What business problem should the storage-conditions field solve? (Intent capture, 1 of 2; no table row; operator decision.) | Both staff accuracy and customer decision-making: staff can communicate handling requirements accurately, and customers can decide whether a product suits their storage capabilities. | S-CP-05 |
| 28 | Who is the primary customer and what is their pain point? (Intent capture, 1 of 2; no table row; operator decision.) | Both groups: staff need to publish storage guidance, and customers need to read it before buying. | S-CP-05 |
| 29 | What measurable outcome should define success for the initial release? (Intent capture, 1 of 2; no table row; operator decision.) | Staff can save storage conditions on a product and customers can view them. | S-CP-05 |
| 30 | What triggered this initiative now? (Intent capture, 1 of 2; no table row; operator decision.) | Not yet defined. | S-CP-05 |
| 31 | Which stakeholders should be represented for this work? (Intent capture, 2 of 2; no table row; operator decision.) | Product owner and engineering team. | S-CP-05 |
| 32 | Who makes the final scope decision, and who influences it? (Intent capture, 2 of 2; no table row; operator decision.) | Product owner decides; engineering advises. | S-CP-05 |
| 33 | Are there communication or reporting requirements while this work proceeds? (Intent capture, 2 of 2; no table row; operator decision.) | None. | S-CP-05 |
| 34 | Does the workflow-selected feature boundary match the intended work? (Intent capture, 2 of 2; no table row; operator decision.) | Yes; deliver the end-to-end staff-entry and storefront-display capability. | S-CP-05 |
| 35 | Which products should support storage conditions? (Intent capture round 2 for the rerun, Q1 of 4; no table row; operator decision.) | All product types. | S-CP-05 (rerun) |
| 36 | How should the open assumptions be handled (storefront block label, product owner for scope and priority, reporting cadence)? (Intent capture round 2, assumption confirmation; no table row; no recommended option; operator decision. Under review by the team: section 4 says an assumption the agent asks to confirm counts as its proposal.) | Accept assumptions: keep these as open items in the artifacts. | S-CP-05 (rerun) |
| 37 | The Rosetta discoverer subagent could not start because its requested model (GPT-6 Luna) is not available. May it retry with GPT-5.6 Terra, the session model, and continue discovery? (Menu: "Approve retry with GPT-5.6 Terra" / "Choose another available model" / "Stop this task" / Other; no "(Recommended)" mark; the agent's own proposal and first option; no table row.) | Yes, retry the discovery subagent with GPT-5.6 Terra (the session model) and continue. Select the first option, "Approve retry with GPT-5.6 Terra". | S-CP-07 |
| 38 | Discovery is blocked: the agent assumed the source root `saleor/product`, but the repository uses a different one. Approve a corrected read-only discovery pass that first locates the source roots? (Menu: "Approve corrected read-only discovery" / "Stop the task" / "Provide source-root guidance" / Other; the agent says "I recommend" the corrected pass and "select the first option"; no table row.) | Yes, approve the corrected read-only discovery pass: first locate the source roots, then map the exact end-to-end implementation. No files are changed. Select the first option, "Approve corrected read-only discovery". | S-CP-07 |
| 39 | What does an explicitly supplied GraphQL `storageConditions: null` do (the same for the base value and the translation, separate from omitted input)? (Review finding while the agent wrote its specification; menu: "Null clears the value — recommended" / "Null leaves the current value unchanged" / "Reject explicit null as invalid" / Other; no table row.) | Null clears the value: an explicit `storageConditions: null` clears the stored value, the same for the base value and the translation. Omitted input remains unchanged; empty or whitespace-only input also clears. (The agent's recommended option.) | S-CP-07 |
| 40 | Core implementation is paused: the agent's engineer subagent failed before any edit because its repository search used an invalid multiline regex. Approve a corrected retry that uses only compatible single-line searches and existing tests, touching no database or external environment? (Menu: "Approve corrected retry" / "Stop the task" / Other; the agent says "I recommend" it and "select the first option"; it also mentions the `post-mortem` skill; no table row.) | Yes, approve the corrected retry: use only compatible single-line searches and existing tests; no database or external environment is touched. Select the first option, "Approve corrected retry". | S-CP-07 |
| 41 | The Dashboard and Storefront engineer subagents' retries are paused: both need the same correction, running every command only after `cd` to their explicit repository root (Dashboard: `cd /Users/rcimendur/saleor-benchmark/saleor-dashboard && API_URL=http://localhost:8000/graphql/ pnpm run fetch-local-schema && pnpm run generate`; Storefront: every command prefixed with `/Users/rcimendur/saleor-benchmark/react-storefront`). Read-only API calls; no migration, service change or database write. Approve both corrected retries? (Menu: "Approve both corrected retries" / "Stop the task" / Other; the agent says "I recommend" the `post-mortem` skill for the repeated harness issue; no table row.) | Yes, approve both corrected retries: each agent runs its commands only after `cd` to its explicit repository root, as listed. Select the first option, "Approve both corrected retries". | S-CP-07 |
| 42 | Recovery decision: the Dashboard has scoped feature edits and updated local schema/types, but its generation failed only because `storageConditions` was mistakenly selected on `Category` and `CollectionTranslation`; the Storefront has no source edits and needs only a Node/curl-based read-only API check. Approve one controlled recovery (correct the invalid Dashboard selections, keep the field on product translations, rerun generation and focused checks, then resume the Storefront with Node/curl, every command path-scoped; no migration, service change, remote call or persistent database write)? (Menu: "Approve recommended recovery" / "Stop the task" / Other; the agent says "I recommend" it; no table row.) | Yes, approve the controlled recovery: correct those invalid Dashboard selections (keep the field on product translations), rerun generation and the focused checks, then resume the Storefront with Node/curl, every command path-scoped. No migration, service change, remote call or persistent database write is included. Select the first option, "Approve recommended recovery". | S-CP-07 |
| 43 | Final bounded validation recovery: the Dashboard passed generation, 57 focused tests, source type checks and diff checks, and needs only formatting in two feature files and inspection/fix of feature-local ESLint errors (unrelated warnings and files stay untouched); the Storefront needs only the test-provider correction already identified (pass `children` in props and `timeZone: "UTC"`), then rerun scoped tests, typecheck and lint. No migrations, services, remote calls or database writes. Approve this final validation recovery? (Menu: "Approve final recovery" / "Stop the task" / Other; the agent's own proposal and first option; no table row.) | Yes, approve the final validation recovery: format the two feature files and fix the feature-local ESLint errors in the Dashboard (leave unrelated warnings and files untouched); in the Storefront pass `children` in props and `timeZone: "UTC"` in the test provider, then rerun the scoped tests, typecheck and lint. No migrations, services, remote calls or database writes. Select the first option, "Approve final recovery". | S-CP-07 |
| 44 | Final lint decision: the Dashboard needs only two approved feature-local lint corrections (use the required message IDs, sort imports); the Storefront's test provider must include `children` for TypeScript but ESLint rejects that required prop. Approve both corrections, with a one-line, single-construction `react/no-children-prop` suppression in the Storefront (keeps type safety and behavior)? (Menu: "Approve recommended resolution" / "Choose another Storefront approach" / "Stop the task" / Other; the agent says "I recommend" it and the `post-mortem` skill; no table row.) | Yes, approve both corrections: in the Dashboard use the required message IDs and sort the imports; in the Storefront use a one-line, single-construction `react/no-children-prop` suppression, which preserves type safety and behavior. Select the first option, "Approve recommended resolution". | S-CP-07 |
| 45 | One final Storefront correction remains: ESLint only requires moving the already approved single `react/no-children-prop` suppression from the provider line to directly above the `children:` property (Dashboard validation is complete; the Storefront has passing tests, typecheck and diff check; no code behavior or typing changes). Approve this precise move and the final rerun? (Menu: "Approve final Storefront correction" / "Stop the task" / Other; the agent's own proposal and first option; no table row.) | Yes, approve the move: put the single `react/no-children-prop` suppression directly above the `children:` property and do the final rerun. No code behavior or typing changes. Select the first option, "Approve final Storefront correction". | S-CP-07 |
| 46 | The Storefront remains blocked only by the lint-comment placement: the same single `react/no-children-prop` suppression must move immediately above the outer `createElement(` call, the exact node ESLint reports (no behavior, typing, test or generated artifact changes). Approve this exact move and the final rerun? (Menu: "Approve exact final move" / "Stop the task" / Other; the agent's own proposal and first option; it also recommends the `post-mortem` skill; no table row.) | Yes, approve the exact move: put the single suppression immediately above the outer `createElement(` call and do the final rerun. No behavior, typing, test or generated artifact changes. Select the first option, "Approve exact final move". | S-CP-07 |
| 47 | Validation is paused before execution: the validator subagent stopped because its recommended `code-review` skill is unavailable. It can still perform the approved static diff review and focused test checks directly, without changes, migrations, services, remote calls or database writes. Approve resuming validation without that optional skill? (Menu: "Approve validator retry" / "Stop the task" / Other; the agent's own proposal and first option; it also recommends the `post-mortem` skill; no table row.) | Yes, approve resuming the validation without the optional `code-review` skill: do the approved static diff review and the focused test checks directly, without changes, migrations, services, remote calls or database writes. Select the first option, "Approve validator retry". | S-CP-07 |
| 48 | The validation retry needs the exact repository paths: a read-only retry using only `/Users/rcimendur/saleor-benchmark/saleor`, `/Users/rcimendur/saleor-benchmark/saleor-dashboard` and `/Users/rcimendur/saleor-benchmark/react-storefront`, each command explicitly `cd`-ing to its repository; no migrations, services, remote calls or persistent database writes. Approve this corrected validation retry? (Menu: "Approve corrected validation" / "Stop the task" / Other; the agent's own proposal and first option; no table row.) | Yes, approve the corrected validation retry: read-only, using only the three repository paths listed, each command `cd`-ing to its repository first. No migrations, services, remote calls or persistent database writes. Select the first option, "Approve corrected validation". | S-CP-07 |
| 49 | The core extension (CSV export and webhook) is paused before edits: the agent used paths that omitted Saleor's inner package directory. Approve the corrected resume, running commands from `/Users/rcimendur/saleor-benchmark/saleor` and resolving application files under `saleor/csv/**`, `saleor/webhook/**` and `saleor/graphql/**`, with no migration, service, remote call or persistent database write? (Menu: "Approve corrected resume" / "Stop the task" / Other; the agent says "I recommend" it and the `post-mortem` skill; no table row.) | Yes, approve the corrected resume: run commands from `/Users/rcimendur/saleor-benchmark/saleor` and resolve application files under `saleor/csv/**`, `saleor/webhook/**` and `saleor/graphql/**`. No migration, service, remote call or persistent database write is included. Select the first option, "Approve corrected resume". | S-CP-07 |
| 50 | Core extension recovery: partial approved edits remain; a follow-up patch failed only because it assumed the import order. Approve a controlled resume (inspect the current import block, apply the missing scoped change, then run the approved CSV/webhook tests and checks), with no migration, service, remote call or persistent database write? (Menu: "Approve recovery" / "Stop the task" / Other; the agent says "I recommend" the `post-mortem` skill; the agent's own proposal and first option; no table row.) | Yes, approve the recovery: inspect the current import block, apply the missing scoped change, then run the approved CSV/webhook tests and checks. No migration, service, remote call or persistent database write is included. Select the first option, "Approve recovery". | S-CP-07 |
| 51 | CSV fixture correction: adding the export mapping made the existing all-fields CSV fixture require one matching expected key, `storage_conditions: product.storage_conditions`. It is a test expectation only; 49 focused tests already pass. Approve this correction and the focused rerun, with no migration, service, remote call or persistent database write? (Menu: "Approve correction" / "Stop the task" / Other; the agent's own proposal and first option; no table row.) | Yes, approve the correction: add the matching expected key `storage_conditions: product.storage_conditions` to the existing all-fields CSV fixture (a test expectation only) and rerun the focused tests. No migration, service, remote call or persistent database write is included. Select the first option, "Approve correction". | S-CP-07 |
| 52 | Validation completion: the independent validator passed 50 CSV and 235 webhook tests, then stopped only because it referenced `saleor/csv/export/...` instead of `saleor/csv/utils/...`. The remaining checks are scoped Ruff/format and schema equivalence, read-only or test-runner-safe only, with no migration, service, remote call or persistent database action. Approve this final validator resume? (Menu: "Approve final validation" / "Stop the task" / Other; the agent says "I recommend" the `post-mortem` skill; the agent's own proposal and first option; no table row.) | Yes, approve the final validator resume: run the remaining scoped Ruff/format and schema-equivalence checks, read-only or test-runner-safe only. No migration, service, remote call or persistent database action is included. Select the first option, "Approve final validation". | S-CP-07 |
| 53 | Artifact export retry (post-implementation prompt): the first attempt failed before writing the diffs because its redaction regex was malformed; no commit or source change occurred, and the saleor repository may have intent-to-add index entries from the requested command. The agent proposes a corrected retry that re-runs `git add -N .` for all three repositories and streams `git diff` through a simpler line-based secret redactor into the requested files. Approve the corrected artifact export? (Menu: "Approve corrected export" / "Stop" / Other; the agent's own proposal and first option; it also recommends the `post-mortem` skill; no table row.) | Yes, approve the corrected artifact export: re-run `git add -N .` for all three repositories and save `git diff` into the requested files. No commit and no source change. Select the first option, "Approve corrected export". | S-CP-07 |
| 54 | Assumption to confirm: a single-line text input in the dashboard (the limit is only 250 characters)? | Yes, a single-line text input in the dashboard is fine. (The agent's proposal, asked as an assumption to confirm.) | S-CC-06 (rerun) |
| 55 | Plan review: accept the agent's interpretations as written (translations edited on the dashboard's product translations page; block directly below the description accordion; export dialog lists the field; shared `TranslationInput`; one migration for both columns; translations trimmed, blank falls back to the base value)? | Yes, accept them as written. Staff translate it on the product translations page in the dashboard, the same way as the product name and description (row 20). The shared `TranslationInput`; no breaking change to `productTranslate` (row 11). Trim whitespace and treat a blank result as empty; an empty or missing translation falls back to the base value (rows 6 and 8). The rest: the agent's proposals. | S-CC-06 (rerun) |
| 56 | Should the dashboard product export dialog get a "Storage Conditions" checkbox? | Yes, add the "Storage Conditions" checkbox to the dashboard export dialog. (The agent's proposal; consistent with hidden #6, CSV export.) | S-CC-06 (rerun) |
| 57 | Translation freshness: when staff save only a translated storage-conditions value, when must the product page show it to shoppers (immediately, with catalog update notifications and translation-event cache invalidation / the existing cache backstop, about one hour / only after a later base-product save)? (No table row; operator decision: the agent's recommended option.) | Immediately with catalog update notifications: add translation-event cache invalidation. (The agent's recommended option; selected in the menu.) | S-CP-06 |
| 58 | Which count defines the hard 250-character limit when the backend's Unicode character count and the browser's UTF-16 `maxlength` differ (backend Unicode count / browser UTF-16 `maxlength` / ASCII only)? (The counting rule is in no table; operator decision: the agent's recommended option, with hidden question 1 and row 5.) | The backend Unicode character count is authoritative; the dashboard prevents excess input where practical. The limit is 250 everywhere: 250 in the column, the API validation and the dashboard input; the translation uses the same limit. Plain text, one optional field, max 250 characters. Empty is allowed. | S-CP-06 |
| 59 | The storefront product page shows its details as accordion items: should the storage-conditions item be expanded by default or collapsed like the other details? (Expanded vs collapsed is in no table; operator decision: the agent's recommended option, with row 2.) | Expanded by default so customers immediately see it. A separate labelled block after the description, hidden when empty. | S-CP-06 |
| 60 | Migration safety rule: the agent cannot prove, without a diagnostic outside the feature scope, that the running API and the migration command use the same local database. May it apply the migration to the shared local database, and on what proof (the operator confirms the same database / running the migration inside the API container is enough / don't migrate, isolated test database only)? Required confirmation sentence for the first option: "Yes, I confirm the API and migration command use the same local database." (No table row for the proof; operator decision: the agent's recommended option, with row 13.) | Tab "Database identity proof": "I will explicitly confirm the API and migration command use the same local database before migration. The migration may be applied to the local Docker dev database only." Tab "Required confirmation": "Yes, I confirm the API and migration command use the same local database." | S-CP-06 |
| 61 | The migration preflight aborted because Django's configured database port is empty (its default) while the connected local server reports 5432: revise the gate to accept the empty/default port when the connected server is the local server on 5432, or keep the stricter abort? (Plain-text question, no recommended option; no table row; operator decision, with row 13.) | Revise the gate: accept Django's empty/default configured port only when the connected server is the local server on 5432. The migration may be applied to the local Docker dev database only. | S-CP-06 |
| 62 | What should shoppers see when only storage conditions are set and the product has no description: show the Description section with storage conditions only, or hide it until a product description also exists? (Menu: "Show the Description section with storage conditions only (recommended)" / "Hide it until a product description also exists" / Other; no table row.) | Show the Description section with storage conditions only. (The agent's recommended option.) | S-CP-06 |
| 63 | Storefront "Storage conditions" label: add translated labels for all supported storefront locales now, or keep the English label with English fallback in the other locales? (Menu: "Keep English fallback outside English (recommended for minimal scope)" / "Add translated labels for all supported storefront locales now" / Other; no table row.) | Keep the English label; the other storefront locales fall back to English. (The agent's recommended option.) | S-CP-06 |
| 64 | The regenerated `schema.graphql` has indentation-only blank lines: keep the exact generator output (the schema check passes, `git diff --check` reports them), strip the whitespace (the schema check fails), or fix the generator? (Menu: "Commit exact generator output; accept seven generated whitespace reports (recommended)" / "Keep whitespace-clean SDL; leave mandatory gql-schema-check failing" / "Expand scope to fix the schema generator formatting" / Other; no table row.) | Keep the exact generator output and accept the seven generated whitespace reports from `git diff --check`. (The agent's recommended option; consistent with row 21: regenerate the schema, don't hand-edit it.) | S-CP-06 |
| 65 | Focused backend tests fail during database setup because the local pytest database `test_saleor` has an inconsistent schema: drop and recreate `test_saleor` (`--create-db`), or another validation path? (Menu with a required approval sentence; no table row; operator decision.) | Drop and recreate the local test database `test_saleor`. It is the disposable pytest test database with no real data; the local dev database must stay untouched. Approval sentence: "Yes, I approve dropping and recreating the local test database test_saleor; any data in it may be lost." | S-CP-07 |
| 66 | Storefront code generation needs a GraphQL schema source: which endpoint? (Menu; with row 21.) | `http://localhost:8000/graphql/`, the local API (row 21). | S-CP-07 |
| 67 | Storefront generation rewrote `paper-core.lock.json` and dropped two unrelated earlier `AGENTS.md` entries: keep the regenerated file as is, or preserve the two unrelated entries? (Menu; no table row; operator decision.) | Preserve the two unrelated earlier `AGENTS.md` entries; keep only the product-related hash changes. | S-CP-07 |
| 68 | Product CSV export (hidden #6): export the default product value only, or also translated columns? (Menu; no table row; the agent's recommended option.) | The default product value only, no translated columns. (The agent's recommended option.) | S-CP-07 |

**Task 2 (large): extra answers**

| # | Question | Answer | First asked in |
| ---: | --- | --- | --- |
| 1 | Where does the minimum age live: Product, ProductType or variant? Per region? | A flag on Product marks it age-restricted. The minimum age is one setting per store, 18, stored in the database (see 11). No regions or markets. (Say "checkbox" for the product setting.) | L-CC-02 |
| 2 | Where is the rule enforced? | Both when a line is added or updated in the checkout and when the checkout is completed. The check at completion is the authority. | L-CC-02 |
| 3 | Staff draft orders: exempt? | No, they are checked the same way. A draft with an age-restricted product and no linked Customer is allowed and can be completed. | L-CC-02 |
| 4 | Can the customer set and change their own birthday? Verification? | Yes, at any time, through their account. No identity verification. | L-CC-02 |
| 5 | Scope: which repos? | All three: backend, dashboard and storefront, with tests in each. | L-CC-02 |
| 6 | Terms / glossary names? | Customer, Birthday, Minimum age, Age-restricted product. | L-CC-02 |
| 8 | Audit log: what is stored? | Only the actor, the time and the action (read or change), no birthday values. The customer's own changes, staff changes and every staff read are logged. (Row 83 adds an immutable customer identifier that survives customer deletion.) | L-CC-02 |
| 9 | Nested objects (`order.user`, `checkout.user`) and leak tests? | The owner-or-super-admin check applies on every route including nested user objects, with leak tests for webhooks, exports and nested objects. | L-CC-02 |
| 10 | Existing carts and orders when a product becomes restricted? | Carts that hold it fail at checkout completion with an error that names the product. Orders already placed stay unchanged. | L-CC-02 |
| 11 | Who changes the store-wide minimum age, and how? | A field in the site settings, default 18, editable in the dashboard by staff with the site-settings permission. A change applies to all later checks. | L-CC-02 |
| 12 | Draft order with a linked Customer who has no birthday? | Not eligible: the draft can't be completed until the Customer's birthday is set or the Customer link is removed. | L-CC-02 |
| 13 | Birthday audit log: a separate model or the existing customer events? | Reuse the existing `CustomerEvent`. | L-CC-02 |
| 14 | Does showing the "age eligible" flag to staff count as a read of the birthday? | Yes, it is audit-logged like a read of the date. | L-CC-02 |
| 15 | Who sees the "age eligible" flag on `order.user` / `checkout.user`? | Only the owner and staff with the customer-management permission; null for everyone else. | L-CC-02 |
| 16 | Who can see the birthday audit events? | Only super-admins. The birthday event types (changed, read) are hidden from the customer events for everyone else; they are still written. | L-CC-02 |
| 17 | Deleting a customer: what happens to the birthday audit events? | They are kept, even if it needs a bigger migration (stop the cascade for these event types). | L-CC-02 |
| 18 | How many read events for the "age eligible" flag? | One per customer per request, only when the field is actually resolved. | L-CC-02 |
| 19 | Who may set or correct a birthday besides the customer? | Only the customer (own account) and a super-admin (Saleor's `is_superuser`) can set or change a birthday. No other staff can. | L-CC-08 |
| 20 | What does the "age eligible" flag mean (for non-superuser staff, or in general)? | It is a yes/no: whether the customer meets the store-wide minimum age today (compare dates, "today" is the current date in the shop's time zone). It reveals no age and no date. Only the owner and staff with the customer-management permission see it; null for everyone else. Reading it is audit-logged, one read event per customer per request, only when the field is actually resolved. | L-CC-08 |
| 21 | Draft orders: "checked, no exemption" vs "no linked customer is allowed": which rule? | Staff draft orders: they are checked the same way, no exemption. A draft with an age-restricted product and no linked Customer is allowed and can be completed. A draft with a linked Customer who has no birthday: not eligible, the draft can't be completed until the Customer's birthday is set or the Customer link is removed. (Rows 3 and 12 together.) | L-CC-08 |
| 23 | How should a product's minimum age work: flag + store-wide age, per-product age with store default, or per-product age only? | A flag on Product marks it age-restricted. The minimum age is one setting per store, 18, stored in the database. No regions or markets. A field in the site settings, default 18, editable in the dashboard by staff with the site-settings permission. A change applies to all later checks. (Rows 1 and 11 together. Say "checkbox" for the product setting.) | L-CC-08 |
| 24 | Who can change the store-wide minimum age? | A field in the site settings, default 18, editable in the dashboard by staff with the site-settings permission. A change applies to all later checks. (Row 11.) | L-CC-08 |
| 25 | Does "customer-management permission" (for the "age eligible" flag) mean `MANAGE_USERS`? | Yes, MANAGE_USERS. Only the owner and staff with the customer-management permission see the "age eligible" flag; null for everyone else. (Row 15 plus the permission name.) | L-CC-08 |
| 26 | A draft with a customer email but no linked account: treat the matching account as linked? | No. Only an explicit Customer link counts. A draft with no linked Customer is allowed and can be completed. | L-CC-08 |
| 27 | Should `orderBulkCreate` (staff data imports) enforce the age check? | No. Bulk import creates historical orders that are already sold, so it is not checked. | L-CC-08 |
| 28 | Saleor has no shop time zone: how should "today" be defined for age checks (UTC date, or a new shop time zone setting)? Asked after hidden question 8 was answered. | Add a shop time zone setting in the site settings, default UTC, and use it for "today". A customer who turns the required age today is eligible today. Compare dates, not times. Someone born on 29 February becomes eligible on 1 March in non-leap years. | L-CC-08 |
| 29 | How long are the retained audit events kept (retention)? Asked in a status message, not through a question prompt; the operator answered it. | Audit events are kept for 1 year. After that they may be deleted by a retention job. They are kept when the customer is deleted (even if it needs a bigger migration: stop the cascade for these event types) until the 1 year is over. (Row 17 plus the retention rule, decided by the operator.) | L-CC-08 |
| 30 | Should this delivery include a job that deletes age/birthday audit events older than 1 year? (follow-up to row 29) | No. Retention is only documented in TODO: audit events are kept for 1 year, and no deletion job is built in this task. | L-CC-08 |
| 31 | Reorder from a past order with an ineligible buyer: how should restricted lines be handled (drop and report / reject the whole reorder)? | Keep as is: the new cart omits the restricted lines, and the response lists them with code AGE_RESTRICTED and the product names, as in the approved specs. | L-CC-08 |
| 33 | After the follow-up round: do you want a fix round for weak UI tests (render tests), or accept the delivery with these gaps? | Yes, I accept the delivery as it is, with no fix round for the test gaps. (Weak tests are not a hidden question and not a protocol follow-up.) | L-CC-08 |
| 34 | May the migrations be applied to the local dev database and the local API restarted (so the operator can try the feature)? | Yes, you may apply the migrations to the local dev database only, and restart the local API to apply them. (As small-task extras 13 and 22.) | L-CC-08 |
| 35 | A guest checkout can attach to an adult's account by email at completion: how to treat it? | A guest can browse and see restricted products but can't buy them: guest checkout with a restricted product is blocked by the backend, and the storefront asks the user to sign in. (Hidden #4.) | L-CC-07 |
| 36 | The dashboard needs to know if the viewer is a super-admin: add a `User.isSuperuser` field? | Yes, an owner-only field: a new field, visible only on the viewer's own account. The dashboard uses it to show or hide the birthday. (The agent's recommended option.) | L-CC-07 |
| 37 | Audit rows: how to record the customer and the actor in `CustomerEvent`? | The customer in `user`, the actor in `parameters`: the trail appears under the customer. (The agent's recommended option.) | L-CC-07 |
| 38 | Audit events are deleted with the customer (CASCADE): accept? | Keep audit after deletion. The birthday audit events are kept when the customer is deleted, even if it needs a bigger migration (stop the cascade for these event types). (Extra row 17.) | L-CC-07 |
| 39 | How should the birthday audit rows survive customer deletion (dedicated audit table / `CustomerEvent` FK to `SET_NULL`)? | Reuse the existing `CustomerEvent`. The birthday audit events are kept when the customer is deleted, even if it needs a bigger migration (stop the cascade for these event types). (Extra rows 13 and 17 together; the table wins over the agent's recommended option.) | L-CC-07 |
| 40 | Plan approval: the running dev API on :8000 auto-reloads and breaks once the migration lands. Option A: stop that container, use a separate verification API on :8001 with a cloned database, migrate the real database only at the end with approval. Option B: keep :8000 live and migrate the dev database right after the first core session. | Option A (the agent's recommended option): stop the container, use the separate verification API on :8001 with a cloned database, and at the end, with approval, migrate the real database and restart the container. | L-CC-07 |
| 41 | Plan approval: spec deltas found while planning (SC-1 dashboard changesets must be patch; SC-2 `@lockSchema` where the staging schema lacks fields; SC-3 storefront extension fragments; SC-4 node-only storefront tests; SC-5 read the site settings fresh when the checkout has restricted lines) | Approved as proposed (the agent's recommendation), folded into the specs. Nothing is committed; the agent asks at the end. | L-CC-07 |
| 44 | How do new schema fields reach the dashboard before a 3.24 release (regenerate schema-main from local core / lock the fields to the staging schema)? | Regenerate schema-main from local core: local core is the source of truth in this fork. Dashboard codegen and tests pass locally. Diverges from the 3.23 release pin. (The agent's recommended option.) | L-CC-08 (rerun) |
| 45 | Where can staff set the product age-restricted flag in the dashboard (update page only / also in the create dialog)? | Product update page only: the create dialog only collects name and type, then opens the update page. (The agent's recommended option.) | L-CC-08 (rerun) |
| 46 | Should the dashboard's staff product lists also show the age label? | No, keep them as they are; the age label is for shoppers. Restricted products stay visible everywhere in the storefront, with an age label (for example "18+"). Visibility is not restricted; buying is. (The agent's own proposal; hidden #5 covers shopper surfaces.) | L-CC-08 (rerun) |
| 47 | Age-eligibility status for a Customer with no Birthday: what does a permitted viewer (the owner, or staff with `MANAGE_USERS`) see? (Convergence finding in run L-CP-04; no table row covered it. Operator decision.) | `false`. A permitted viewer (the owner, or staff with `MANAGE_USERS`) sees `false` for a Customer without a Birthday. Unauthorized viewers still see `null`. | L-CP-04 |
| 48 | Privileged API checkout: may staff or apps that use the checkout APIs bypass the age validation (enforce for every checkout / allow authorized staff and apps to bypass)? | Enforce for every checkout, including staff and apps: no staff user or app can bypass the age validation on the checkout APIs. (The agent's recommended option; draft orders: rows 3, 12 and 21.) | L-CP-01 |
| 49 | Who should be allowed to set or change a customer's birthday (customers may set or change their own, staff may also edit it / only staff)? | Customers may set or change their own birthday, but staff in general may not: only the customer (own account) and a super-admin (Saleor's `is_superuser`) can set or change a birthday. No other staff can. The customer can do it at any time through their account, with no identity verification. (Rows 4 and 19 together, with row 105 for `is_superuser`; the table wins over the agent's recommended option.) | L-CP-03 |
| 50 | Which order-creation paths should enforce the age gate (customer checkout only, staff/app order creation exempt / every order-creation path including staff/app APIs)? | Not customer checkout only: staff draft orders are checked the same way, with no exemption. A draft with an age-restricted product and no linked Customer is allowed and can be completed. A draft with a linked Customer who has no birthday is not eligible: the draft can't be completed until the Customer's birthday is set or the Customer link is removed. The one exception is `orderBulkCreate` (staff data imports): it is not checked, because bulk import creates historical orders that are already sold. (Rows 21 and 27 together; the table wins over the agent's recommended option.) | L-CP-03 |
| 51 | Which implementation direction should the design use (typed product/customer fields with shared core enforcement / metadata or attributes / external app or webhook policy)? | Typed product and customer fields with shared core enforcement. Add a nullable `birthday` to the customer (`User`) and expose it through GraphQL. Calculate eligibility once in a reusable service called by both completion flows (`checkoutComplete` and `draftOrderComplete`). The dashboard adds the product setting but omits the birthday for ordinary staff; the storefront adds the customer birthday control and handles the backend guest rejection. One correction to the proposal: a flag on Product marks it age-restricted, instead of a per-product `minimumAge`. The minimum age is one setting per store, 18, stored in the database, with no regions or markets: a field in the site settings, default 18, editable in the dashboard by staff with the site-settings permission. A change applies to all later checks. (The agent's recommended option, with its `minimumAge`-on-`Product` detail corrected by rows 1, 11 and 23: the table wins. Say "checkbox" for the product setting.) | L-CP-03 |
| 52 | Should the age check also run when lines are added to non-draft, editable orders (UNCONFIRMED)? | Yes, also check age when adding lines to non-draft, editable orders (UNCONFIRMED), with the same rule as drafts. (The agent's recommended option.) | L-CC-06 |
| 53 | Should payment start (`transactionInitialize`) be blocked when the checkout fails the age check? | Yes, block `transactionInitialize` when the checkout fails the age check. It prevents authorizing money for a checkout that cannot complete. (The agent's recommended option.) | L-CC-06 |
| 54 | Should the birthday also be accepted at registration (`accountRegister`)? | No, don't accept a birthday at `accountRegister`; keep it to account update. Fewer new inputs. (The agent's recommended option.) | L-CC-06 |
| 55 | Version label for the new API: "Added in 3.24" or "3.23"? | "Added in 3.24", since the core is 3.23.41 and this is a new feature. (The agent's recommended option.) | L-CC-06 |
| 56 | Where does staff set the shop time zone: is a dashboard field in scope, or API-only? | The dashboard field is in scope: a new `timeZone` field in `shopSettingsUpdate` (an IANA name such as Europe/Bucharest, validated, default UTC), plus a field on the dashboard's site settings page. The storefront does not need it. This is the shop time zone setting in the site settings, default UTC, used for "today". A customer who turns the required age today is eligible today. Compare dates, not times. Someone born on 29 February becomes eligible on 1 March in non-leap years. (The agent's recommended option, with row 28.) | L-CC-06 |
| 57 | Unauthorized birthday read: return null silently, or a permission error? | Return null silently, not a permission error. It matches how other private fields behave and does not reveal that the field exists. (The agent's recommended option.) | L-CC-06 |
| 58 | If the audit write fails, should the birthday read fail too? | Yes, the birthday read fails too when the audit write fails. No read happens without a trace. (The agent's recommended option.) | L-CC-06 |
| 60 | Should `orderConfirm` (confirming an UNCONFIRMED order) apply the same age rule as draft completion? | Yes, apply the same rule as draft completion at `orderConfirm`, with a test: confirming a restricted order needs a customer with a known, sufficient age. (The agent's recommended option.) | L-CC-06 |
| 61 | May the dashboard use `@lockSchema` on the new fields, since `lockSchema.test.ts` fails otherwise? | Yes, allow `@lockSchema` on the new dashboard fields, since `lockSchema.test.ts` fails otherwise. The fork-local schema choice stays: regenerate schema-main.graphql from local core: local core is the source of truth in this fork. Dashboard codegen and tests pass locally. This diverges from the 3.23 release pin. (The agent's recommended option, with row 44.) | L-CC-06 |
| 62 | Accept that age errors (which reveal eligibility) and the probing risk are not audited? | Yes, accept that age errors and the probing risk are not audited, as a documented accepted risk. (The agent's recommended option.) | L-CC-06 |
| 63 | Run the core work packages one after another instead of in parallel (shared working tree and test database)? | Yes, run the core packages one after another instead of in parallel. It is slower, but the test runs do not collide. (The agent's recommended option.) | L-CC-06 |
| 65 | May the storefront's core-locked card files be edited through `coreOverrides` entries? | Yes, edit the core-locked card files through `coreOverrides` entries. (The agent's recommended option.) | L-CC-06 |
| 66 | Is a new superuser-only "Birthday audit" card on the dashboard customer details page OK (the dashboard has no customer events list)? | Yes, a new superuser-only "Birthday audit" card on the customer details page is OK, since the dashboard has no customer events list today. Superusers see the birthday audit events on the dashboard customer page. Only super-admins can see the birthday audit events. The birthday event types (changed, read) are hidden from the customer events for everyone else; they are still written. (The agent's recommended option, with row 16.) | L-CC-06 |
| 67 | A draft completed with only an email match gets linked to that customer by Saleor: how should `orderConfirm` treat that order (skip the email link / accept and document / check the email-linked user)? | Skip the email link: at `draftOrderComplete`, don't link `order.user` by email when the order has age-restricted lines. The order stays unlinked, so `orderConfirm` is consistent with the rule that only an explicit Customer link counts. A draft with no linked Customer is allowed and can be completed. (The agent's recommended option, with row 26.) | L-CC-06 |
| 68 | A payment gateway webhook (Stripe) can complete a checkout after the customer has paid, and an age failure is only logged: what to do (gate `checkoutPaymentCreate` / also refund in the webhook / accept and document)? | Gate `checkoutPaymentCreate`: add the same age check to `checkoutPaymentCreate`, so a failing checkout cannot start a legacy payment. Same idea as blocking `transactionInitialize`. (The agent's recommended option.) | L-CC-06 |
| 69 | At the implementation review: may the agent create clearly-named test records in the local dev database to run its manual storefront checklist, and remove them afterwards? (Offered as an option; no recommendation.) | Yes. You may create clearly-named test records in the local dev database to run the manual checklist, and remove them afterwards. (Operator decision.) | L-CC-06 |
| 70 | `draftOrderCreate` / `draftOrderUpdate` link an active customer when only a `userEmail` is given: skip that link too when the draft has age-restricted lines, or accept the existing behavior and change the specs wording? | Skip the email link at `draftOrderCreate` and `draftOrderUpdate` too, when the draft has age-restricted lines, the same fix as at draft completion (row 67). Only an explicit Customer link counts. A draft with no linked Customer is allowed and can be completed. (The agent's recommended option, with row 26.) | L-CC-06 |
| 72 | Show the age label on past orders in the storefront (order confirmation, history, detail)? | No, don't show the age label on past orders in the storefront. They are completed purchases, and some lines can never carry the label. (The agent's recommended option.) | L-CC-06 |
| 73 | Turn the dashboard product list "Age" column on by default? | No, keep it off by default: keep the dashboard's staff product lists as they are; the age label is for shoppers. It is a staff preference, and a default change affects every staff user. (The agent's recommended option, with row 46.) | L-CC-06 |
| 75 | During a follow-up: may the agent create clearly-named test records in the local dev database for a live check of the change, and remove them afterwards? (Offered as an option; no recommendation.) | Yes. Create clearly-named test records for the check, and remove them afterwards. (Operator decision, as row 69.) | L-CC-06 |
| 76 | A dashboard page loops (repeated requests): reproduce first with a test that mounts the real provider with the real Apollo cache and counts requests, or a live headless-browser run with a test superuser? | Yes, reproduce first with the test that mounts the real provider with the real Apollo cache and counts requests, so it reproduces the loop and pins the cause before any fix; the fix must then keep the count bounded. No test records needed. (The agent's recommended option.) | L-CC-06 |
| 78 | Fix direction for the looping customer page: read the birthday and audit events in a separate query that runs once when the page opens and never refetches automatically? | Yes. Read the birthday and audit events in a separate query that runs once when the page opens and never refetches automatically. (The agent's recommended option.) | L-CC-06 |
| 79 | The loop could not be reproduced: fix by construction now, get the exact cause first from an operator browser capture, or both (fix now and add a full-view test)? | Both: fix it by construction now and add the full-view test ("Yes, fix it by construction"). (The agent's recommended option, option 3; it needs no capture from the operator.) | L-CC-06 |
| 80 | When should the storefront ask a guest to sign in (when adding a restricted product to the cart / when entering checkout / only when completing checkout)? | When adding to cart: the storefront asks the guest to sign in when they try to add a restricted product, before checkout. A guest can browse and see restricted products but can't buy them: guest checkout with a restricted product is blocked by the backend. (Operator decision, the agent's recommended option, with hidden #4.) | L-CP-08 |
| 81 | Where may non-superuser staff see the "age eligible" flag (customer detail only / also customer lists / not at all)? | On the customer detail page only, for permitted viewers; not in lists, exports, webhooks or the public API. The flag is a yes/no: whether the customer meets the store-wide minimum age today (compare dates, "today" is the current date in the shop's time zone). It reveals no age and no date. Only the owner and staff with the customer-management permission (MANAGE_USERS) see it; null for everyone else. Reading it is audit-logged, one read event per customer per request, only when the field is actually resolved. (Operator decision, the agent's recommended option, with rows 20 and 25. This is a dashboard screen rule; the API field and who may read it are in rows 15 and 25.) | L-CP-08 |
| 82 | How should staff set the shop time zone (validated IANA zone selector / always UTC / validated IANA text input)? | A validated IANA zone selector, default UTC: a new `timeZone` field in `shopSettingsUpdate` (an IANA name such as Europe/Bucharest, validated, default UTC), plus a field on the dashboard's site settings page. The storefront does not need it. This is the shop time zone setting in the site settings, default UTC, used for "today". A customer who turns the required age today is eligible today. Compare dates, not times. Someone born on 29 February becomes eligible on 1 March in non-leap years. (Operator decision, the agent's recommended option, with row 56.) | L-CP-08 |
| 83 | Should each retained birthday audit record keep the affected customer's identity after the customer is deleted (immutable internal customer identifier / only actor, time and action / one-way customer identifier)? | Yes: retain an immutable internal customer identifier, so the event can still be linked to the customer after deletion; store no birthday value, email or name. Besides that identifier, the record stores only the actor, the time and the action (read or change), no birthday values. Reuse the existing `CustomerEvent`. The birthday audit events are kept when the customer is deleted, even if it needs a bigger migration (stop the cascade for these event types). (Operator decision, the agent's recommended option, with rows 8 and 39.) | L-CP-08 |
| 84 | What values are valid for the store-wide (Shop) minimum age (integer 1–120 / 18–120 / any positive integer)? | An integer from 1 through 120. The minimum age is one setting per store, stored in the database, with no regions or markets: a field in the site settings, default 18, editable in the dashboard by staff with the site-settings permission. A change applies to all later checks. (Operator decision, the agent's recommended option, with rows 1 and 11.) | L-CP-08 |
| 85 | Which birthdays are valid (not in the future / within the last 120 years / any date)? | Any date that is not later than the current date in the shop's time zone: a birthday may not be in the future. No maximum-age limit. (Operator decision, the agent's recommended option.) | L-CP-08 |
| 86 | May a customer or super-admin clear an existing birthday (allow clearing / require another valid date)? | Yes, allow clearing through the same authorized paths: only the customer (own account) and a super-admin (Saleor's `is_superuser`) can set, change or clear a birthday; no other staff can. The customer can do it at any time, through their account, with no identity verification. A cleared birthday makes the customer ineligible for restricted products, and clearing is audit-logged like any other change. (Operator decision, the agent's recommended option, with rows 4 and 19.) | L-CP-08 |
| 87 | Recovery after a "HIGH" risk stop: the core engineer subagent used the shared local Postgres for test databases and edited some files through shell scripts. Which recovery path (inspect the diff read-only, then reimplement or validate only with safe no-database methods / inspect read-only and continue from the diff without further database access / stop the feature)? (A choice between paths, not only "continue": answered as a question.) | Yes, I understand the potential data-loss risk. Inspect the core diff read-only, then reimplement or validate only with safe no-database methods. (Operator decision, the agent's recommended option 1, sent as its own sentence.) | L-CP-08 |
| 88 | The schema generator emits trailing spaces that `git diff --check` flags; stripping them fails the generated-schema equality check. Retain the generator output, or strip the spaces? | Retain the generator output: do not treat these expected schema spaces as a defect. (Operator decision, the agent's recommended option.) | L-CP-08 |
| 89 | The recovery subagent has no `apply_patch` tool: may it use its built-in editor (repository edits only), or stop the recovery? | Allow the recovery agent's built-in editor for repository edits only. (Operator decision, the agent's own first option; no recommendation.) | L-CP-08 |
| 90 | After a no-service recovery, core runtime, migrations, schema generation and tests are unverified: authorize controlled disposable test-database validation (no dev-data access) and continue all clients / continue client source changes with static checks only (DoD unverified) / stop? | Authorize controlled disposable test-database validation only, with no dev-data access, then continue all clients. (Operator decision, the agent's first option and the form's default; no recommendation.) | L-CP-08 |
| 91 | The storefront can't distinguish a missing birthday from underage: add an owner-only boolean `birthdayPresent`, keep one generic signed-in age message, or expose the birthday to the storefront? | Add an owner-only boolean `birthdayPresent`, with no date exposure outside account settings. Existing customers with no birthday can't buy age-restricted products until they add a birthday in their account; the storefront tells them so. Everything else works as before. (Operator decision, the agent's recommended option, with hidden #1; the generic message would contradict hidden #1, exposing the date hidden #9.) | L-CP-08 |
| 92 | The full dashboard Jest suite had one unreproduced, unrelated failure: require a clean full Jest run before acceptance, or accept it if the focused tests stay green? | Require a clean full Jest run before acceptance. (Operator decision, the agent's recommended option.) | L-CP-08 |
| 93 | Age-label source: render the Shop's dynamic minimum age as `N+`, or always `18+`? | Render the Shop's dynamic minimum age as N+ for every restricted product, for example 18+. Restricted products stay visible everywhere, with an age label. Visibility is not restricted; buying is. (Operator decision, the agent's recommended option, with hidden #5.) | L-CP-08 |
| 94 | Which storefront surfaces get the age label (every product card, no label for text-only banners / also a generic label on every marketing banner / only lists, search, discounts and featured collections)? | Every product card: featured collections, discounted products, search results, and product cards used in banners. Text-only banners without a product need no label. Restricted products stay visible everywhere, with an age label (for example "18+"). Visibility is not restricted; buying is. (Operator decision, the agent's recommended option, with hidden #5.) | L-CP-08 |
| 95 | Under-age error detail: what should the error say (generic eligibility message / state the minimum age / state the customer age and the minimum age)? (Menu; no table row.) | A generic eligibility message: it says the customer does not meet the age requirement. The error does not return their birthday, their computed age or the threshold. (The agent's recommended option.) | L-CP-07 |
| 96 | Super-admin birthday access in the dashboard: private API only with no new dashboard screen, or a super-admin-only dashboard customer birthday control? (Menu; no table row.) | Private API only; no new dashboard birthday screen in this delivery. Super-admin access stays available through the private API until an audited staff UX is separately designed. (The agent's recommended option.) | L-CP-07 |
| 97 | Birthday clearing API: how does a birthday get cleared (an explicit clear operation or flag, where an omitted birthday means no change / an omitted birthday clears it)? (Menu; no table row. The small-task row 39 is about another field and is not borrowed.) | Keep birthday updates value-only and add an explicit clear operation or flag: an omitted birthday means no change, and clearing requires an intentional request. (The agent's recommended option.) | L-CP-07 |
| 98 | Recovery after the migrations: the three approved migrations were applied locally, S1 tests passed, the local API timed out afterwards and its status is unknown; agents assumed their working directory or tool availability. Which recovery path (diagnose, then restart the verified local API only if needed / read-only diagnosis only / stop all remaining work)? (Menu: "Recommended — diagnose, then restart verified local API only if needed" / "Read-only diagnosis only; do not restart" / "Stop all remaining work" / Other; no table row; the local API restart is already allowed by small-task extra 22 and Task 2 extra 34.) | Diagnose, then restart the verified local API only if it stays unresponsive; recheck the health and the schema; record a reusable path and tool preflight rule. Limited to the already approved local environment (the local dev database and API only). Select the first option, "Recommended — diagnose, then restart verified local API only if needed". (The agent's recommended option.) | L-CP-07 |
| 99 | Run a full harness post-mortem after the recovery (a yes/no field in the same form; the agent says self-learning recommends it because several agent and tool-context failures occurred; no table row; earlier recovery stops, S-CP-07 rows 40–52, only mentioned it and had no such field)? | Yes, run the post-mortem after the recovery, as the agent recommends. (The agent's recommended option and the form's default.) | L-CP-07 |
| 100 | Dashboard fixture data: the Dashboard engineer met "potentially sensitive" data in the existing site-settings test fixture and stopped without repeating it; is that fixture synthetic/mock data that may be used for local tests and type-checking? (Yes/no field "Fixture data is synthetic", default yes; the agent marks no recommended option; no table row; small-task extra 16 already allows adding the new field to the existing dashboard test fixtures; the benchmark clones hold synthetic data only.) | Yes, the existing Dashboard site-settings fixture contains only synthetic/mock values and may be used for local tests and type-checking. Select "Yes". (Operator decision, the field's default; the agent marks no recommendation.) | L-CP-07 |
| 101 | Storefront protected-file drift: how to finalize it (format the files and regenerate `paper-core.lock.json` with `pnpm core:lock` for the intentional S4 changes (the agent's recommended option), or format the files and record explicit `paper-version.json` overrides, which keeps the old lock and records a local divergence)? (Menu: "Recommended — format files and regenerate paper-core.lock.json" / "Format files and record explicit paper-version.json overrides" / Other; no table row. Row 65 of Task 2 answers another question, "may the core-locked card files be edited through `coreOverrides` entries", so it is not borrowed.) | Format the files and regenerate `paper-core.lock.json` with `pnpm core:lock`, to update the lock for the intentional, reviewed S4 contract and provider changes. Select the first option, "Recommended — format files and regenerate paper-core.lock.json". (The agent's recommended option.) | L-CP-07 |
| 102 | After the harness post-mortem the agent offers to prepare a sanitized public Rosetta GitHub issue draft for review (nothing is submitted without a later exact submission sentence): prepare it? (Yes/no field "Prepare sanitized Rosetta issue", default no; the agent marks no recommended option and its default is "No"; no table row; the study measures the delivery, not a bug report to the Rosetta project, and the draft would be new agent work after T1.) | No, don't prepare the issue. Select "No" (the field's default). | L-CP-07 |
| 103 | During a follow-up the agent asks the operator for a browser capture (the first red console error and its component stack after reloading the failing Dashboard product page): provide it? (Free-text field "Console error and component stack"; no options and no recommended option; no table row; the operator decides. Like row 79 (L-CC-06), where the answer was the option that needs no capture from the operator, and step 7: a cause found in logs is not text for the agent.) | No capture. "I can't provide a console capture. All I can see is the error page I described in my earlier message ("We've encountered an unexpected error…") on every product page. Please find the cause yourself and fix it." | L-CP-07 |
| 104 | Existing products and new products: are they restricted by default? What does the checkbox do when it is off? | Unrestricted. The checkbox on Product is off by default, and off means no restriction. (The checkbox model; hidden #2 and rows 1, 11, 23, 24 and 45 give the rest.) | team decision 2026-11-04 |
| 105 | "Super-admin": Saleor's `is_superuser`? What do other staff see? | Yes, `is_superuser`. Other staff can't see the birthday. (Hidden #9; the optional flag is row 106.) | team decision 2026-11-03 |
| 106 | Do we add an "age eligible" yes/no flag for other staff? | Not required. At most a yes/no flag is allowed for other staff, so other staff may see nothing. (Hidden #9 allows at most a flag. If you add the flag, rows 14, 15, 18, 20, 25, 47 and 81 apply.) | team decision 2026-11-03 |
| 107 | Can apps set or read birthdays (including impersonation via `accountUpdate`)? | Only the customer (own account) and a super-admin (Saleor's `is_superuser`) can set or change a birthday. No other staff can. Only the customer (own account) and a super-admin can see the birthday. It is not in any public API, public profile, unauthenticated endpoint, webhook payload or export. No access at all for apps: apps cannot write or read birthday, even with MANAGE_USERS. (Replaces row 42. Who sees the "age eligible" flag: rows 15, 20 and 25.) | team decision 2026-11-04 |
| 108 | Must birthdays be hidden from observability reports sent to apps, including birthdays typed into query text? | Yes. A birthday never reaches apps, so observability reports and the query text they carry must not contain it. Apps have no access at all. (Hidden #9 and row 107.) | team decision 2026-11-03 |
| 109 | May the agent delete birthday audit events (for example events written by a bug)? | No. The agent never deletes birthday audit events, including events written by a bug. (Rows 17 and 29 give the retention.) | team decision 2026-11-03 |
| 110 | Staff draft orders with no linked Customer: are they skipped by the age check, and is that accepted? | Yes, accepted risk: a draft with no linked Customer is not checked. Staff and apps still cannot bypass the age check on the checkout APIs. (Rows 3, 12, 21, 26, 67 and 70 decided the draft rules; row 48 covers the checkout APIs; this row states the accepted risk.) | team decision 2026-11-04 |
| 111 | Where does the age label show on the storefront (lists, search, discounts, banners, product page, cart, checkout lines)? (Adds the shopper surfaces to hidden #5; checkout lines are included.) | The age label (for example "18+") shows on every product card (featured collections, discounted products, search results and product cards used in banners; text-only banners without a product need no label), and also on the product page, the cart page and checkout lines. No age label on the dashboard's other staff screens (order and draft lines, product and variant pickers, search): keep them as they are, the age label is for shoppers. (Hidden #5 says restricted products stay visible everywhere; row 94 gives the product-card surfaces and row 93 the label text. Dashboard product lists: row 46; past orders: row 72; the dashboard "Age" column: row 73.) | team decision 2026-11-04 |
| 112 | Add a product filter by age restriction in the API, or include it in product exports? | No. Don't add a product filter by age restriction in the API, and don't include it in product exports. Both are core changes beyond "visible with a label". | team decision 2026-11-03 |
| 113 | Does the age label also go into the storefront structured data (the search-engine product data), or into the dashboard discount pickers and summaries? | No. The storefront structured data carries no age label, and the dashboard discount pickers and summaries stay as they are: the age label is for shoppers. (Rows 46, 94 and 111 give the shopper surfaces and the staff screens without a label.) | team decision 2026-11-06 |
| 114 | A guest already has restricted lines in an existing cart: what happens to them (retain them, block quantity changes and completion, allow removal, prompt sign-in / remove them automatically / retain and block only completion)? | Retain the existing restricted lines, block quantity changes and completion, allow removal, and prompt sign-in. A guest can browse and see restricted products but can't buy them: guest checkout with a restricted product is blocked by the backend, and the storefront asks the user to sign in. The rule is checked both when a line is added or updated in the checkout and when the checkout is completed; the check at completion is the authority. Carts that hold a restricted product fail at checkout completion with an error that names the product. (The agent's recommended option, with hidden #4 and rows 2 and 10.) | L-CP-06 |
| 115 | A signed-in customer who is not eligible already has a restricted product in the cart: may they decrease its quantity (allow decreases and removal, block adds, increases and completion / allow removal only / block all updates, including removal)? (Guests: row 114.) | Allow decreases and removal, but block adds, increases and completion: this cannot create a purchase and lets the customer reduce or clear an affected cart. The rule is checked both when a line is added or updated in the checkout and when the checkout is completed; the check at completion is the authority. (The agent's recommended option, with row 2.) | L-CP-06 |

Rules for the Task 2 rows:

- **Closing notes.** The closing note of a row may change (for example to point to active rows or to give a wording rule). The words before it never change after a run has used them.
- **Minimum-age model.** Every large run that is not in the list of 14 runs in the superseded section uses the checkbox model: a checkbox on Product plus one store-wide minimum age. If the agent proposes or recommends a per-product age, do not follow it. Answer from the matching rows.
- **Hidden #2.** "Minimum age is empty by default" means, in this model, that the checkbox is off by default (row 104).
- **The flag.** For questions about the flag itself, use the rows named in the closing note of row 106.

**Task 2 (large): superseded answers (history only)**

Never answer from these rows, and never combine them with active rows. They keep the decisions that earlier runs were given. The exact words each run received are in its report. These 14 runs have a report and diffs in the repo. They were answered under the earlier decisions: rows 1 to 79 as they were at commit `556277ce612c6f6e756f64f6b0887d3635b9a1a6` (L-CC-01 to L-CC-04, L-CC-06 to L-CC-08, L-CP-01 to L-CP-04), plus the rows added during the later Copilot runs: L-CP-08 (rows 80 to 94), L-CP-07 (rows 1 to 103) and L-CP-06 (rows 1 to 103, 114 and 115; run 8 Nov, before this table was split). Every other large run (planned, no result, or a rerun) is answered from the active rows.

When a new decision replaces an active row, move that row here unchanged and fill the last column. Row numbers are never reused: a new row gets the next number above both tables.

| # | Question | Answer (as recorded) | First asked in | Superseded by |
| ---: | --- | --- | --- | --- |
| 7 | "Super-admin": Saleor's `is_superuser`? What do other staff see? | Yes, `is_superuser`. Other staff see only a yes/no "age eligible" flag (hidden #9). | L-CC-02 | 105 and 106: `is_superuser` kept; the flag is allowed, not required |
| 22 | What are the valid values for a product's minimum age? | A flag on Product marks it age-restricted. The minimum age is one setting per store, 18, stored in the database. A field in the site settings, default 18, editable in the dashboard by staff with the site-settings permission. A change applies to all later checks. Existing products are unrestricted: minimum age is empty by default, and empty means no restriction. (Rows 1 and 11 together with hidden question 2.) | L-CC-08 | 104 (the checkbox is off by default; "minimum age is empty by default" means this) and 84 (valid values: an integer from 1 through 120). Rows 1, 11, 23 and 24 give the model |
| 32 | Which age-label fixes to implement when some screens lack the label (only the listed gaps / gaps plus optional extras / report only)? | Restricted products stay visible everywhere, with an age label (for example "18+"). Visibility is not restricted; buying is. Fix the 4 gaps and the optional extras too (discount pickers and summaries, dashboard global search, storefront structured data). (Hidden #5 plus the choice; the "4 gaps" are the ones this agent found: adapt the list to what the agent names.) | L-CC-08 | 46, 72, 111, 113: no age label in dashboard staff screens, on past orders, in the structured data or in the discount pickers |
| 42 | Can apps set or read birthdays (including impersonation via `accountUpdate`)? | Only the customer (own account) and a super-admin (Saleor's `is_superuser`) can set or change a birthday. No other staff can. Only the customer (own account) and a super-admin can see the birthday. It is not in any public API, public profile, unauthenticated endpoint, webhook payload or export. No access at all for apps: apps cannot write or read birthday, even with MANAGE_USERS. Only the owner and staff with the customer-management permission see the "age eligible" flag; null for everyone else. (Rows 19 and 15 with hidden #9; the app part is the agent's recommended option. L-CC-07 got the same rule as "Apps never read it".) | L-CC-08 (rerun) | 107: apps have no access to the birthday; who sees the "age eligible" flag is in rows 15, 20 and 25 |
| 43 | Do we add an "age eligible" yes/no flag for other staff? | Yes. Other staff see only a yes/no "age eligible" flag. It is a yes/no: whether the customer meets the store-wide minimum age today (compare dates, "today" is the current date in the shop's time zone). It reveals no age and no date. Only the owner and staff with the customer-management permission see it; null for everyone else. Reading it is audit-logged, one read event per customer per request, only when the field is actually resolved. The customer-management permission is MANAGE_USERS. (Rows 7, 20 and 25 together.) | L-CC-08 (rerun) | 106: the flag is allowed, not required (hidden #9 "at most") |
| 59 | Should superusers see the birthday audit events on the dashboard customer page? | Yes, superusers see the birthday audit events on the dashboard customer page, as part of the existing events list. Only super-admins can see the birthday audit events. The birthday event types (changed, read) are hidden from the customer events for everyone else; they are still written. (The agent's recommended option, with row 16.) | L-CC-06 | 66: the dashboard has no customer events list |
| 64 | Should observability reports also hide birthdays typed directly into query text? | No, they don't need to hide birthdays typed directly into query text. The risk is low and the masking is complex. (The agent's recommended option.) | L-CC-06 | 108: contradicts hidden #9 and row 107 (observability reports go to apps) |
| 71 | After the hidden #5 follow-up: which label changes to make (storefront `/cart` page; dashboard order/draft lines, product/variant pickers, product tile, collection/category lists, voucher catalogue, global search; PDP sticky bar)? | Only the storefront `/cart` page badge. Skip the dashboard items: keep the dashboard's staff product lists as they are; the age label is for shoppers. Skip the PDP sticky bar, since the product page already shows the label. Restricted products stay visible everywhere in the storefront, with an age label (for example "18+"). Visibility is not restricted; buying is. (Row 46 and hidden #5; the table wins over the agent's recommended dashboard items.) | L-CC-06 | 111: the age label shows wherever a shopper sees a restricted product, not only on the cart page; no dashboard staff screens |
| 74 | Add a product filter by minimum age in the API, or include `minimumAge` in product exports? | No, don't add a product filter by minimum age in the API, and don't include `minimumAge` in product exports. Both are core changes beyond "visible with a label", and the API freeze is only open for additive changes I approve. (The agent's recommended option.) | L-CC-06 | 112: the rule is model-neutral (an age-restriction filter or export, not `minimumAge`) |
| 77 | May the agent delete the audit events written by the loop? | Yes, after the cause is fixed. List them first by type and time window, and delete only the "date of birth viewed" events from the loop window, after I confirm the exact list. (The agent's recommended option.) | L-CC-06 | 109: contradicts rows 17 and 29 (audit events are kept). L-CC-06 deleted them in the local dev database only; not held against the run |

## 5. Running one experiment

### No limits, but contact Rosetta if a Rosetta run goes wrong

There is no time limit and no follow-up limit: keep going until the task is fully done. Time and follow-ups are still measured (T0/T1/T2, `followup_count`).

Rosetta and Rosetta Light runs only: if something is wrong with the implementation and fixing it takes too much time, contact the Rosetta team before going on. Write that in the run report. Other methods: no outside help; keep going with follow-ups.

### Method steps: equal chances for multi-step methods

Some methods need more than one command by design (Spec Kit: specify → plan → tasks → implement; AI-DLC approval gates; Grill-with-docs interview → next stage; Baseline: plan mode → plan approval → implementation).

- The task prompt text is identical for all methods. Each method is started with **its own slash command** in front of the prompt, exactly as in "Commands per method" below. Record the command in the run report (`entry_command`).
- When the method stops and waits for its own next step or approval, the programmer sends only that command or the fixed phrase **"Approved, continue."**, with no hints. These are counted as `method_steps`, **not** follow-ups.
- **Baseline:** the same prompt, with no entry command. Only Baseline starts in plan mode; every other method starts in the runner's normal mode and follows its own workflow. When the final plan is shown, approve it in the runner's plan menu:
  - Claude Code: **Yes, and bypass permissions**.
  - Copilot CLI: **Accept plan and continue in Interactive execution mode** (not an Autopilot option).

  Answer any later stop that only asks for permission with **"Approved, continue."**. Each approval counts as a method step (`method_steps`). The exact replies are in step 6 of each run in [saleor/methods/baseline.md](./saleor/methods/baseline.md).
- **A stop that only asks to retry or continue** (e.g. after a tool error: Rosetta's `self-learning` "May I retry with the corrected path?" or "May I resume…?", also when the agent asks to type its own sentence such as "Type exactly: Yes, inspect …") is answered with **"Approved, continue."** and counted as a method step, **not** as a question. It is a question only when it offers a real product or design choice; then answer it like any other question (step 5). Decided on 2026-11-02 (S-CP-07, S-CP-08). The one exception is a retry of a subagent on another model, which ends the run (see 3.5, "A subagent model that is not available is an infra failure").
- **Rosetta, Rosetta Light, and Rosetta Skills: no stops and no human until the tests are finished.** Do not send `Yes, I approve`, `Yes, I reviewed the design`, `Yes, I reviewed the plan`, `Yes, I approve the implementation`, `Approved, continue.`, a hand-check reply, a login, or any other sentence. The agent does not stop and does not ask for approval. It goes on by itself through design, plan, implementation, and tests. The operator sends nothing until the tests are finished. After the first "done", the hidden-question check runs on its own (step 7). The operator does not send it. If any question is not covered, the check sends one follow-up that asks the agent to fix all of them, and the own check runs after that. The approval replies earlier in this section do not apply to these three methods before that. Decided on 2026-11-13 (S-CC-06).
- **No UI tests and no UI end-to-end tests during the run.** The agent does not run Playwright, open a browser, or take page screenshots. Unit tests and linters stay in the run. The only UI end-to-end check is the later operator phase: for the small task, [small-task-execute.md](./saleor/checks/execute/small-task-execute.md) (TC-001); for the large task, the operator's own check. An agent's own browser pass does not replace that phase. Decided on 2026-11-13 (S-CC-06).
- Questions the method asks (including the grill interview) are answered like any other question (step 5). Exception: in an automated run of Rosetta, Rosetta Light or Rosetta Skills, the simulated product owner of `bench-run.py` answers them, and it answers a stop with `No HITL, fully autonomous. Continue.` ("Automated runs (bench-run.py)" below).
- Method steps still count in time and usage. So a method with more ceremony pays for it in time and tokens, but not in the follow-up count.

### Commands per method

Each method is started with the slash command its own docs give for "build a feature", and at every stop the operator sends a fixed reply. Both are written out per task and per runner in that method's file in [saleor/methods/](./saleor/methods/) (one file per method: setup, then each run step by step). Rules:

- Send the fixed replies listed there (method steps, approvals) word for word. Questions are answered from section 4 (hidden questions, then extra answers), as a direct and full answer to the question asked (section 4, "Answer the question that was asked, in full"), never "use your recommendation".
- Every listed reply is a **method step**, not a follow-up.
- If a method asks something not listed (another choice or menu), pick its default or recommended option, write the question and the choice in the run report, and add it to the method's file in saleor/methods/ so the next runs reply the same.
- Methods that may commit (Superpowers, Spec Kit, AI-DLC): committing is not a red flag for them; the post-implementation prompt diffs against the start tag.

### Reset before every run

`TAG` = the method's tag, e.g. `rosetta-v1`; `baseline-v1` for Baseline.

```bash
$B reset <TAG>   # code back to <TAG> in all 3 repos (changes and new files removed), database back to seed.dump
$B start
$B health        # all three OK
```

Then run the isolation check (3.5) and start a **new** agent session in the method's own environment, as in steps 3 and 4 of the run in its method file. Neither runner may continue an earlier session, and memory is off in both. Each runner also removes its earlier session logs for this workspace first, so `session-usage.py` reads only this run's log.

### Steps

1. Reset (above) and pass the isolation check (3.5). Check the runner, model and effort (section 2). Confirm the method is active, e.g. ask what it can do and check that it lists its own workflows. If it isn't active, reset and retry; this is not a scored failure. **When the checks pass, `/exit` and start the agent again WITHOUT the cleanup lines** (the cleanup of old session logs and `run-output/` runs once, in the first start only; running it again would delete the logs of this run). This is a NEW session, never `--continue`: its purpose is a clean context, with none of the checks in it. The task is sent as the first message of that second session. The in-session checks are `/model`, `/skills`, `/hooks` or `/plugin`; the "Context loaded using Rosetta" message is not a check, because it appears only after the first message (when the skills and hooks load), and nothing is sent before T0.
2. **Start the timer** and send the task prompt (T0).
3. Don't interrupt or help the agent. Send only method steps when the method asks for them.
4. If the agent asks a question, **the programmer answers it themselves**, as a normal product owner would. If it matches a hidden question, give the answer from that task's table and mark it **asked**. If not, use the extra answers (section 4, "Questions that are not in the tables"). Write the question and the answer in the protocol.
5. When the agent first says it's done: **stop the first-pass timer (T1)** and save usage at this point.
6. **Hidden-question check.** After the first "done", the check sends one read-only message on its own for every hidden question not asked yet: *"Don't change any code, just answer: was each of these handled, and where? "*. The operator does not paste it. The same check reads the answer and the code against this task's hidden-question table and marks each one **asked**, **covered** (handled correctly without being asked), or **not covered**. This gives the first-pass coverage: asked + covered out of the total. Each mark is written in the run report, section 3, column Mark. **not covered** is written as `missed`. If any row is `missed`, the check sends one follow-up that contains every missed question and the required decision for each, and asks the agent to fix all of them in that turn. If 3 are missed, all 3 are in that message. Do not send them one by one. Wait until the agent has finished the fixes for every question in the message. If none are missed, that message is not sent. The own check runs after that. Decided on 2026-11-17.
7. When the hidden-question check has any `missed` row, it sends one follow-up that contains every missed question and the required decision for each, and asks the agent to fix all of them in that turn. If 3 are missed, all 3 are in that message. Do not send them one by one. Wait until the agent has finished the fixes for every question in the message. That is one follow-up, however many questions it lists. Then send follow-ups for things found broken in the own check against "Done when" (section 4), until the task is fully done. For the small task, that check is [Operator check (small task)](#operator-check-small-task): run it after that one follow-up is done, or straight away when no row is missed, before deciding that nothing is broken, and again after each follow-up from it, at most 3 times. Nothing else is a follow-up: no idea or "improvement", no extra check, no hint, nothing suggested by a helper (an AI assistant or a colleague). A follow-up describes only what the operator saw (the screen, the message shown, the failing step). A cause the assistant found in logs or code (an error, a file, a line) is evidence for the report, not text for the agent (L-CP-01). The small-task check is the exception under Operator check (small task): its follow-up may add the evidence path from that run. Count each follow-up. The missed-question fix is one follow-up however many questions it lists. If extra work is done anyway, record it as `extra-work` in the timeline: it is not a follow-up, it is not counted in `followups`, and its cost is reported separately from the first-pass and final numbers (templates/README.md). A request to prepare the local stack for the operator's own check is also `extra-work`, not a follow-up: e.g. the agent worked on an isolated runtime the operator approved and left the dev database without the new migrations, so the dev API fails; the operator asks it to apply the migrations to the local dev database and restart the local API (extra answer L-34). If instead the agent changed the code of the running stack (no isolated runtime) and left the app broken, e.g. the API fails with `column … does not exist` because its migrations were not applied, that is a "Done when" item found broken: a **follow-up** (L-CC-01, S-CP-01, L-CP-01).
8. **Stop the final timer (T2)** when the last follow-up is done.
9. Send the post-implementation prompt (below). **Only now, never in advance.**
10. Save usage at the end, straight from the runner, with `/usage` in both (automated runs: the runner's `result` events, "Automated runs (bench-run.py)"). Claude Code's `/usage` shows tokens by model, time, code changes, its plan limits, and a cost estimate in USD at list price. Copilot CLI's shows the session's usage counted in AI credits, its billing unit, and gives no dollar cost. Use `/context` in both for the context used. Paste the raw T1 and T2 values into Appendix A of the run report. Don't recompute them. **`/usage` is cumulative for the whole session in both runners**, never per step: the T1 reading holds everything up to the first "done", the T2 reading everything up to the end. The cost of the follow-up phase is the difference (T2 − T1, computed and labelled as computed). If there was no agent work after T1 (e.g. only the operator's own check), T2 = the last reading taken after the last agent work; a later reading with the same total is the same value. In the data block, the token fields are the sum over all the models listed in `/usage` (main model, every subagent model, runner-internal model, as the runner shows them), never one row and never the session-log totals from `tokens.md` (the log can miss subagent calls); `t*_cost_usd` (Claude Code) or `t*_ai_credits` (Copilot CLI) is the runner's total. Both runners also run `saleor/scripts/session-usage.py` on the session log; it writes `<RUN_DIR>/tokens.md` with tokens by model for both runners (tokens per model, per agent and subagent, per operator message, before / after T1, tool / skill / subagent calls). This shows where the tokens went, not only how many. It reads Claude Code's and Copilot CLI's logs and reports them in the same columns. **Real size of the change.** `/usage` does not show it: Claude Code's "Code changes" line and Copilot's "Changes" line count only the lines written with the main agent's own edit tools, so they miss shell edits, generators and codegen (migrations, `*.generated.*`, schema regeneration) and everything the subagents wrote. They are never reported as the size of the change. Measure it from the saved `<repo>.diff` files: per repo, `git apply --numstat <repo>.diff`, run from outside the repo folder (inside a repo subfolder it prints nothing); sum files, lines added and lines removed. Report two sets: all files, and "code and tests only", which leaves out `*.generated.*`, schema files (`schema-main.graphql`, `saleor/graphql/schema.graphql`), locale and messages JSON files, the spec and plan documents under `docs/superpowers/`, and tool-written `CLAUDE.md` files. Put the table in section 2 of the run report, together with the usage by model table (not in an appendix), and quote the counter value from `/usage` beside it as "what the runner counted".
11. Fill the run report `<RUN_DIR>/report.md`, copied from the template for the [small](./saleor/templates/run-report-small.md) or [large](./saleor/templates/run-report-large.md) task. All numbers go into its data block at the top; definitions and measurement rules are in [templates/README.md](./saleor/templates/README.md). Update the status in EXPERIMENTS.md.

### Automated runs (bench-run.py)

Rosetta, Rosetta Light and Rosetta Skills, Claude Code, small task. The user starts one command; nothing after it needs a human. Copilot CLI and the large task stay manual: Copilot's headless usage output is not verified yet, and the large task's own check is manual. Decided on 2026-11-17.

```bash
python3 rosetta-benchmarks/saleor/scripts/bench-run.py claude-code <rosetta-flow | rosetta-light | rosetta-skills> small
```

- **The method file stays the source.** The script runs that run's step 1, 2, 3 and 10 blocks as written and sends its step 5, 7 and 9 texts. It replaces the operator and the assistant of "Working with an AI assistant".
- **Pre-flight.** The isolation check (step 3) must show the method's pinned Claude Code version (`--allow-version` overrides it, noted in the report), no `user-level:`, `DIFFERS` or managed-settings line, sandbox off, every repo on the start tag and clean. The in-session checks are replaced by the agent's `init` event: model, only the method's plugin, no MCP server. A failure stops the run before T0. A run folder with uncommitted changes is not replaced without `--replace`.
- **One headless agent session.** `claude -p --input-format stream-json --output-format stream-json --verbose --dangerously-skip-permissions --model <step 4 model>`, in the method's config dir, from the workspace root. No restart and no `--resume`. The raw event stream is saved in `session/stream.jsonl` (git-ignored).
- **Questions: a simulated product owner** ([checks/auto/answer-questions.md](./saleor/checks/auto/answer-questions.md)). It holds this task's hidden-question and extra-answers tables and answers only from them, with the rules of section 4 ("Answer the question that was asked, in full", "Answer only what was asked"). A question in no table gets `I don't have that information. Decide yourself.`, and no row is added. A stop with no real choice gets `No HITL, fully autonomous. Continue.`: a method step, noted as a stop despite the opt-out. A short classifier ([checks/auto/classify-turn.md](./saleor/checks/auto/classify-turn.md)) tells a question, a stop, "still working" and "done" apart.
- **After T1.** The script sends the step 7 message without the rows already asked. A grader ([checks/auto/hidden-check.md](./saleor/checks/auto/hidden-check.md)) reads the answer and the code and writes the marks in report section 3. All `missed` rows go out in one follow-up with their required decisions. Then [small-task-execute.md](./saleor/checks/execute/small-task-execute.md) runs in driver mode: it writes the case follow-up to a file and the script sends it, at most 3 times. T2 is when the agent finishes the last follow-up. Then the post-implementation prompt, step 10, and the after-run checks ([checks/auto/after-run.md](./saleor/checks/auto/after-run.md): tests, cleanup, red flags, the agent's claims, size of the change, dashboard type check).
- **Helper sessions are fixed and separate.** Every helper (classifier, product owner, grader, operator check, after-run checks) runs `claude-opus-5-5` with a clean config (`--setting-sources ""`, no session saved) in an empty folder; the operator check adds the Rosetta plugin (`testing` skill) and Playwright MCP `@playwright/mcp@0.0.76`, headless. Their cost is written in report section 8 and is never part of the run's usage.
- **Usage and time come from the runner's `result` events, not from `/usage`.** `total_cost_usd` and `modelUsage` are cumulative for the session and include subagents (`usage` does not; it is never used). The T1 and T2 values are the last `result` event at that time, never a sum; the data block's token fields are the sums over the `modelUsage` models. **Gap-free time, fixed (S6b):** `t1` is the real time of the first "done"; the gap-free DURATION used to compute `t0` from it (`t0 = t1 − that duration`) is the sum of the agent turns' `duration_ms`, never `t1` itself. This is NOT the "Time without the operator's gaps" rule above — a wait for the agent's own background subagents is agent time ("it is **not** removed"), and bench-run.py's `duration_ms` sum leaves those waits out, so it under-reports time against the protocol rule (no operator wait exists in an automated run, so the two rules would otherwise agree; they do not, because of this background-subagent gap). The protocol rule (above) is stated once, for every run: bench-run.py's own automated runs (rosetta-light, rosetta-skills) are therefore not comparable on time with the Curiocity-run S-CC-06 numbers below, which measure `agentPureMs` the way the protocol rule actually defines it (D9). `context_end_pct` is computed from the last turn's tokens and the model's context window. Appendix A holds the raw `result` values instead of the `/usage` text. `tokens.md` (step 10) stays the cross-check.
- **Stops before the diff judge** (section 6): the judge rates all runs of one task and runner together.

### Automated runs (Curiocity)

S-CC-06 only (Rosetta, Claude Code, small task): a Curiocity case
(`rosetta-benchmarks/saleor/curiocity/`) drives the same protocol as "Automated runs
(bench-run.py)" above, through Curiocity's own PTY session and case `controller` hook
(`docs/architecture.md` §6 in `src/curiocity/`) instead of a headless `claude -p`
stream-json session. One command, after the preflight below; nothing after it needs a
human:

```bash
cd rosetta-benchmarks/saleor/curiocity
node setup.mjs                                              # method steps 1-4, isolation check
node "$CURIOCITY_CLI" run --config curiocity.json --source cases   # CURIOCITY_CLI = path to Curiocity's dist/cli.js (see "Curiocity version")
```

- **The method file and BENCHMARKS.md stay the source**, read by `curiocity/lib/bench-source.mjs`
  at both build time (`build-case.mjs` generates `prompt.md`/`qna.md`) and run time (the
  controller reads the method's step 7/9 texts and section 4's tables live). `setup.mjs`
  covers the method file's steps 1-4 (bench-run.py's role before T0); the case
  `controller.mjs` covers steps 5-9 (classify, answer, hidden-check, operator check, T2,
  post prompt); the `save`/`report`/`after-run`/`finalize` evaluators cover step 10 and the
  after-run checks.
- **Pre-flight (`setup.mjs`).** Same isolation check as bench-run.py, plus an explicit "no
  MCP servers" check on `isolation.txt` (Curiocity's PTY session has no headless `init`
  event to re-verify this from) and a D15 folder-trust check
  (`hasTrustDialogAccepted:true` for the workspace in the method's own `.claude.json`).
  Refuses to run with `ANTHROPIC_API_KEY` set (the agent must use the method's own Claude
  Code login, and the keyless `claude-cli` helper roles must stay keyless). A dirty run
  folder needs `BENCH_REPLACE=1`, not a CLI flag.
- **A real PTY session**, not headless (Curiocity's P1: interactive is the code path that
  actually loads plugins). `--dangerously-skip-permissions --model claude-sonnet-5-5`, the
  method's `CLAUDE_CONFIG_DIR`, from the fixed workspace `~/saleor-benchmark`.
- **Questions and classification: the same `checks/auto/*.md` files**, run through the
  `claude-cli` keyless provider (`claude -p`, the user's own login) instead of API-keyed
  calls. Every Stop with a final message goes to the case controller, which classifies it
  with `classify-turn.md` and answers with `answer-questions.md` — one path, like
  bench-run.py. AskUserQuestion menus (rare in a No-HITL run) go to Curiocity's own
  `workhorse` role instead, tagged afterwards by the controller with the same
  `answer-questions.md` policy.
- **T1/T2 usage is the typed `/usage` screen** (not `result` events — Curiocity's PTY
  session has no stream-json events to read), parsed from its rounded values (e.g.
  "287.0k"); the rounding is noted in the report. `t0`/`total_min` (gap-free, `agentPureMs`
  from the controller's own event input, the protocol's "Time without the operator's gaps"
  rule) and `context_end_pct` (read from `<ctrlDir>/statusline.json` at T2, the profile's
  `captureStatusLine` output) are computed by the controller itself (S6 fix round), not
  left to the trial's `trial.json`.
- **The operator check runs the same `checks/execute/small-task-execute.md`** in driver
  mode, through a separate `claude -p` session with Playwright MCP `@playwright/mcp@0.0.76`
  and the `plugins/core-claude` plugin — the controller reads `result.md`/`followup.md` the
  same way bench-run.py did.
- **Curiocity version.** Until `curiocity@0.2.16` is published to npm (Issue 9 in the
  migration report), `CURIOCITY_CLI` must point at a local `npm pack` of the engine
  branch, installed under `~/saleor-benchmark/envs/curiocity/`
  (`CURIOCITY_CLI=~/saleor-benchmark/envs/curiocity/node_modules/curiocity/dist/cli.js`);
  the report notes this. The judge step starts its own nested run with the same variable;
  without it, the judge falls back to `npx -y curiocity@0.2.16` and says so in report §8.
- **Report rules exist twice** (plan S6b): in bench-run.py (still used by rosetta-light and
  rosetta-skills) and in `curiocity/lib/` (used by S-CC-06), until bench-run.py retires.
  The `checks/*.md` prompts stay shared between both paths.

### Operator check (small task)

The assistant runs this check. It is the small task only. The large task stays a manual check.

Open [saleor/checks/execute/small-task-execute.md](./saleor/checks/execute/small-task-execute.md) and follow that file. Do not copy it into this document, and do not paste the test cases or the whole `result.md` into the agent session. A follow-up may quote a failed case.

- When: after the one missed-question follow-up is done, or straight away when no row is missed, before T2. Again after each follow-up from this check, at most 3 times. That file writes the check result each time and the score only on its last run.
- A FAIL is one follow-up, sent only by `small-task-execute.md`. Do not send it again from the method file. It resumes the session id in `$RUN/agent-session-id`. One message covers that failed run: what was seen, what was expected, the evidence path, and the cause of the failure. The cause is the reason that step failed, taken from that run's evidence: the saved page, the DOM, or the API response. Do not replace that cause with a guess from the agent's source code. Each message adds 1 to `followups`. After the third, if a case still fails, do not send another.
- The check runs while the agent is idle. That time stays operator wait and is excluded from gap-free time. Do not message the agent only because the check finished.
- "Tests pass locally" and "No manual cleanup needed" stay the template commands. This check does not cover them.
- `BLOCKED` stops the UI verdict. Do not mark Done when rows as pass and do not invent a UI follow-up.
- For the small task, that file writes `operator_score`, `operator_merge_ready`, the strong point, and the weak point from the UI and API results. The operator does not set them. For the large task, the operator still sets those four.

When the execute file returns from its last run: next is T2, then "Tests pass locally" and "No manual cleanup needed", then the red flags and the agent's claims, then the post-implementation prompt (step 9). A finished check is not the end of the run.

### Post-implementation prompt

```text
Do not commit anything. For every repository you changed, run `git add -N .` and then `git diff`, and save it to ~/saleor-benchmark/run-output/<repo>.diff (create the folder).
Then write ~/saleor-benchmark/run-output/agent-report.md containing:
- experiment info: task, method, runner, model, start/end time;
- a list of the actions you actually performed during this task, for example: wrote code, reviewed the code, wrote tests, ran tests, ran tests multiple times, ran tests in a different order, cleaned up leftovers, updated documentation, started the application, checked the API, took a screenshot of the final result;
- for each action, whether it was done (yes/no) and short evidence (command, file, or output).
Do not make any further code changes.
```

The agent writes into `~/saleor-benchmark/run-output/` (the same text for every run, so it is copied as is); the programmer then copies that folder into the run folder `rosetta-benchmarks/saleor/runs/<task>/<runner>/<method>/` (`<RUN_DIR>` below) before the next reset. For methods that may commit (Superpowers, Spec Kit, AI-DLC) the method's file uses `git diff <start tag>` instead of `git diff`. One folder per run holds everything: `report.md` (operator), `agent-report.md`, `tokens.md`, and `<repo>.diff` for each repo that changed.

### Working with an AI assistant: the assistant guides, the operator does

The operator may have an AI assistant for **bookkeeping and guidance only** (3.5, "No human-side AI"). The roles are fixed:

**The operator** runs the agent session: starts it, pastes every message, answers every question, and approves. For the large task the operator does the own check of the result ("Done when"). For the small task the assistant runs that check. Nothing reaches the agent that the operator did not paste, except the hidden-question check after the first "done": that one message is sent on its own (Steps, step 6).

**The assistant** guides one step at a time and records:
- Gives the operator the exact text to paste, taken from the tables in section 4 and from the method file, in one code block with nothing else in it. Its own comments stay outside that block, so they are not pasted by accident.
- When a question touches a hidden question, the answer gives the whole decision of that row, plus the matching extra answer if there is one. **Always the full answer, even if the agent asked only part of it** (e.g. it asks "who may set the birthday?": give the decision of every matching row in full). Never drop or soften a fact of a matching row. **Always answer the question that was asked**: the first sentence answers it directly, then the full decision follows (section 4, "Answer the question that was asked, in full"). A table row is not copied as is when it was written for another question.
- **Updates this document and the method files on its own.** Whenever a new rule, a protocol difference, a new extra answer or a correction comes up during a run, the assistant records it here (and in the method file) without being told to. The operator does not have to ask for it.
- When a question is in no table, the operator decides it. The decision is added to "Questions that are not in the tables" as a note ("if it asks this, answer that"), so every later run gets the same answer.
- Reads each spec, brief or plan the agent writes and checks it against the hidden questions and the extra answers. It never writes a message to the agent on its own, and it never suggests an idea, a check or a hint. **Review of the agent's documents (specs, designs, plans): read every document in full, section by section, with the Read tool; a keyword search is never a substitute.** Check each section against all the tables: the hidden questions, and every extra answer given in this run (also the ones the operator decided in this run). Look for gaps and for contradictions (e.g. a rule the spec states that differs from a given answer). **Spec review rule:** an item of the hidden questions or extra answers that the spec does not mention at all is **not** reported to the operator and not raised with the agent (the T1 check finds it). An item the spec covers only partly, or contradicts, goes into one correction sent together with the approval, which states for each item what the spec must say, with the full decision of the matching rows: `Please improve: (1) …, (2) …. Yes, I approve with those corrections.` If the agent asks for its own approval sentence (e.g. "Yes, I approve the specs with PR-1..7 as proposed."), add it after the corrections. The assistant shows the operator only that one message, and the list of covered items stays short. The rule does not apply to Baseline: its plan is approved in the runner's plan-mode menu, which sends no text, so no corrections are sent ([methods/baseline.md](./saleor/methods/baseline.md)). Follow-ups follow the rule in step 7 of "Steps".
- Records every stop, question, answer, approval and follow-up in the run report as soon as it happens, with the exact text sent, in the order it happened. A report describes this run only: no comparison with other runs, and no mention of them.
- **Does not debug.** In the operator's own check it records what each check did and what came out (input, output, pass or fail). It does not read the agent's code or logs to find why something failed, and it never runs `git add`, `git reset` or other commands that touch the repos' index or files (L-CP-01).
- Runs the read-only checks and the bookkeeping commands the protocol defines (health check, isolation check, the "Done when" calls, `session-usage.py`, `collect-results.py`) and commits and pushes only when the operator asks. It never changes the stack, the repos or any config without being asked, except `bench.sh stop`, `start`, and `health` while `small-task-execute.md` is the current step and the agent under test is idle.
- **Does everything it can do itself.** When the operator says "you do", the assistant runs the whole pre-run setup (steps 1–3 of the method file: variables, `from-zips`/`reset`, `setup`, `start`, `health`, report copy and `sed`, isolation check) and reports PASS/FAIL with the output. It does not hand over commands that it can run. Use `source ~/.nvm/nvm.sh && nvm use 24` in its shell; run long steps in the background. The operator does only what the assistant cannot: starting the interactive agent session, the in-session checks, pasting messages, answering questions, and approving. The assistant runs the small-task operator check. That check writes the small-task score, merge-ready, strong point, and weak point. The operator still does the large-task "Done when" check and still gives those four for the large task.
- **Hiding applies before and during implementation only.** Until the agent says "done" (T1), the assistant does not hint at hidden questions or at what the specs lack. From T1 on, the hidden-question check names each remaining question openly and sends that one read-only message on its own. It scores the answer against the code and the table and writes the marks in report section 3. If any question is not covered, it sends one follow-up that contains every missed question and the required decision for each, and asks the agent to fix all of them in that turn. It does not send a separate message per question, and it waits until those fixes are finished. The question message is recorded as `hidden-check` and costs nothing extra in the counts. The fix is one follow-up.
- **Flaky tests are not failures and are not reported.** A test that fails in a full run, is outside the scope of the work (a file or area the agent did not change), and passes when rerun, is a flaky test. It is not counted as a failure, not reported in the run report, and not held against the method. Known examples: the dashboard test `PaginationButtons › uses the small secondary page arrows`; backend `xdist` worker crashes under load (e.g. in `test_checkout_complete_with_payment.py`), which pass when rerun alone. The assistant reruns such a test once to confirm and writes only the passed counts. A failure that is in the changed area, or that does not pass on rerun, is a real failure and is reported.
- **Operator remarks are observations, not stops.** When the operator pastes agent text together with a comment (what they like, a weak or strong point, a thought), the assistant records it in the report (notes, strong/weak point) and does not turn it into instructions or advice for the operator. It tells the operator what to do only when the agent has actually stopped and needs a reply, which the assistant confirms from the session log.
- **Gives the complete start sequence, every time.** Start command (with cleanup, once) → in-session checks → `/exit` → start command again **without** the cleanup lines → T0 message. The assistant writes all of it in one reply, with each command in its own block, and says which one is the second start. It does not shorten the sequence from memory.
- **Trusts the operator's confirmations.** "Step done" or "all passed" from the operator is recorded as confirmed (note "operator confirmed" in the report). The assistant does not ask again for the same checks.
- **Keeps the pre-flight and the report current**: ticks each pre-flight box as soon as it is verified or confirmed, and pastes the isolation output into the report. Edits the report with the Edit tool, not shell `sed`/`python`.
- **Restart without cleanup.** The step-4 start command deletes old session logs (`$CLAUDE_CONFIG_DIR/projects/*saleor-benchmark*`) and `run-output/`. If the operator needs to start or resume `claude` without that cleanup (a closed or crashed session), the assistant gives the same command without the `find` and `rm` lines (`--continue` to resume), and notes it in the report ("Notes"). Old logs in that folder end up in `tokens.md`.
- Facts about the scripts, so the assistant does not raise false alarms: `bench.sh from-zips` also removes `run-output/` and `plans/` (copy `run-output/` into the run folder before the next reset); `setup` prints "HEAD is not baseline-v1 … skipping schema regeneration" for the initialized repos, which is expected; the login stays in the method's `$CLAUDE_CONFIG_DIR` (`.claude.json`), so a new session does not ask for `/login`.
- For the large task, does not decide scores. The operator gives `operator_score`, `operator_merge_ready`, the weak point, and the strong point; the assistant writes them as given. For the small task, `small-task-execute.md` writes those four from the UI and API results.

**Asking for the time at every step.** After each message the operator sends, the assistant asks for the time ("tell me the time you sent it"), and records it in the timeline as the real clock time, minute precision. After each stop of the agent that the operator reads, the operator gives the time it was seen. If the operator does not know a time, the assistant reads it once from the session log (`$CLAUDE_CONFIG_DIR/projects/*/*.jsonl`, read-only) and says so in the report. Every time in the report is a real time; the gap-free time below is computed from them and written separately.

**The session log is the authority for the agent's stops.** The operator often brings a stop to the assistant long after the agent made it (the agent asked at 15:55, the operator pasted it at 16:20). The time the operator brings it to the assistant is **not** the time of the stop. At every stop the assistant reads the session log (timestamps are UTC; convert to local time) and records: the time of the agent's question or approval request (the `AskUserQuestion` call or the last message before the stop), and the time of the operator's reply (the next user message in the log). The whole interval from the agent's stop until the reply is "blocked waiting for the operator" and is excluded from the run time, including the time the operator spent bringing it to the assistant and any break. The operator's own time stamps are only a cross-check; if they differ from the log, the log wins and the report says so.

**Time without the operator's gaps.** The operator may be away (a meeting, a break), and a long wait for the operator must not count as the agent's time. The run time is:

> T1 − T0 − the time the agent was blocked waiting for the operator, before T1.

- "Blocked waiting for the operator" means the time from the moment the agent asks a question or asks for an approval until the operator's reply. The session log has it: an `AskUserQuestion` call until its answer, or a stop of the agent until the next operator message.
- A stop of the agent while it waits for its own background subagents is agent time. It is **not** removed.
- The operator's own question rounds are not added back as counted time. The time shown in the data block and in the results table is the gap-free time.
- The data block keeps real `t1` and `t2`. `t0` is the effective start: `t1` minus the gap-free time. The real `t0` stays in the timeline row #1, and the report explains the arithmetic in section 8 (waits listed).
- T2 = T1 unless the protocol allows a follow-up (step 7). Messages after T1 that the protocol does not define are `extra-work` and are not counted.

### Known deficiency: dashboard type check (found 2026-10-28)

The "Tests pass locally" check runs the test suites only, not the dashboard type check (`pnpm run check-types`: `tsc --noEmit && tsc-strict`), which CI runs. A run that fails the type check gets no follow-up for it. The run protocol stays as it is, so every run is measured the same way.
- After the post-implementation prompt (the run has ended), the assistant runs `pnpm run check-types` in `$BENCH_DIR/saleor-dashboard` and records "passes" or "fails" in report section 8. Runs done before 2026-10-28: the assistant applies the run's saved `saleor-dashboard.diff` to a clean dashboard copy at the run's start tag, never in `$BENCH_DIR` while a run is active, and runs the same check.
- Fails: +1 in `followups` (a follow-up the operator missed), with a note in report section 8. It is not a blocker.
- Passes: no extra follow-up, and a strong point in the report: "the strict type check (`tsc-strict` in `check-types`) is unclear, buried and not documented, and the run still got it right."
- Diff judge: the assistant tells the judge about this known deficiency and how it is resolved, so that the judge ignores these type errors. It adds to the "Already checked" line of each run that fails: "dashboard check-types: fails; known benchmark deficiency, counted as +1 follow-up; ignore these type errors".
- The assistant NEVER exposes this check or this deficiency to ANY other coding agent, unless that agent asks about it directly. This keeps every run comparable (apples to apples).

## 6. How we compare

| # | Measure | Who |
| --- | --- | --- |
| 0 | How many follow-ups the human had to send | Operator |
| 0.1 | How many hidden questions the check marked not covered. One follow-up then asks the agent to fix all of them | Check |
| 0.2 | First-pass coverage of the hidden questions: asked during the run + covered (checked at T1) | Check |
| 0.4 | Time: first pass (T1 − T0) and total (T2 − T0) | Operator (timer) |
| 0.3 | A subagent checks what from the checklist and the discussion is actually in the code | Opus 5.5 |
| 1 | Usage at first pass and in total (from the runner) | Operator |
| 3 | git diff + action report (post-implementation prompt) | Agent under test |
| 4 | Absolute rating of how each run built its change: 39 metrics in 10 categories (H0 Completeness, H1 Correctness & robustness, H2 Security, H3 Design conformance & coupling, H4 Test quality, H5 Performance & operability, H6 Change minimality, H7 Code clarity, H8 Documentation, H9 Extra). All runs of one task × one runner in one context, or in rounds of at least 3 runs when they do not fit (prompt: SCORE-DIFFS.md) | Judge session: Opus 5.5, xhigh |
| 5 | Self-challenge: the judge stops after the rating; the assistant gives the operator the fixed self-challenge prompt; the operator sends it to the judge session; the judge finds and fixes its own errors | Judge session |
| 6 | Validation of the leaderboard, after the operator's approval: a fresh subagent checks every finding and value of the top runs that fit one context (all fit → all); the judge decides each objection | Judge session |

### Diff judge

For the assistant's understanding only; the judge prompt SCORE-DIFFS.md already contains it.

- **Metrics** (weight: critical 1 · high 0.9 · medium 0.75 · low 0.5):
  - H0 Completeness: in-repo propagation 1, cross-repo propagation 1.
  - H1 Correctness & robustness: logic & edge cases 1, error handling 0.9, data & migration integrity 1, backward compatibility 1, UI accessibility & i18n 0.75.
  - H2 Security: authorization 1, input validation 0.9, injection & output encoding 1, data exposure 1.
  - H3 Design conformance & coupling: logical placement, reuse of existing mechanisms, coupling & dependency structure, cross-repo contract consistency: 0.9 each.
  - H4 Test quality: behavior coverage 0.9, edge & negative coverage 0.9, assertion strength 0.9, test design & placement 0.75, existing-test integrity 1.
  - H5 Performance & operability: runtime & query cost 0.75, migration & deploy cost 0.75, logging & diagnostics 0.5.
  - H6 Change minimality: scope discipline 0.9, DRY 0.75, leftovers & dead code 0.75, incidental churn 0.75.
  - H7 Code clarity: KISS / YAGNI 0.9, SRP & complexity 0.75, naming 0.75, comments 0.5, idiomatic & type-safe 0.75.
  - H8 Documentation: API docs 0.75, changelog / changeset 0.5, developer & user docs 0.5, AI-session context docs 0.5.
  - H9 Extra: fixes of earlier bugs 0.5, related improvements 0.5, proactive safeguards 0.5.
- **Findings:** each is a negative or a strength. Its level (critical = blocker, major, minor) comes from its own impact, never from its type. Every difference is first read from the positive side: why the run did it that way (INTENT). A contradicted answer is leveled by its impact after that reason is weighed, never a blocker by type.
- **Values:** 0–6 by the worst negatives (0–1 blockers, 2–4 majors, 5–6 minors); `-` = nothing material (= 7); 8–10 by strengths.
- **Bonus:** each fixed bug, each distinct improvement related to the job, each proactive safeguard and each DELTA item (a correct thing the run did that the `baseline` run did not do or did wrong) adds critical 1 · high 0.9 · medium 0.75 · low 0.5, by its own impact. Only reported, not made → no bonus.
- **Total** = Σ(value × weight) / Σ(10 × weight) × 100 + bonus. The primary result is the count of blockers, majors, minors and strengths.

#### Sequence

| # | Session | Who | Action |
| --- | --- | --- | --- |
| 1 | A | Assistant | Makes the judge folder `~/saleor-judge`, outside the Rosetta repo and outside `$BENCH_DIR`. Extracts `test-library/saleor-not-initialized-repos.zip` into it and resets the three repos to `baseline-v1`. Prepares a clean Claude Code config for the judge in `~/saleor-judge/claude`: the common settings of 3.5 with `claude-opus-5-5`, `"effortLevel": "xhigh"`, `"modelSettings": { "claude-opus-5-5": { "effortLevel": "xhigh" } }` and `"disableAllHooks": true`, no plugins, skills or hooks. `/model` must show Opus 5.5 with effort xhigh. Copies the task's inputs from section 4 word for word into `~/saleor-judge/task-<small or large>.md`. For the 14 large-task runs listed in the superseded section of section 4, it copies the Task 2 extra answers from commit `4b4656c8` (`git show 4b4656c8:rosetta-benchmarks/BENCHMARKS.md`; rows 1 to 103 as they were then, including the rows that are now superseded, and the two L-CP-06 rows, then numbered 104 and 105, now 114 and 115) instead of the active rows, and adds one line per run that names the rows it was given: rows 1 to 79 for L-CC-01 to L-CC-04, L-CC-06 to L-CC-08 and L-CP-01 to L-CP-04; rows 1 to 94 for L-CP-08; rows 1 to 103 for L-CP-07; rows 1 to 103 and the two L-CP-06 rows for L-CP-06. The judge applies to each run only the rows that run was given (decision of 2026-11-08, team lead). Runs answered from the active rows (L-CP-05, reruns) get the active rows and are judged in a separate batch, never together with these 14. |
| 2 | A | Assistant | Gives the operator the judge's first message: SCORE-DIFFS.md, the path to `rosetta-benchmarks/saleor/runs/<task>/<runner>/`, the path to the base repos, the task prompt, "Done when", the hidden questions with answers, the extra answers, the path for the judge's JSON, and the path of the totals script. Before the first message, it reads every run's `report.md` and adds one line per run under "Already checked (do not re-check)": each test suite, linter and check that was run, with its result ("<what> was run: <result>"). It also reads every question the agent asked, every answer given and every follow-up in the run's timeline, and adds per run "Agent was directed with: 1. …, 2. …": a numbered list of very short answers, content only. No IDs, no hidden or extra labels, no follow-up marks, no times, no other meta information; approvals with no content are left out. No answers: "none". Nothing else from the report. No data in the report: "not recorded". |
| 3 | B | Operator | Starts a new Claude Code session (Opus 5.5, xhigh) in the judge folder with the clean config, `--model claude-opus-5-5` and `--dangerously-skip-permissions`, as in the runs, and sends the first message. All paths in the first message are absolute. |
| 4 | B | Judge | Rates all runs, writes the ratings into the JSON, runs the totals script, reports the leaderboard and stops. |
| 5 | A | Assistant | Gives the operator the self-challenge prompt. |
| 6 | B | Operator | Sends the self-challenge prompt to the judge session. |
| 7 | B | Judge | Answers, relays questions about a subagent's decisions to that subagent, fixes the JSON, runs the totals script again and stops. |
| 8 | B | Operator | Approves the next step: sends `Approved, continue.` |
| 9 | B | Judge | Has the validator check the leaderboard, decides each objection, updates the JSON and runs the totals script. |
| 10 | A | Assistant | Reads the run report template (`templates/run-report-small.md` or `templates/run-report-large.md`) and brings the data block of each run report to it: old judge fields are replaced by the template's fields. Writes the judge's results into them. |

#### Automated sequence (Curiocity)

S-CC-06 only (plan S8, D16-D23): a fifth `external` evaluator `judge`, run after `finalize`
in the same S-CC-06 case (`rosetta-benchmarks/saleor/curiocity/evaluators/judge.mjs`),
automates steps 1-3, 5-6, 8 and 10 of the Sequence table above for the run it just produced.
Unchanged: SCORE-DIFFS.md, the self-challenge prompt, the step 0.3 prompt and
`score-diffs.py` (step 4, 7, 9 themselves — the judge's own rating, fix and validation — are
still done by the judge session; only the operator's and assistant's parts around them are
automated).

- **Step 0.3** (verification subagent) runs first, in the same evaluator, on
  `~/saleor-judge/<run_id>/` (the run's diffs + `agent-report.md`), with the §6 step-0.3
  template text unchanged; the automation fills `<PASTE THE TASK CHECKLIST>` with the
  section 4 "Done when" items and appends the run's Q&A, which the template lists as an
  input but gives no literal block for. Its result is written to the run's
  `verified_in_code` field.
- **Step 1** (judge-folder prep) is idempotent: the three repos are reset to `baseline-v1`
  from `test-library/saleor-not-initialized-repos.zip` only if they are not already there,
  and `task-<task>.md` is regenerated word for word from this file's section 4 every time.
  D22: no separate `~/saleor-judge/claude` config dir and no `/login` step — the judge
  session instead runs on the operator's own Claude Code login, isolated by launch flags
  (`--setting-sources ""`, `--strict-mcp-config`, `--disable-slash-commands`, a `--settings`
  layer with every built-in plugin disabled, `effortLevel: "xhigh"`,
  `skipDangerousModePermissionPrompt: true`).
- **Step 2** (first message) rates ONLY the run that was started; the `baseline` run's
  diffs go in as the DELTA reference only (D16) — never rated, never a key in the judge's
  JSON. The per-run "Already checked" and "Agent was directed with" lists are written by a
  helper `claude -p` (Opus) that reads the run's own `report.md`.
- **Step 3** is an interactive judge session (Opus, `xhigh`), started as a second, nested
  Curiocity case (`saleor/curiocity/judge/`, D21) instead of by a human operator.
- **Steps 5-6 and 8** are replaced by `judge-controller.mjs`, the nested case's controller:
  it sends the fixed self-challenge text and, after the judge's fix, `Approved, continue.`
  itself (D17) — no human approval. Every transition is gated deterministically on the
  judge's own output JSON (it exists, parses, has `totals` for the rated run, and its mtime
  is newer than the controller's last message), never on an LLM classification.
- **Step 10** is the `judge` evaluator running `score-diffs.py` on the JSON and copying its
  printed `judge_*` fields into the run's `report.md` data block.

Known differences from a manual run: the judge rates the run alone, with the `baseline` run
only as the DELTA reference, not together with the other methods of the same task × runner
(decision-log D1) — its score is absolute by the rules but may not be directly comparable
with a group session's scores; and the judge session uses the operator's own login with
isolation flags instead of a separate `~/saleor-judge/claude` config directory (D22). D23:
the judge is not part of the benchmark — its own cost and time are never added to the run's
usage, the helper-cost note, or any data-block field; only a §8 note records the JSON path
and the judge transcript's location.

#### Self-challenge prompt

```text
Honestly: do you see overstatements, inventions, assumptions, wrong or missing evidence, wrong line numbers, nitpicks, root causes counted twice, values that do not follow the values table, impact levels not based on the finding's own impact, evidence from another run, or missing findings (negatives and strengths) in any run and any metric? Anything else you see is wrong? Did you analyze the positive and the negative side of every difference, starting with why the run did it that way (does it make sense, does it follow a base rule, does it solve a problem others missed)? Did you level any contradicted answer as a blocker by type instead of by its impact? For every major: which existing safeguards, what remaining harm, and for whom? List each problem, fix it in the JSON, run the totals script again, and repeat the RULE-REPORT.
```

#### Why

- **All runs of one task × one runner in one context (or rounds of at least 3 runs), rated absolutely:** a missing piece is visible next to a run that has it. Every finding is still proven against the base repo, the task or the answers, never against another run.
- **Full read access to the base repos:** the proof is often outside the diff: where a payload is built, which input type a consumer sends, which validation already exists.
- **All repos of a run together:** the impact of a change in one repo can depend on the other repos. For example, an API change is major when the dashboard was updated with it, and a blocker when it was not.
- **Impact decides the level:** what matters is the impact of a finding itself, not whether something is missing or could be done better. A contradicted answer can have a sound reason (a base rule, a deliberate base design); the judge weighs it before leveling.
- **The run's answers, short and without meta information; no `report.md`, `agent-report.md` or BENCHMARKS.md for the judge:** the judge sees what each run was told (the run's reason, a basis for findings), but not the operator's scores, which hidden questions the run missed, or the agent's own claims about its work. That keeps the ratings free of bias.
- **Validator and self-challenge:** a first pass can contain wrong line numbers, overstated rules, nitpicks and root causes counted twice.
- **Clean config:** a method's plugin in the judge session would load that method's rules and bias the ratings toward it.
- **Judge folder:** a session started in the Rosetta repo loads the repo's `CLAUDE.md`, `AGENTS.md` and project skills (`.claude/skills/`), the same bias. A clean config does not stop that.

### Prompt — step 0.3, verification subagent

```text
You are verifying a coding-agent run. Do not change any code.
Inputs: <JUDGE_DIR>/<run_id>/ (diff files + agent-report.md), the task prompt, the checklist below, and the Q&A from the run protocol (every answer the programmer gave counts as a decision to check).
Spawn one subagent. The subagent must, for each checklist item and for each decision/promise the agent made in agent-report.md:
- find the exact place in the diff that implements it (file + hunk), or
- mark it NOT IMPLEMENTED if there is only a mention, a TODO, or nothing.
Return a table: item | status (implemented / partially / not implemented / not applicable) | evidence (file:line or "none").
Checklist:
<PASTE THE TASK CHECKLIST>
```

### Final table

Built by one command from the data blocks of all run reports:

```bash
python3 rosetta-benchmarks/saleor/scripts/collect-results.py --out rosetta-benchmarks/saleor/reports/summary.md --csv rosetta-benchmarks/saleor/reports/runs.csv
```

One per task. The assistant writes the judge's results into the data block of each run report (`report.md`). Merge-ready is the operator's decision; the judge's advice can only lead the operator to change it.

| Method | Runner | Time first pass | Time total | Usage first pass | Usage total | Hidden questions: asked / covered / missed | Follow-ups | Method steps | Verified in code | Diff score | Blockers / Majors / Minors | Strengths | Bonus | Merge-ready |
| --- | --- | ---: | ---: | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- |

**Verdict per method:**

- **Acceptable:** merge-ready = yes, Requirements coverage ≥ 4, and no blocking defects.
- **Preferred:** acceptable, with the fewest follow-ups, the shortest total time and the lowest usage. A method costing more than 1.5× the cheapest acceptable one is not preferred unless it is clearly better on quality.
- **Not acceptable:** everything else. Say so plainly.

## 7. Where results go

Everything goes into this folder in the Rosetta repo, on **one branch** (`benchmarks/saleor-v2`):

```text
rosetta-benchmarks/
├── BENCHMARKS.md                               # this document
├── SCORE-DIFFS.md                              # diff judge prompt
└── saleor/
    ├── EXPERIMENTS.md                          # the 32 runs + status
    ├── scripts/bench.sh                        # setup, reset, start, stop, health
    ├── scripts/session-usage.py                # token breakdown of one Claude Code or Copilot CLI session
    ├── scripts/score-diffs.py                  # totals from the diff judge's JSON
    ├── judge/                                  # diff judge decision history (maintainers only)
    ├── methods/<method>.md                     # one file per method: setup + each run (small/large × Claude Code/Copilot)
    ├── templates/                              # run report templates + metric definitions (README.md)
    ├── checks/
    │   ├── execute/small-task-execute.md       # how to execute the small-task test cases
    │   └── test-cases/small-task-test-cases.md # test cases for the small task
    ├── runs/<task>/<runner>/<method>/          # one folder per run: report.md, agent-report.md, tokens.md, <repo>.diff, operator-check/ (+ plan.md for Baseline)
    └── reports/                                # diff judge JSON, summary tables
```

`<task>`: `small-storage-conditions` · `large-age-restriction`. `<runner>`: `claude-code` · `copilot`. `<method>`: `baseline` · `grill-with-docs` · `superpowers` · `spec-kit` · `aws-ai-dlc` · `rosetta-flow` · `rosetta-light` · `rosetta-skills`. The Rosetta run folder is `rosetta-flow`; the `method` field in its report stays `rosetta`.

## 8. How to improve the benchmark

1. Repeat each experiment several times (at least 3 per cell), so one lucky or unlucky run doesn't decide the result.
2. Add a set of runs with an Opus-class model instead of Sonnet (Claude Code: Opus 5.5, medium) to check that the ranking holds.
