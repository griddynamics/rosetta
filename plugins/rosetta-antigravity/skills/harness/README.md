# harness

Turns "I wrote it" into "I ran it", and work done by hand once into work the agent does every time: designs the executable apparatus — callable actions, an isolated environment, the skills, subagents and hooks themselves, or the automation that runs them unattended — that lets a coding agent actually exercise what it changed.

Builds what the AI needs to run and check your system: command-line and MCP actions, dev containers, skills, subagents, workflows, hooks, and unattended automation. Encoded once, proved on every run.

## Why it exists

Without it an agent has no way to run or observe its work, so "done" silently degrades to "compiles and unit tests pass." Left to plain judgment a model will wrap one command per API endpoint, mock every external dependency because that feels safe, dump raw logs that flood context, author a skill it never once triggers, and wire an unattended agent that executes whatever an issue body tells it to. This skill forces classify → discover → HITL-approve a specification → build → prove by execution → record an inventory. Encoded once, so it is faster; proved every time, so it is better.

## When to engage

Model-invocable, no `disable-model-invocation`. Auto-activates on the description's keywords when something must be run, observed, validated, or stopped from being done by hand again, and the means do not exist. Actor: orchestrator/top-agent — it gates with HITL and hands off. Prereqs in `<core_concepts>`: Rosetta prep steps complete, `USE SKILL hitl`, `orchestration`, `load-project-context`. Scope is what the agent runs to work and to verify, locally and unattended. Unit-test frameworks, production tooling and load testing are out.

## How it works

`SKILL.md` is a router, not a builder. `<process>` runs nine steps: classify the gap → discover existing assets from `ARCHITECTURE.md`/`TECHSTACK.md`/`DEPENDENCIES.md`/`CODEMAP.md` → propose placement in the repo's own conventions → load the matching asset → write the specification to FEATURE PLAN folder → HITL gate → build → prove by executing → write the `## Harness` inventory into `ARCHITECTURE.md`.

| Kind | Gap | Asset → covers |
| --- | --- | --- |
| ACTIONS | cannot act on or observe a running service | `cli-mcp-scripts.md` — delivery shape, encapsulation, action granularity, output contract, environment boundary |
| ENVIRONMENT | cannot run it locally at all | `devcontainers.md` — runnable set, artifacts, safe/unsafe dependency triage, six containment options, HITL gates, cold-start proof |
| PROMPTING | cannot author or prove a coding-agent skill or subagent | `prompting.md` — block palette in five clauses, container rules, boundaries, build loop · `prompting-writing.md` — line-level craft, model defaults to write against, review protocol · `prompting-proof.md` — fixture, one trigger per invariant, evaluator ladder, repeats, baseline |
| HOOKS | behavior must hold every time regardless of the model | `hooks.md` — capability classes, hook-or-prompt, per-agent contract traps, evidence logs to grep, `tester.js`, safety, proof · `references/hooks/` — seven verified per-agent contracts, working configs, live-run logs |
| AUTOMATIONS | nothing guards changes or advances work items unattended | `automations.md` — prevention vs autonomous execution, substrate resolution, the state model, triggers, runtime, loud failure, proof · `automations-security.md` — trust boundary, least privilege, audience, the guardrail starter |

`references/configure/*.md` carries per-coding-agent formats, locations, and feature support; the `target agent` block routes to it. `scripts/tester.js` is the universal hook probe.

PROMPTING and HOOKS both target **AI coding agents** — Claude Code, Codex, Cursor, Copilot, Windsurf, Antigravity, Devin — not prompts or callbacks in general.

Customizing what the plugin already ships is routed per artifact, because repository prompts override the plugin and the user must see one, not two: a skill, subagent, workflow or command is copied down and customized via PROMPTING; a rule is never copied, a new one is written; a hook is disabled by the user and recreated in the repository; a small fix goes terse into `CONTEXT.md`, `ARCHITECTURE.md`, or `AGENTS.md`/`CLAUDE.md`. Placement is per coding agent, so it routes through `references/configure/`.

Kinds compose. ACTIONS, ENVIRONMENT, HOOKS and AUTOMATIONS hand implementation to `coding-flow`. PROMPTING authors text and scripts inline — step 7 says so explicitly, because that flow's reviewer and validator phases duplicate the harden and prove steps the prompting assets already own. An automation's router prompt is itself authored through the PROMPTING assets.

## Mental hooks & unexpected rules

Actions and environment:

- `"make an agent's work runnable, provable, and repeatable — then prove it by running it"` — a spec without an executable is half-delivered.
- `"One action = smallest MEANINGFUL business outcome, not an endpoint wrapper."` and `"verify by attempting the call, not by reading config."` — proof by execution, never by inspection.

Prompting:

- `"A skill is a contract: when I run, what I read, what I do, what I refuse, what done means."` — the frame; blocks are grouped by clause, not by topic.
- `"Anything carrying procedure, capability, knowledge, or scripts is a SKILL. Always."` with `"A SUBAGENT is a context placeholder holding a non-specialized proto-role"` — there is no skill-versus-subagent decision to make.

Hooks:

- `"Prompts persuade. Hooks enforce."` — the whole reason the kind exists; a rule is advice, a hook is a gate.
- `"widening one is inert"` and `"Use a fixed message."` — a matcher wider than the script's filter never fires, and a deny reason that quotes its match leaks it.
- `"A post-execution event cannot block. The tool already ran."` — and user-facing text and model-facing text are different fields, so the wrong one reaches nobody.
- `"One agent has no structured-output channel at all and blocks by writing to stderr and exiting 2."` — the wire contract differs per agent, so a hook proved on one is not proved on the rest. The live-run logs ship as grep targets, never whole reads; `tester.js` dumps every environment variable, secrets included.

Automations:

- `"Terminal state is never the input state."` — re-processing becomes structurally impossible rather than merely discouraged, and a flow whose only visible output is the end result has nothing to intervene in.
- `"The claim into the working state is the concurrency lock."` and nothing loads from a working state, so a crashed run parks visibly instead of looping. `"Trigger is a doorbell"` — dropped events strand nothing.
- `"'Internal' is not private."` — an internal repository is public to the whole organization; the actor being internal or external changes nothing, only the damage does.
- `"Guardrails must live outside the agent's write reach. Branch protection, or the equivalent in the substrate, is the mitigation. The prompt asking nicely is not."`

Across all five: `"Written ≠ delivered."` and `"the user sees one, not two"` — the rule that decides every customization route.

## Invariants — do not change

- Frontmatter `name: harness` must equal the folder name and matches the registry entry in `docs/definitions/skills.md` (plain list, `- harness`).
- Frontmatter `description` is the ONLY surface visible before the skill loads — it carries every activation trigger and must stay short and keyword-dense. It names `pipelines` although the kind is AUTOMATIONS, and `faster` although no kind is named that: both are routing keywords for how people actually ask, not taxonomy. `SKILL.md` deliberately has no `<when_to_use_skill>` for that reason (same omission as `orchestration`); do not add one back as a trigger list.
- Asset filenames are referenced by exact path from `<process>` step 4; renaming any breaks the router.
- The `## Harness` section name in the target repo's `ARCHITECTURE.md` is written by `SKILL.md` step 9 alone. The assets deliberately carry no `<registration>` block — do not reintroduce one, it would fork the definition.
- Step 7's per-kind clauses are load-bearing: without the PROMPTING exemption and the AUTOMATIONS split (definition through the flow, router prompt through the prompting assets) the router contradicts itself for two of its four kinds.
- Redaction-by-default plus `sensitive-data`-gated `--show-secrets`, and the local/isolated default with an HITL gate for shared environments, are user-approved decisions, not defaults to relax.
- `references/hooks/*` is a copy of the repo's `docs/hooks/` evidence set with prose paths repointed and the unshipped `.jsonl` pointers dropped; JSON payload captures are verbatim run evidence and must not be edited. `references/hooks/<agent>/hooks.json` points at `${CLAUDE_PLUGIN_DIR}/skills/harness/scripts/tester.js` — moving the script breaks all seven.
- The `<starter>` block in `automations-security.md` is a runtime artifact copied into a target repo's router prompt, not instructions this skill's executor follows. Only the alert channel and forge command are meant to be adapted; the threat list, the no-exemption-for-framing rule, and the non-public-findings section are not.
- `references/configure/*.md` is now the SOLE home of the per-coding-agent guides, reached with `APPLY SKILL FILE`. The plugin-root `configure/` folder and the `READ CONFIGURE` alias were both retired in the five-plugin split; edits land here and nowhere else.
- `RECOMMEND USE SKILL harness` pointers in `testing/SKILL.md` and `coding/SKILL.md`, and `coding-agents-prompt-authoring/references/pa-adapt.md` (`USE SKILL harness`), are this skill's inbound couplings; renaming it needs matching edits there.
- Alias grammar follows `docs/schemas/skill.md`: `APPLY SKILL FILE` for this skill's own assets and references (never carries a skill name), `USE SKILL` for siblings, `USE FLOW <name>.md` for the workflow.

## Editing guide

Safe to change: wording inside `<core_concepts>`, `<pitfalls>`, and the asset bodies, as long as the action-granularity rule, the output contract, the safe/unsafe criteria, the containment list, the five-clause frame, the container rules, and the state-model invariants survive. Handle with care: the nine `<process>` steps (the HITL gate at 6 and the proof at 8 are why the skill works), the asset paths, and the `## Harness` section name.

Routing for new content: the callable surface → `cli-mcp-scripts.md`; running the system locally → `devcontainers.md`; what a skill or subagent is assembled from → `prompting.md`; how its lines are written → `prompting-writing.md`; how it is executed and asserted → `prompting-proof.md`; hooks and per-agent wire contracts → `hooks.md` and `references/hooks/`; unattended work and its state model → `automations.md`; anything about trust, privilege, or disclosure → `automations-security.md`; per-coding-agent specifics → `references/configure/`. A genuinely new harness kind belongs in a new asset plus one classification branch in step 1 — never inlined into `SKILL.md`.

The assets are held to the rules the prompting ones teach: layered lines, no meta-explanation, nothing a competent model already knows. An edit that adds a "why this section exists" paragraph fails `prompting-writing.md`'s own `<cut>` list. Adding blocks to the prompting palette is the common temptation and usually wrong — the palette is picked from, not enumerated. The same applies to the automations asset: it teaches the decisions and the invariants, and hardcodes no state names, no tracker, and no substrate.

Precedent worth reading before editing: `tests/e2e-tests/*` and `docs/manual-tests/*.md` for PROMPTING; and for AUTOMATIONS this repo's own working implementation — `docs/AUTOMATION-ARCHITECTURE.md`, `.github/workflows/repo-{triage,analysis,plan,implement}.yml`, the router prompts in `.github/prompts/`, and `.github/scripts/{check_trace,scrub_trace}.py`. That implementation is where the state-model invariants were measured; it is one project's answers, not the shape the asset prescribes.
