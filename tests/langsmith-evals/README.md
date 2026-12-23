# Rosetta evals on LangSmith

Runs Rosetta's `/coding-flow` on Claude Code and Codex inside LangSmith sandboxes and
publishes the result as a LangSmith experiment. [Curiocity](../../src/curiocity/README.md)
still drives the agents and answers their questions; [Harbor](https://docs.langchain.com/langsmith/harbor-integrations)
runs it once per trial in a clean sandbox and reports to LangSmith.

It sits next to the existing Curiocity cases in `tests/e2e-tests/` and does not replace
them. To adopt it: follow [Setup](#setup) once per workspace, then [Run](#run). To cover
another feature or fixture, [add a task](#add-a-task); no harness code changes.

| Path | What it is |
| --- | --- |
| `run_eval.py`, `job.yaml`, `report.py` | Start a run, the Harbor job it runs, the token table |
| `rosetta_harbor/` | Harbor agent and environment, the in-sandbox driver, per-session rows |
| `tasks/<task>/` | One eval task: instruction, Curiocity prompts and answers, verifier |
| `snapshot/` | Builds the sandbox snapshot (toolchain only) |
| `setup_workspace.py`, `setup_evaluators.py`, `evaluators/` | One-time workspace setup: eval key, model configurations, evaluators |

## Where LangSmith fits in the 10-step flow

| Step | What happens | Where it runs here | LangSmith feature |
| --- | --- | --- | --- |
| 1. Preparation: remove API keys, check ports | Each trial boots a new sandbox from a snapshot that holds no keys. | `snapshot/`, `rosetta_harbor/environment.py` | Sandboxes, snapshots |
| 2. Fresh agent session | Curiocity starts the agent CLI in a new workspace. | `sandbox_driver.py session impl` | Coding-agent tracing |
| 3. Install Rosetta + LangSmith, check exactly 2 plugins | Rosetta comes from a Git mount at the ref under test; the LangSmith tracing plugin comes from the snapshot. | `sandbox_driver.py prepare` | Git mount; feedback `plugins_exactly_two` |
| 4. `/coding-flow implement <FEATURE>` | Curiocity types the prompt. | `tasks/*/curiocity/impl.prompt.md` | Dataset example = the task |
| 5. Curiocity answers questions | Curiocity's question answering, from `qna.md`. | Curiocity | LLM Gateway (Curiocity's own model calls) |
| 6. Verification questions | Not implemented. See [Limitations](#limitations). | | |
| 7. Fix issues | Part of the implementation session: the flow's own review and validation phases. | Curiocity | |
| 8. E2E UI + API tests in a NEW session | A second Curiocity session on the same workspace writes `E2E-REPORT.md`. | `sandbox_driver.py session e2e` | Tracing; feedback `e2e_session_pass` |
| 9. Fix issues | A third session, only when step 8 reported FAIL. | `sandbox_driver.py session fix` | Tracing |
| 10. LLM judge in a NEW session, publish | The Harbor verifier builds, boots and probes the app, then makes one fresh judge call. | `tasks/*/tests/verify.py` | Experiment feedback; LLM Gateway |

Tokens: the token counts on each experiment run are the agent tokens of the
implementation session plus the fix session (steps 1-7 and 9). Each step's own numbers
are in the run's `agent_metadata` output, and `report.py` prints them as a table.

## How it works

```
run_eval.py (your machine, repo venv/)
  └─ harbor run --plugin langsmith          dataset + experiment + feedback + tokens
     per trial → LangSmith sandbox from snapshot "rosetta-eval-toolchain"
        /mnt/mounts/rosetta   ← Git mount of the Rosetta repo at the ref under test
        CuriocityAgent        prepare → session impl → session e2e → (session fix)
        verifier              tests/test.sh → /logs/verifier/reward.json
  every agent session → LangSmith tracing plugin → coding agent "rosetta" (Production)
  every model call    → the workspace LLM Gateway → saved model configuration → provider
```

- **Snapshot** (`snapshot/`): the toolchain only. Claude Code and Codex CLIs at pinned
  versions, a Curiocity build from this repository, both LangSmith tracing plugins, JDK 17.
  Rebuild it when Curiocity or a CLI version changes.
- **Git mount** (`rosetta_harbor/environment.py`): the Rosetta under test. `--ref` picks
  the branch or tag. No snapshot rebuild is needed to test another ref.
- **Agent** (`rosetta_harbor/agent.py`, `rosetta_harbor/sandbox_driver.py`): a Harbor agent
  that runs Curiocity in the sandbox, one Curiocity run per session.
- **Verifier** (`tasks/rosetta-health-endpoint/tests/`): writes one number per metric.
  `reward` is the judge score when `build_tests_pass` and `api_health` both pass, else 0.
- **Per-session rows** (`rosetta_harbor/steps.py`): Harbor publishes one run per trial.
  To get a row per session, the agent creates a row before each session and, when the
  session ends, copies its trace from the tracing project under that row. The original
  trace stays under the `rosetta` agent.
- **LLM Gateway**: the agents and Curiocity call `custom/rosetta-<model>` model
  configurations saved in the workspace. Each one names a provider model and the
  workspace secret that authenticates it. A sandbox receives one workspace-scoped
  LangSmith key and never a provider key.

## Setup

Prerequisites: the repository `venv/` (Python 3.12), the `langsmith` CLI signed in to the
target workspace, and a workspace with Sandboxes and LLM Gateway enabled.

```bash
venv/bin/pip install -r tests/langsmith-evals/requirements.txt
cp tests/langsmith-evals/env.template tests/langsmith-evals/.env   # set LANGSMITH_WORKSPACE_ID

# Once per workspace: creates the eval key, the model configurations and their price
# entries, then smoke-tests the configurations.
venv/bin/python tests/langsmith-evals/setup_workspace.py
# Once, and again after a Curiocity or CLI version change.
venv/bin/python tests/langsmith-evals/snapshot/build_snapshot.py
# Once per workspace: the raven-1 thread evaluators and the LLM judge.
venv/bin/python tests/langsmith-evals/setup_evaluators.py
```

`setup_evaluators.py` (run it after the first eval, so the datasets exist; it is safe to
re-run) registers the evaluators in LangSmith, see [Evaluators](#evaluators).

`setup_workspace.py` expects these to exist in the workspace already:

- workspace secrets `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` with the provider keys. To
  send model calls to an OpenAI- and Anthropic-compatible gateway instead, set
  `ROSETTA_UPSTREAM_GATEWAY_URL` and `ROSETTA_UPSTREAM_SECRET_NAME` in `.env`
  (see `env.template`);
- a coding agent named `rosetta`, which receives the session traces.

The script ends with one small call per model configuration and prints the HTTP status
of each, so a wrong secret or URL shows up here and not in a 25-minute run.

`.env` is gitignored. Never commit keys or workspace ids.

## Run

```bash
venv/bin/python tests/langsmith-evals/run_eval.py                      # Claude Code and Codex
venv/bin/python tests/langsmith-evals/run_eval.py --harness codex
venv/bin/python tests/langsmith-evals/run_eval.py --quick              # implementation session + verifier only, about 10-15 minutes
venv/bin/python tests/langsmith-evals/run_eval.py --ref my-branch --attempts 3
venv/bin/python tests/langsmith-evals/report.py tests/langsmith-evals/jobs/<job-name>
```

`run_eval.py` starts Harbor with a clean environment: variables such as `ANTHROPIC_*`
and `OPENAI_*` from your shell are dropped, so no personal key reaches a sandbox.

Where to look in LangSmith:

- **Datasets & Experiments → `rosetta-e2e`**: one row per task. Each run makes one
  experiment per harness, `<run-name>-claude-code` and `<run-name>-codex`, with one
  feedback score per verifier metric. Select both to compare the harnesses.
- **Datasets & Experiments → `rosetta-e2e-steps`**: one row per agent session (`impl`,
  `e2e`, `fix`) in the experiments `<run-name>-<harness>-steps`. A row holds that
  session's tokens, cost, turns, answered questions and Curiocity evaluator results.
  Open a row to see the session's full trace.
- **Agents → `rosetta` → Production**: one thread per agent session. Filter by metadata
  `harness`, `rosetta_step` (`impl`, `e2e`, `fix`), `rosetta_ref`, `harbor_job`, `harbor_trial`.
- **Tracing project `gateway`**: every model call made through the LLM Gateway.

## Evaluators

Three places score a run. All of them show in LangSmith.

| Evaluator | Runs where | Scores | Where to see it |
|---|---|---|---|
| Verifier checks (`tests/verify.py`) | In the sandbox, after the sessions | `build_tests_pass`, `api_health`, `ui_build`, `plugins_exactly_two`, `rosetta_hooks_fired`, `e2e_session_pass`, `judge_score`, `reward` | `rosetta-e2e` experiments. Each score's comment holds the check's output; the comment on `judge_score` is the judge's rationale. |
| `session_judge` (LLM-as-judge) | In LangSmith, on every row of a new experiment in `rosetta-e2e-steps` | `session_judge` 0-1 with a comment | Dataset `rosetta-e2e-steps` → Evaluators. Prompt: `evaluators/session-judge.prompt.md`. It reads the row's prompt, status, Q&A and workspace diff. |
| `rosetta-session-profile`, `rosetta-session-quality` (raven-1) | In LangSmith, on each thread of the tracing project once it goes idle | `work_type`, `outcome`, `main_blocker`; `followed_rosetta_workflow`, `asked_before_assuming`, `verified_with_tests`, `stayed_in_scope`, `efficiency` | Agents → `rosetta` → Production → Threads, and the Online Evaluators tab. Open a thread's feedback and click **Show evidence**. |

The questions for the raven-1 evaluators are in `setup_evaluators.py`. raven-1 is
LangSmith's trajectory model: it reads the whole thread (messages, tool calls, tool
results) and answers typed questions with evidence. An organization admin turns it on
under Settings → AI Features. It does not backfill: only threads that go idle after the
evaluator was created are scored.

## Add a task

Copy `tasks/rosetta-health-endpoint/` and change:

- `instruction.md`: the feature request.
- `curiocity/qna.md`: how Curiocity should answer the agent's questions.
- `curiocity/*.prompt.md`: the prompt of each session.
- `tests/verify.py` and `tests/evaluation.md`: the checks and the judge rubric.
- `curiocity/case.json`: the `test-library/` archive the first session starts from, and
  the Curiocity evaluators of each session.
- `task.toml`: name and timeouts.

Then run it with `run_eval.py --task <name>`. Each task becomes one example in the
task dataset and up to three examples in the per-session dataset.

`qna.md` and `evaluation.md` of the health-endpoint task are copied from
`tests/e2e-tests/coding-rosetta/`.

## Limitations

- **Step 6 is not implemented.** Curiocity has no "verification questions" step: it
  answers what the agent asks and does not ask follow-up questions of its own.
- **The eval key has the workspace default role.** `setup_workspace.py` creates a
  service key without a narrower role. Give it a least-privilege role where the plan
  allows custom roles.
- **Codex prints a model-metadata warning** for `custom/...` model ids and uses fallback
  metadata. The sessions run.
- **Claude Code traces are routed by project name.** With the tracing plugin version in
  the snapshot, `LANGSMITH_AGENT_ID` alone sent traces to the plugin's default
  `claude-code` project, so the driver sets `CC_LANGSMITH_PROJECT=<agent>-production`.
  Codex traces are routed by `LANGSMITH_AGENT_ID`.
- **Session traces in the experiment are copies.** The tracing plugins can send a trace
  to two projects (replicas), and the Claude Code plugin can nest a trace under an
  existing run, but not both: with replicas on, the plugin rewrites run ids per
  destination, parent id included, and the runs no longer attach to the row. The Codex
  plugin has no parent-run setting. So the host copies each session's runs under its
  row after the session. A copied run keeps the id of its source in metadata
  `copied_from_run`, and its tokens and cost are counted in both projects.
- **Two judges, different evidence.** `judge_score` comes from the verifier in the
  sandbox and reads the final workspace, both sessions and the repository rubric
  (`tests/evaluation.md`). `session_judge` runs in LangSmith on one session row and
  reads only that row (diff capped at 60,000 characters). Their scores are not the same
  measure.
- **`session_judge` calls the model directly.** It uses the same provider (or upstream
  gateway) and workspace secret as the model configurations, and does not pass through
  the workspace's LLM Gateway.
- **The Git mount can be slow.** `prepare` copies the plugin and the fixture from the
  mount with a time limit and falls back to a shallow clone. State field
  `rosetta_mounted` records which one was used.
- **Rosetta agent files are edited in the sandbox copy.** Rosetta's subagent definitions
  pin provider model ids. `prepare` rewrites them to the matching `custom/rosetta-<model>`
  gateway id. Nothing else in the plugin changes.
- **`rosetta_hooks_fired` is Claude Code only.** Curiocity's hook check has no Codex view.
- **Cost is on the traces, not on the experiment.** Curiocity has no price for
  `custom/...` model ids, so Harbor and the experiment report tokens only. Cost per
  session is on the traces: `setup_workspace.py` adds workspace price entries for the
  `custom/rosetta-<model>` ids, copied from LangSmith's built-in prices. The built-in
  map holds two conflicting entries for `claude-haiku-5-5`; the first one is used.
- **Codex runs with network access inside the trial sandbox.** Curiocity starts Codex
  with `--sandbox workspace-write`, which blocks network and local sockets. `prepare`
  turns network access on, because the agent must download Maven and npm packages and
  start the app to test it.
- **Codex's folder-trust dialog is answered by Curiocity** at the start of each session
  and counts as one answered question.

## Verified

Run on 2026-12-18 with Harbor 0.23.0, harbor-langsmith 0.4.2, langsmith 0.18.0,
Claude Code 2.1.353, Codex CLI 0.179.0, Curiocity 0.2.17, Rosetta `main` at `bc444e68`.
One trial per harness and run, so the numbers show that the pipeline works and are not
a comparison of the harnesses.

| Run | Harness | Model | Sessions | reward | Agent tokens, impl + fix |
| --- | --- | --- | --- | --- | --- |
| Full | Claude Code | `claude-sonnet-5-5`, effort low | impl, e2e (PASS) | 0.92 | 1,228,903 |
| Full | Codex | `gpt-6-luna`, effort medium | impl, e2e (PASS) | 0.83 | 3,159,552 |
| `--quick` | Claude Code | `claude-sonnet-5-5`, effort low | impl | 0.88 | 1,115,739 |
| `--quick` | Codex | `gpt-6-luna`, effort medium | impl | 0.92 | 3,392,121 |

Also checked on these runs: the Git mount serves the plugins and the fixture (in the
last two quick runs it timed out and the shallow-clone fallback was used); session
traces of both harnesses land in the agent's Production project with the metadata above
and with cost; model calls appear in the `gateway` project; each session is one row in
`rosetta-e2e-steps` with its trace, tokens and cost; `session_judge` scored session rows;
the raven-1 evaluators scored session threads of both harnesses.

Not run: model configurations that call the providers directly (the default). The runs
above used the upstream-gateway setting. The Codex full run predates the per-session
rows and the evaluators.
