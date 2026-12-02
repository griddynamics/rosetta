# Curiocity — Technical Solution Design (architecture.md)

**This document is self-contained and is the single source of truth for building Curiocity.** [`idea.md`](./idea.md) and [`poc.md`](./poc.md) are the historical concept/PoC records only — do not implement against them; everything binding from them is merged here. The **verified per-agent hook contracts remain separate and binding**: [`docs/hooks/claude-code.md`](../../../docs/hooks/claude-code.md), [`docs/hooks/codex.md`](../../../docs/hooks/codex.md) (repo root `docs/hooks/`) — implement hook payloads/registration against those files, not memory. Where this doc and any other file conflict, this doc wins (except the hook contracts, which win for hook wire formats).

**Audience:** the implementing model/engineer. This defines structure, interfaces, and contracts — not implementation detail.

---

## 1. What Curiocity Is

An evals/testing harness that drives interactive coding-agent CLIs (v1: **Claude Code**, **Codex CLI**) through a predefined prompt over a real PTY, consumes each CLI's native on-disk session transcript as the source of truth, auto-answers genuine questions via LLM, then scores each run with deterministic checks + an LLM judge and gates a CI pipeline on the aggregate.

- **Curiocity** = orchestrator: discovers cases, builds the trial matrix `(agent × case × repeat)`, dispatches workers, aggregates, reports, gates.
- **Curion** = worker: presides over exactly one trial (one case × one CLI × one repeat) in an isolated workspace, returns one verdict + metrics.

**Primary use cases:** CI/CD regression of the Rosetta plugin (install plugin → run case suite → verify skills/hooks/workflows behaved); benchmarking agents (with/without a plugin or MCP set); local authoring/debugging of cases, hooks, and prompts (single mode + inline mode).

**Non-goals (v1):** hosted service/dashboard; headless agent modes; multi-pane capture (seam reserved, see §16); managing agent CLI auth.

### Binding principles (carried into every design below)

| # | Principle |
|---|---|
| P1 | **Interactive TUI over PTY — never headless** (`-p`/`--print`/`exec`/SDK one-shot are forbidden). Interactive is the code path where plugins actually load; that is what we test. |
| P2 | **Auto-handle permissions** per agent profile (Claude: `--permission-mode auto` — the default; Codex: `-a never` + sandbox). **Model-capability caveat:** some models (e.g. Haiku) do NOT support auto mode and raise recurring un-clearable permission prompts under it — configs running such models must override to `acceptEdits` per case/profile. Permission prompts are noise; the agent's *own substantive questions* are answered (that's the harness working). |
| P3 | **A "question" is ONLY**: (a) a structured question tool (Claude Code `AskUserQuestion`), or (b) a genuine free-text question in the turn-final assistant message. **Never** ordinary tool activity (`TaskCreate`/`TaskUpdate`/`Skill`/`Bash`/`Read`/…). Violating this derailed a validated live run (harness injected "answers" to normal tool calls → 30-min run, zero deliverables). Hard rule; see §6 trigger table. |
| P4 | **Native trajectory (on-disk transcript) is authoritative**; the rendered screen is fallback evidence. Deterministic detection gates every LLM call (cost/latency bounded). |
| P5 | **Two model tiers**: `fast` for high-frequency classification, `workhorse` for replies + judging (role `judge` defaults to workhorse). Provider+model configurable per role. |
| P6 | **Repeat runs are a first-class feature, default N=1** (opt-in per case). Report distributions, not single numbers. |
| P7 | **Cost: track + warn, never abort** (aborting contaminates benchmark results). |
| P8 | **Machine-readable JSON + human Markdown output**; clean exit codes; platform-agnostic CI. |
| P9 | **Fresh session id per run**; agent CLIs are pre-installed and pre-authenticated by the user/CI — the harness never manages auth, and secrets are never written to disk or logged. |
| P10 | **The harness process must run unsandboxed** (validated: a sandboxed harness blocks agent writes under `$HOME`, and no transcript appears). `run`/`validate` preflight-check writeability of the agent home and fail fast with a clear message. |
| P11 | **Provisioning must not mutate global agent state.** Everything the harness installs (hooks, MCPs, plugins) is per-invocation or workspace-scoped (launch flags, `--settings` files, workspace config dirs). Global-mutating commands (e.g. `codex mcp add` against the user's `~/.codex`) are forbidden in v1 — they race under concurrency and pollute the user's real setup. If a future provisioning need cannot be workspace-scoped, the fallback is per-trial agent-home isolation (spike required; see §17). |

---

## 2. Locked Decisions

| # | Decision |
|---|---|
| D1 | **Single npm package** at `src/curiocity` (own `package.json`), bin `curiocity`, published for `npx -y curiocity@latest`; local dev via `npm run` scripts. Strict internal module boundaries (folder = future package). |
| D2 | **Fork-always Curions**: every trial runs in a child process (fork + IPC), even at `--concurrency 1`. One code path for debug and CI. |
| D3 | **Vercel AI SDK** (`ai` + `@ai-sdk/*`) for all harness LLM roles. New provider = dependency + config, no core change. |
| D4 | **One `run` command**; single/debug mode = filters (`--agent`, `--case`, `--repeats`, `--concurrency`, `--mirror`, `--no-evaluate`, …). No second code path. |
| D5 | **Static registries** for agents, evaluators, stats, reporters, combiners. Adding one = drop module in folder + one register line. Config references by name. (A registry is a typed map — not a plugin framework.) |
| D6 | **Evaluator pipeline**: cases declare named evaluators with params in `config.json`; the verdict combiner is a named registry entry. `evaluation.md` stays pure prose for the LLM judge. |
| D7 | **Inline (ephemeral) case**: `--prompt/--qna/--eval/--src` flags synthesize a one-case in-memory case flowing through the identical pipeline. |
| D8 | **Results = timestamped run dir** (raw per-trial JSON + suite summary + Markdown); `curiocity report <dir>` recomputes **stats + reporters + gate** from stored `TrialResult`s (the gatekeeper is a pure function of them) — it never re-runs agents or evaluators/judges. New stats/reporters/gate thresholds apply retroactively. |
| D9 | **Defaults**: suite runs → evaluate + cost + stats **ON**; inline runs → **OFF** (opt-in per flag). |
| D10 | **Mock agent** is a first-class scripted TUI fixture registered like a real agent; reference adapter + integration-test vehicle. |
| D11 | **v1 adapters: Claude Code + Codex CLI**, both first-class, both renderers of the same canonical specs (§5.2). Other CLIs (Copilot, Cursor, Gemini, Windsurf) are future adapters behind the same interface (hook contracts for several already verified in `docs/hooks/`). |
| D12 | **`microsoft/node-pty`** (canonical upstream). Native build at install — document toolchain prerequisite (Xcode CLT / build-essential) for npx users and CI images. |
| D13 | **Precedence**: built-in defaults < top-level config < per-case `config.json` < CLI flags. Provisioning: top-level = defaults; per-case merges by name (same name = override, new = add). |
| D14 | **Setup/teardown scripts**: `setup: []` top-level + per-case are **concatenated** (top-level first); run via execa with `cwd = workspace` and `CURIOCITY_*` env. Setup failure → trial status `setup-error` (never judged, never counted as agent failure, excluded from score statistics). `teardown: []` always runs, even on failure. |
| D15 | **Initial prompt is a launch argument** (validated mechanism; auto-submits on start for both v1 CLIs). The harness *types* into the PTY only for: startup dialogs (deterministic patterns), answers to questions (P3), and session termination. Typed input uses the profile's `submit` sequencing and respects backpressure (§4). |
| D16 | **Case matrix keys** are agent ids and case folder names; every trial gets a fresh workspace, fresh ctrl dir, fresh session id — no cross-trial sharing of any mutable state (see P11). |
| D17 | **Agent adapters vs universal** prefer agent adapters to read specific to agent artifacts and convert to normalized format. Universal functions are only allowed if it is clearly and easily possible, which in turn are called from adapters for reusability. |

---

## 3. Package & Repo Layout

Lives in this repo at `src/curiocity/`, self-contained:

```
src/curiocity/
  package.json            # name: curiocity, type: module, bin: { curiocity: dist/cli.js }
  tsconfig.json
  src/
    cli/                  # commander program; commands: run, report, validate
    config/               # zod schemas, loaders, precedence merge
    cases/                # discovery (--source), validation, ephemeral case builder
    orchestrator/         # matrix builder, bounded pool, gatekeeper (exit codes)
    curion/               # child-process entry + trial lifecycle state machine
    terminal/             # node-pty + @xterm/headless; pane-ready TerminalSession
    interaction/          # stall detector, turn loop, question policy, input typing
    agents/               # registry + AgentAdapter impls: claude-code/, codex/, mock/
    evaluators/           # registry + built-ins: file-exists, command, llm-judge, trajectory-check
    stats/                # registry + built-ins: score-stats, pass-rate, stability, cost, time
    reporters/            # registry + built-ins: json, markdown
    llm/                  # AI SDK role router (fast/workhorse/judge), provider map, pricing, cost meter
    results/              # run-dir store, trial/suite JSON schemas (zod), loader for `report`
    shared/               # trajectory schema, IPC message types, logger, errors, utils
  test/
    unit/                 # parsers, stall detector, merge, evaluators (fixture-driven)
    integration/          # full fork+PTY loop against the mock agent
    fixtures/             # recorded transcripts, mock-agent scripts, sample cases
```

**Tooling:** TypeScript (strict), ESM, Node ≥ 20. `tsx` for dev (`npm run dev`), `tsup` to build `dist/`, `vitest` for tests. Scripts: `dev`, `build`, `test`, `test:integration`, `lint`, `smoke` (mock-agent end-to-end, no tokens).

**Dependency rules (enforced by convention + review):**
- `agents/ evaluators/ stats/ reporters/` import only from `shared/`, `results/` types and constants, + their registry types. Core never imports a concrete adapter except through a registry.
- `orchestrator/` talks to `curion/` **only** via IPC message types in `shared/ipc.ts`.
- `cli/` is the only module that reads argv; `config/` is the only module that reads config files.

---

## 4. Runtime Topology

```mermaid
flowchart LR
  CLI[cli: run] --> CFG[config merge] --> MX[matrix agent×case×repeat]
  MX --> POOL[bounded pool p-limit]
  POOL -->|fork + TrialSpec| C1[Curion child]
  POOL -->|fork + TrialSpec| C2[Curion child ...]
  C1 -->|PTY| AG[agent CLI]
  C1 -->|IPC: status/log/qna/result| POOL
  POOL --> AGG[aggregate + stats] --> REP[reporters] --> GATE[exit code]
```

- **Orchestrator (parent):** builds the trial matrix, runs a bounded pool (`--concurrency`, default `min(4, cores-1)`), forks one Curion per cell, streams IPC events, aggregates `TrialResult`s, runs stats + reporters, decides exit code. Enforces per-trial wall-clock timeout (kills the child process tree → status `timeout`). Never an unbounded fan-out (bounds CPU, file handles, PTYs, LLM rate limits).
- **Curion (child):** `curion/main.ts` entry. Receives one `TrialSpec` message, runs the full trial lifecycle (§7), writes its own trial artifacts into the results dir, sends a final `result` message. All LLM calls for QnA and judging happen in the child — the parent's event loop stays hot (see PTY rules below).
- **IPC protocol** (`shared/ipc.ts`): parent→child `{type:'spec', spec: TrialSpec}`; child→parent `{type:'status'|'log'|'mirror'|'qna'|'result'|'fatal', …}`. `mirror` frames stream raw PTY output when `--mirror` is on. All messages zod-validated.
- **Secrets — explicit mechanism, not an assumption:** the orchestrator resolves LLM keys at startup (§12) and holds them in memory. Curions are forked with a **deny-listed `env`**: the FULL parent env is passed through (so toolchains the case/agent may shell out to — `JAVA_HOME`, `MAVEN_OPTS`, `GOPATH`, … — work exactly as in a normal shell), MINUS provider secret vars matching `ANTHROPIC_*`/`OPENAI_*` (case-insensitive). Keys also travel to the child **inside `TrialSpec` over IPC**. **Global API-key allowlist (exact-match exception):** `AGENT_API_KEY_ALLOWLIST` (`orchestrator/env.ts`) = `{ANTHROPIC_API_KEY, OPENAI_API_KEY}` — these two are exempted from the `ANTHROPIC_*`/`OPENAI_*` strip, let through the child env directly, and, via `filterAgentEnv` (`src/agents/launch.ts`), forwarded to the agent PTY **irrespective of adapter**, exempt from any `envRemove` glob (§5.2). Rationale: in CI there is no interactive OAuth session, so the harness must forward the key for the agent to authenticate; the same child env feeds the harness's own judge/QnA LLM calls (`resolveKeys` reads the child `process.env`). The exemption is exact-match only — every OTHER var matching the `ANTHROPIC_*`/`OPENAI_*` prefixes is stripped. A near-miss like `MY_ANTHROPIC_API_KEY` does not start with either prefix, so it is not touched by the strip at all — like any other non-provider var (e.g. `GITHUB_TOKEN`), it simply passes through. `assertNoProviderSecrets` re-checks the built env as defense-in-depth and throws `SECRET_LEAK` if the strip logic itself ever regresses. The agent PTY env is then constructed separately per profile (§5.2 `buildLaunch` + `envRemove`). **Deliberate trade-off:** every OTHER secret already present in the parent environment (`AWS_*`, `GITHUB_TOKEN`, `GOOGLE_APPLICATION_CREDENTIALS`, …) is intentionally passed through unmodified — the harness is meant to behave like a normal shell/CI step, not a secret vault; only the two provider-key families the harness itself forwards for agent auth are singled out. Keys are masked in all logs.

**PTY / event-loop rules (binding — these prevent a validated deadlock class):**
- OS pipe/PTY buffers are finite: **always drain output while writing input** — never write-then-block without a concurrent reader (circular-wait deadlock otherwise).
- Respect stream backpressure: `write()` returning `false` → await `'drain'`; chunk large writes; never flood the PTY.
- Never run synchronous CPU-heavy work (transcript parsing, screen rendering, judge-payload assembly) on the loop that drains the PTY — in practice: that work lives in the Curion child, and even there off the hot read path.
- Handle/disable XON/XOFF terminal flow control so agent output is never silently paused.
- Process-per-Curion is the structural cure: one trial's CPU spike or full buffer cannot stall another trial's reader.

---

## 5. Core Interfaces

All in `shared/` or the owning module; shown abridged — implementer fills obvious details. Everything zod-schema'd at boundaries.

### 5.1 Registry (generic)

```ts
interface Registry<T extends { id: string }> {
  register(item: T): void;
  get(id: string): T;            // throws UnknownIdError with known-ids list
  list(): T[];
}
// instances: agentRegistry, evaluatorRegistry, statRegistry, reporterRegistry, combinerRegistry
// each folder's index.ts registers its built-ins; config refers by id
```

### 5.2 Agent layer: profile (data) + adapter (code)

```ts
interface AgentProfile {                 // from top-level config `codingagents`, zod-validated
  adapter: string;                       // registry id: 'claude-code' | 'codex' | 'mock'
  command: string; args: string[];       // template vars: {prompt}, {sessionId}, {workspace}, {ctrlDir}
  envRemove: string[];                   // glob patterns stripped from agent PTY env — except ANTHROPIC_API_KEY/OPENAI_API_KEY, exempt via the global AGENT_API_KEY_ALLOWLIST (§4)
  envSet?: Record<string, string>;
  agentModel?: string;                   // model the agent CLI itself runs (claude: --model X; codex: -m X); D13-mergeable, per-case override via agentModels map, CLI --agent-model <agent>=<model>. Cost policy: cheap tier for the majority of testing (claude: Sonnet 5.5 at LOW reasoning effort — supports auto permission mode, unlike Haiku; codex: gpt-6-luna); smarter/full-effort models only for final validation runs.
  agentEffort?: string;                  // reasoning effort — a SEPARATE dimension from the model, same D13/agentEfforts-map/CLI plumbing as agentModel. Rendered per adapter: codex `-c model_reasoning_effort="<v>"`; claude via its effort surface (verify mechanism empirically against the installed CLI; the Stop-hook payload reports `effort`, so record requested vs observed like agentModel). Adapter lacking an effort surface: warn + omit, never fail the trial.
  strategy: 'json-only' | 'screen-reader' | 'hybrid';
  readiness: { bannerPattern?: string; quietMs: number };  // TUI ready-for-input signal
  submit: 'enter' | 'paste+enter';       // key sequencing for typed input (some TUIs need paste mode)
  stall: { quietMs: number };            // "output settled" → escalate to turn/question checks
  freeze: { windowMs: number };          // default 10_000 — zero screen+transcript change → fail-safe (§6)
  dialogPatterns?: DialogRule[];         // deterministic screen patterns → keystrokes (trust/theme dialogs)
  models?: Partial<ModelRoles>;          // per-agent tier override
  captureStatusLine?: boolean;           // claude-code only: status-line JSON (live session cost) → <ctrlDir>/statusline.json on each UI render
}

interface AgentAdapter {
  id: string;
  /** Pre-spawn orchestration point. NOT free-form: composes the three standard steps below,
   *  in that order, over canonical specs. Adapters may run real commands inside a step
   *  (subject to P11: nothing global-mutating). */
  prepare(ctx: TrialContext): Promise<LaunchPlan>;
  /** Step 1 — render the canonical hook spec into agent-native registration
   *  (Claude: settings file + `--settings`; Codex: workspace .codex/hooks.json + feature/trust flags). */
  renderHooks(spec: CanonicalHookSpec, ctx: TrialContext): Promise<LaunchFragment>;
  /** Step 2 — materialize the merged ProvisionSpec (MCPs + plugins) natively, workspace- or
   *  session-scoped launch artifacts only (P11) — e.g. claude-code plugins render as a
   *  per-session `--plugin-dir` flag, MCPs as a workspace `.mcp.json`. */
  renderProvisioning(spec: ProvisionSpec, ctx: TrialContext): Promise<LaunchFragment>;
  /** Step 3 — command/args/env from profile templates (incl. envRemove filtering, session id). */
  buildLaunch(ctx: TrialContext): LaunchFragment;

  /** Resolve transcript source: ctrl-dir session-start payload (authoritative) or computed fallback. */
  locateTranscript(ctx: TrialContext): Promise<TranscriptSource>;
  /** Normalize one raw transcript line/chunk → internal TrajectoryEvent[] (dialect adapter). */
  parseEvents(raw: string): TrajectoryEvent[];
  /** Normalize a native stop payload → CanonicalStopSignal, then classify the turn. */
  classifyTurn(signal: CanonicalStopSignal): 'question' | 'done' | 'working';
  /** Detect a pending structured question in the trajectory tail (null if agent has none). */
  detectStructuredQuestion(events: TrajectoryEvent[]): StructuredQuestion | null;
  /** Optional: usage events for the whole session (main trajectory + responses the CLI writes elsewhere,
   *  e.g. Claude Code subagent transcripts). Without it the engine counts the main trajectory's usage events. */
  usageEvents?(events: TrajectoryEvent[], transcriptPath: string): TrajectoryEvent[];
  /** Extract the agent's own token usage from the trajectory (cost accounting). */
  extractUsage(events: TrajectoryEvent[]): AgentUsage;
  /** How to end the session cleanly (e.g. type `/exit`, send key). */
  terminate(session: TerminalSession): Promise<void>;
}
```

**Canonical control protocol (core-owned, identical for every agent).** The core — not the adapter — defines *what* is installed and *what comes back*; adapters only translate to/from the agent's native shape:

```ts
interface CanonicalHookSpec {            // core builds this once per trial
  sessionStart: { writeTo: string };     // → <ctrlDir>/session-start.json  (payload must include transcript_path, session_id)
  stop:         { appendTo: string };    // → <ctrlDir>/stop.jsonl          (payload must include last_assistant_message)
}
interface CanonicalStopSignal { sessionId: string; transcriptPath?: string; lastAssistantMessage: string | null }
type LaunchFragment = { args?: string[]; env?: Record<string,string>; files?: FileToWrite[]; commands?: string[] }
// LaunchPlan = ordered merge of the three fragments; core writes files / runs commands / spawns.
```

So the flow is the **same standard pipeline for every agent** — `ctrlDir → renderHooks → renderProvisioning → buildLaunch → spawn → session-start.json → … → stop.jsonl per turn` — and only the *rendering inside each step* is agent-specific. Both v1 CLIs happen to use Claude-style hook files with near-identical snake_case payloads, so these renderers/normalizers are thin; a future agent with a different mechanism still fits the same steps.

**Hook-coexistence contract (correctness precondition):** the harness's capture hooks MUST be additive to the hooks of the plugin under test (Rosetta registers its own hooks — whatever the live plugin manifest declares, currently `SessionStart`-only — if injection replaced them, the harness would be testing nothing). Claude's `--settings` file is an additional settings layer that merges alongside existing user/project/plugin hooks (validated in the PoC); Codex's workspace `.codex/hooks.json` is a distinct config location from plugin-bundled hooks. Each adapter's integration test MUST assert both hook sets fired in one session (capture files present **and** plugin hook effects visible in the trajectory).

An adapter MAY ship a built-in default `AgentProfile` (its registry `defaultProfile`) forming the D13 defaults layer, resolved at the orchestrator/spec seam by merging it **per-field under** the top-level `codingagents` config (adapter default < top-level config), so out-of-the-box runs (no config file) still reach that adapter's cells instead of skipping them.

`TrajectoryEvent` (internal schema, `shared/trajectory.ts`): `{ ts, kind: 'user'|'assistant'|'tool_call'|'tool_result'|'usage'|'lifecycle', name?, payload }` — the one shape evaluators/judges/stats consume regardless of agent.

### 5.3 Terminal (pane-ready)

```ts
interface TerminalSession {              // backed by node-pty + @xterm/headless
  readonly panes: Pane[];                // v1: exactly one primary pane
  readonly primary: Pane;
  write(input: string): Promise<void>;   // respects backpressure ('drain'); applies profile submit sequencing
  onData(cb: (paneId: string, bytes: string) => void): void;
  snapshot(paneId?: string): string;     // rendered visible screen (bounded grid), ANSI-free
  kill(): void;
}
```

Render, don't grep raw ANSI: PTY bytes feed the headless emulator; anything reading the screen reads a clean bounded snapshot (visible grid, not scrollback — keeps LLM fallback cost bounded).

**Submit rule (binding, validated live):** to submit typed input to claude/codex TUIs, write the message text, let it flush, then send the Enter sequence (`\r`) as a **separate PTY write** — never concatenated with the text. A combined `text\r` write is interpreted by the composer as a literal line feed / bracketed paste (newline inside the input box), NOT as submission. `submitLine()` implements exactly this two-write sequence for every submit mode.

**Bracketed paste (the `paste+enter` submit mode, precise definition):** for payloads that may contain `\n` (multi-line answers, long prompts), wrap the text in bracketed-paste markers so embedded newlines stay literal text in the composer, then submit with the separate Enter write:
```
write("\x1b[200~")  →  write(text /* may contain \n */)  →  write("\x1b[201~")  →  write("\r")
```
**`paste+enter` (the bracketed sequence above) is the default and the only mode used in practice — for ALL payloads, single-line included.** Both v1 TUIs enable bracketed paste, wrapping single-line text is harmless there, and one submit path means no content-inspection branching and no mis-classification failure class; the mock agent understands the markers too, so tests exercise the production path. `enter` (bare two-write sequence) remains profile-selectable only as a fallback. Raw keystrokes (dialog answers, arrow keys, bare `\r`, Ctrl+C) go through `write()` and are never wrapped.

**Mode is observed, not assumed (binding):** bracketed paste is a mode the *application* enables by emitting `ESC[?2004h` to the terminal (and disables with `ESC[?2004l`); the paste markers `ESC[200~`/`ESC[201~` are only meaningful while it is enabled. The harness IS the terminal side of the PTY, so `TerminalSession` tracks the app's current mode from its output stream — `@xterm/headless` parses DECSET and exposes `modes.bracketedPasteMode` — and `submitLine` wraps in paste markers **only while the app has the mode enabled**, transparently degrading to the plain two-write sequence otherwise. This replaces any static assumption: a TUI that never enables the mode (or a dialog state that temporarily disables it) automatically gets unwrapped input, with no profile knowledge required.

### 5.4 Evaluators & verdict

```ts
interface Evaluator {
  id: string;
  paramsSchema: z.ZodType;               // validated at config load, not at run time
  evaluate(ctx: EvalContext, params: unknown): Promise<EvalResult>;
}
interface EvalContext {                  // assembled by Curion after the run
  workspace: string;                     // final workspace dir
  workspaceDiff: string;                 // unified diff vs unzipped source
  events: TrajectoryEvent[];             // normalized trajectory
  qnaLog: QnaEntry[];
  caseFiles: { evaluationMd?: string; promptMd: string };
  agentId: string;
  models: ModelRouter;                   // for llm-judge
  exec: typeof execa;                    // for command checks
}
interface EvalResult {
  pass: boolean; score?: number; gate: boolean; details: string; cost?: Usage;
  confidenceLevel?: number;  // 0–100, SELF-REPORTED: the model's own estimate of how solid its conclusion is (would a re-run reach the same verdict?)
  perplexityLevel?: number;  // 0–100, MEASURED: 100 × (1 − 1/PPL) from token logprobs over the whole generated output (0 = every token near-certain; opposite polarity to confidenceLevel — higher = MORE uncertain); absent when the provider exposes no logprobs
}
// Both optional; absent = not measured. Populated by llm-judge (§11); external evaluators may report them per value (§11).
```

Built-ins — see §11 for semantics: `file-exists`, `command`, `trajectory-check`, `hook-transcript-check`, `llm-judge`.

**Verdict combiner** (registry `combiners`, default **`gated-mean`**): all `gate:true` results must pass, else verdict = fail with score capped (default cap 40); otherwise score = weighted mean of scored results vs `passThreshold` (default 60). `passThreshold` decides the **per-trial** verdict; suite gating is separate (§13).

### 5.5 Stats & reporters

```ts
interface Stat {      id: string; compute(group: TrialResult[]): StatBlock }   // pure reducer
interface Reporter {  id: string; render(suite: SuiteResult): ReportFile[] }
```

Stats run per `(case × agent)` group and suite-wide. Built-ins and definitions in §12.

### 5.6 LLM layer

```ts
type Role = 'fast' | 'workhorse' | 'judge';            // judge defaults to workhorse
interface ModelRouter {
  generateText(role: Role, req): Promise<{ text; usage; costUsd?; runnerVersion? }>;
  generateObject<T>(role: Role, req, schema: z.ZodType<T>): Promise<{ object: T; usage; costUsd?; runnerVersion? }>;
}   // costUsd/runnerVersion: only from a CLI-backed provider (claude-cli) — the runner's own bill
```

Backed by Vercel AI SDK; details, keys, pricing, cost meter in §12.

---

## 6. Interaction Engine

State machine (in Curion): `launching → ready → submitted → working ⇄ answering → completing → done` (+ terminal states `timeout`, `agent-crash`).

- **Readiness:** per-profile signal — banner pattern on the rendered screen and/or quiet period (`readiness`). The prompt itself is a launch arg (D15), so readiness mainly gates *typed* input (dialog answers, question replies, termination).
- **Deterministic first:** `dialogPatterns` clear known startup dialogs (trust / theme / MCP-consent) with fixed keystrokes. The **stall detector** — hash of screen snapshot + transcript mtime unchanged for `stall.quietMs` — is the *only* thing that can escalate to an LLM screen-read, and only for `screen-reader`/`hybrid` profiles.
- **Turn loop:** driven by Stop-hook signals (`stop.jsonl` appends) normalized to `CanonicalStopSignal` — never by timers alone.

**QnA trigger decision table (hard rules; the single defense against the validated derailing-bug class, P3):**

| Trigger observed | Condition | Action |
|---|---|---|
| Trajectory tail has a **pending structured question** (`detectStructuredQuestion` ≠ null, e.g. Claude `AskUserQuestion` tool_use awaiting input) | stall detector confirms the TUI is waiting | **workhorse** composes the answer from `qna.md` + question payload → typed reply (structured questions may not fire a Stop hook — this path exists precisely for that) |
| **Stop signal** arrives | **fast** model classifies `lastAssistantMessage` as *question* | **workhorse** composes free-text answer from `qna.md` + message + screen snapshot → typed reply |
| **Stop signal** arrives | classified as *done* (task delivered / nothing pending) | adapter `terminate()` → collect |
| **Stop signal** arrives | classified as *working* (e.g. continuation) | keep waiting |
| Stall fires, **no** Stop signal, **no** structured question | `screen-reader`/`hybrid` profile | fast model classifies the screen snapshot: input-prompt → workhorse reply; finished → terminate; thinking → keep waiting |
| **Freeze watchdog** fires (see below) | first window | run the checks above once (dialog patterns → structured question → Stop backlog → screen classification) |
| **Freeze watchdog** fires again | second consecutive window, still zero change | deterministic fail-safe: capture evidence (final snapshot + transcript tail), `terminate()`, trial status **`agent-hung`** |
| Anything else (tool calls, task updates, streaming output) | — | **never** inject input |

**Per-settled-screen detection (multi-gate / multi-part questions).** These checks run on **every settled screen** (each distinct screen+transcript state is one "episode", keyed by the change monitor); detection is **never latched off after the first answer**. A workflow that asks several questions across a run — sequential HITL gates (design → implementation), or one multi-part `AskUserQuestion` shown one question at a time — is handled as *answer → the reply advances the screen → observe the next settled screen → answer → … → Submit*. Re-answering the **same** screen is prevented by the episode gate (the just-answered screen stays the current episode until it actually changes), **not** by a one-shot flag. Deterministic dedup only — no per-question state, no hardcoded question text/tool names. Keystrokes are unambiguous **arrows + Enter** (never number shortcuts, which a free-form field would type as text); `Esc`/Cancel is avoided on multi-part prompts because it discards *all* answers. (See `docs/refactor.md` for the future inversion where a driver agent owns this loop via low-level tools.)

**Freeze watchdog (deterministic fail-safe).** Both v1 TUIs repaint continuously while working — spinners, letter-color changes, live token in/out counters — so a **byte-identical rendered screen AND a non-growing transcript for `freeze.windowMs` (default 10 s, per-profile configurable)** deterministically means the agent is *not* working: it is either waiting for input the harness missed or it is dead. It reuses the stall detector's machinery (screen hash + transcript size) with stricter criteria (zero change, not "settled") and a different consequence (fail-safe ladder, not classification). This is also the backstop for silent hook failure (e.g. Codex's strict validation disabling a hook — no Stop signal will ever arrive): the watchdog guarantees no trial waits forever on a signal that cannot come, well before the wall-clock timeout burns CI minutes.

Every answered exchange is appended to the QnA log `{type: 'structured'|'free-text', question, answer, ts}` (full audit trail — every typed reply is recorded). `qna.md` policy always includes a hard "if unsure, abort" fallback; the workhorse must obey deny-rules in it (e.g. "never approve deletes").

**Safety caps:** per-trial max turns + max wall-clock inside the child, in addition to the parent's timeout kill.

**Case controller.** A case may set `controller: {command, args?, timeoutSec?=28800}` (`interaction/controller.ts`). The engine then runs that program once per event — a new process each time, cwd = the case folder, its own process group, a JSON object on stdin, a JSON object on stdout — and keeps no state for it (the controller keeps its memory in a file, e.g. `<ctrlDir>/controller-state.json`).
- **Events.** `stop`: every Stop with a non-empty final message, in order, one call each (an empty one stays `working`, no call). `idle`: the first freeze window (after a pending menu, if any, went to the workhorse). `usage`: the reply to the controller's own `usage` action.
- **Input.** `{event, turn, lastMessage, backgroundTasks, sessionId, transcriptPath, workspacePath, ctrlDir, caseDir, qna[], timing{agentPureMs, harnessReactMs, elapsedMs}, harnessCostUsd, usageScreen?}`. `backgroundTasks` is the agent's running subagents/shells from the Stop payload (Claude Code `background_tasks`).
- **Actions.** `send {text, kind: answer|method-step|hidden-check|follow-up|post-prompt, meta?}`: type the text, close the turn, log it in the QnA log as `type: "harness"` with `kind`/`meta`. `wait`: type nothing, keep the turn open (the call time goes to the turn's `harnessPausedMs`). `end {status?}`: `/exit`, outcome `done`, `status` kept in `trial.controller.status`. `usage`: the adapter captures its usage screen (claude-code: `/usage`, Esc), then the controller is called again with `event: "usage"`. Every action may carry `costUsd` (the controller's own LLM cost) → `cost.controllerCostUsd`, `trial.controller.calls[]` keeps each call's event, action and duration.
- **What it replaces.** With a controller, final-message Stops never reach the fast classifier, the completion marker or the free-text workhorse, and a screen is never classified. AskUserQuestion menus still go to the workhorse + `qna.md`; their answers reach the controller in `qna[]`.
- **Watchdog.** After every controller call the change monitor and the episode flags reset, so controller time never counts as idle and a long call never ends in `agent-hung`. `maxTurns` stays the backstop.
- **Failure.** A nonzero exit, output that is not one valid action, or a call over `timeoutSec` ends the session; the trial is `eval-error` with `controller.error`, and the evaluators do not run. A call still running at the soft deadline is killed with its whole process group (its helpers included), and the trial ends `timeout`.
- **No controller:** the engine behaves exactly as before.

**Soft trial deadline.** The parent SIGKILLs the child process tree at `timeoutSec` (status `timeout`, no artifacts). Before that, the turn loop stops at `timeoutSec − grace` (`teardownGraceSec`, default 600 s, capped at a quarter of `timeoutSec`): it ends the agent with outcome `timeout`, evaluators are skipped, teardown runs and the child writes `trial.json` and the artifacts. The soft deadline covers readiness and the interaction; setup and teardown longer than the grace still meet the hard kill. It applies to cases that do not set `teardownGraceSec` too; `teardownGraceSec: 0` keeps the interaction running up to the hard kill.

**Exit escalation.** After `terminate()`, the engine waits a grace period, then signals the agent (SIGHUP), and after another grace period sends SIGKILL. A CLI in a modal state can ignore the softer signals: Claude Code 2.1.305 in its "Background work is running" exit dialog ignores SIGTERM; the claude-code adapter's `terminate()` confirms that dialog with Enter (option 1, "Exit and stop tasks").

---

## 7. Trial Lifecycle & Statuses

Per Curion, in order:

1. `workspace` — mkdtemp; unzip `src.zip` (`extract-zip`; strip `__MACOSX`); ephemeral cases may start empty. **Fixed workspace** (case `workspace.path`, `~`/`$HOME` expanded, relative to the case folder, must be an existing directory): the trial runs in that directory as is — no unzip, no source snapshot, `workspace.diff` holds the note `fixed workspace: not computed`, and the directory is never deleted. Cells that share a path run one at a time (the orchestrator chains them; other cells keep the pool's concurrency).
2. `setup` — run concatenated setup scripts (top-level then case) via execa, `cwd=workspace`, env += `CURIOCITY_WORKSPACE, CURIOCITY_CASE, CURIOCITY_AGENT, CURIOCITY_REPEAT, CURIOCITY_CTRL_DIR`. Script paths resolve relative to the file that declared them. Non-zero exit → **`setup-error`**, skip to teardown.
3. `provision` + 4. `launch` — the **standard launch pipeline** (§5.2): core builds ctrlDir + `CanonicalHookSpec` + merged `ProvisionSpec`; adapter `prepare()` runs `renderHooks → renderProvisioning → buildLaunch`; core applies the merged `LaunchPlan` (write files, run commands, spawn PTY) → readiness. Identical sequence for every agent.
5. `interact` — §6 turn loop to completion.
6. `collect` — final trajectory (normalized events), workspace diff, QnA log, usage, timings; screen snapshots kept as fallback evidence.
7. `evaluate` — evaluator pipeline + combiner (not run when evaluation is off).
8. `teardown` — always runs (even after any failure above); then workspace deleted unless `--keep-workspace` or the trial failed (failed-trial workspaces kept, path recorded in trial.json).

**Statuses:** `passed | failed | setup-error | launch-error | eval-error | timeout | agent-hung | agent-crash | skipped`. Only `passed/failed` carry verdicts; error statuses are reported separately and **never enter score statistics** (D14). `eval-error` = the trial completed interact+collect but ≥1 evaluator **threw** (infra error, e.g. judge key `insufficient_quota`) — never validly judged, verdict absent, per-evaluator records kept (the errored one flagged), excluded from score statistics exactly like `setup-error`, and it drives exit `3` (§13). Their effect on exit codes: §13. When evaluation is not run (D9 inline default or `--no-evaluate`), a trial that completes interact+collect cleanly gets status `passed` with **no verdict** (`verdict` absent); score-based gates then evaluate vacuously and only statuses drive the exit code.

Two different "not run" cases carry two names:

| Name | Where | Meaning | Persisted as |
|---|---|---|---|
| **not-run trial** (`NOT_RUN_STATUS`) | `results/schema.ts`, set by `orchestrator/run.ts` | the matrix cell was never attempted: no runnable spec could be built (e.g. an agent id with neither a built-in default nor a `codingagents` entry). No workspace, agent or evaluation. | trial status `skipped` (on-disk spelling kept for compatibility with stored runs and `curiocity report`) |
| **evaluation not run** (`EvaluationOutcome.status: 'not-evaluated'`) | `curion/evaluate.ts` (internal) | the trial ran, but the evaluator pipeline was off or had no evaluators | trial status `passed`, no `verdict` |

**Status sets.** Two sets classify the non-`passed`/`failed` statuses, on purpose differently:

- `INFRA_ERROR_STATUSES` (`results/schema.ts`) = `setup-error | launch-error | eval-error | timeout | agent-hung | agent-crash` — the trial was attempted and infra broke. Drives the gate's exit `3` (§13).
- `UNCOMPLETED_STATUSES` (`stats/types.ts`) = `INFRA_ERROR_STATUSES` + the not-run `skipped` — every status other than `passed`/`failed`. Drives the report's `errors` count (`pass-rate`, §12).

A not-run trial counts as a report error (a planned trial yielded no result) but not as a gate error (nothing in the infra failed; it is a configuration outcome). It is non-fatal at the gate while other trials ran; an all-not-run suite exits `2` ("no runnable trials").

---

## 8. Cases: Format & Discovery

`--source <folder>`: **each immediate subfolder is one case**. A subfolder is a valid, runnable case only when **all 5 files** are present; otherwise it is skipped with a logged reason (`curiocity validate` lists valid cases and skip reasons).

| File | Role |
|---|---|
| `prompt.md` | The task prompt, passed to the agent as the launch argument (D15). |
| `config.json` | Case config: agents, timeouts, repeats, evaluators, provisioning, setup/teardown (§9). |
| `qna.md` | Q&A policy for answering the agent's questions — approvals, denials, and a hard "if unsure, abort" fallback. Consumed only by the QnA workhorse calls. |
| `evaluation.md` | Pure-prose rubric for the LLM judge, passed **verbatim** (the harness never interprets criteria). Deterministic checks do NOT live here — they are structured `evaluators` entries in `config.json`. |
| `src.zip` | Source archive unzipped into the workspace before launch. "From scratch" tasks ship a minimal/empty-but-present zip. Not required when `config.json` sets `workspace.path` (fixed workspace, §7). |

**Inline (ephemeral) case (D7):** `--prompt <file|text>` (+ optional `--qna`, `--eval`, `--src <zip|dir>`, `--agent`) builds the same case object in memory — no folder, no discovery, same pipeline. Missing pieces get neutral defaults (empty workspace; permissive qna policy with the abort fallback; no evaluators unless `--evaluate` + `--eval` given).

---

## 9. Configuration

### Layers & precedence (D13)

`defaults (code) < top-level config (--config <file>, default ./curiocity.config.json) < case config.json < CLI flags`.

### Top-level config (zod-validated)

```jsonc
{
  "codingagents": { "claude-code": { /* AgentProfile */ }, "codex": { /* AgentProfile */ } },
  "models": { "fast": "anthropic/claude-haiku-5-5", "workhorse": "anthropic/claude-sonnet-5-5" },
  "pricing": {                                          // optional; enables $ in cost-rollup (§12)
    "anthropic/claude-haiku-5-5":  { "inputPer1M": 0.10, "outputPer1M": 0.50 },
    "anthropic/claude-sonnet-5-5": { "inputPer1M": 2.00, "outputPer1M": 10.00 }
  },
  "provision": { "mcps": [], "plugins": [] },           // defaults; case merges by name; P11 applies
  "setup": ["./scripts/install-rosetta-hook.sh"],       // D14: concatenated before case setup
  "teardown": [],
  "gate": { "minScore": 60, "minPassRate": 0.8, "maxStddev": 10 },
  "concurrency": 4,
  "out": "./curiocity-results"
}
```

### Case `config.json`

```jsonc
{
  "agents": ["claude-code", "codex"],
  "timeoutSec": 1800,
  "teardownGraceSec": 600,                     // optional; soft deadline = timeoutSec − min(this, timeoutSec/4) (§6)
  "workspace": { "path": "~/my-workspace" },   // optional; fixed workspace instead of src.zip (§7)
  "controller": { "command": "node", "args": ["controller.mjs"], "timeoutSec": 28800 },  // optional (§6)
  "maxTurns": 100,
  "repeats": 1,
  "provision": { "mcps": [], "plugins": [] },
  "setup": ["./setup-fixture.sh"],
  "teardown": [],
  "evaluators": [
    { "use": "file-exists", "must": ["plans/healthcheck/*-SPECS.md"], "gate": true },
    { "use": "command", "run": "npm test", "gate": true },
    { "use": "trajectory-check",                       // per-agent patterns: tool vocabularies differ
      "toolPattern": { "claude-code": "Skill|mcp__rosetta__.*", "codex": "mcp__rosetta__.*" },
      "gate": true },
    { "use": "llm-judge", "rubric": "evaluation.md", "artifacts": ["plans/**/*.md"], "weight": 1.0 }
  ],
  "combiner": "gated-mean",
  "models": { "judge": "anthropic/claude-sonnet-5-5" }
}
```

**Plugin provisioning:** a `provision.plugins` entry is `{ "name": "...", "path": "<dir-or-.zip>" }`. A relative `path` resolves against the case directory at spec-build time (`resolveProvisionPluginPaths`, `orchestrator/spec.ts`) before reaching the adapter; a plugin item without a `path` is a `ConfigError`. Only the `claude-code` adapter renders plugins today — as a session-scoped `--plugin-dir` flag per plugin (§10.1, P11); `codex` has no plugin-provisioning path yet. MCPs are unchanged (the claude-code adapter still renders them into a workspace `.mcp.json`; codex renders MCPs its own way, via `-c` overrides, §10.2).

---

## 10. Agent Adapters (v1)

Both v1 adapters are **renderers of the same canonical specs** (§5.2 standard launch pipeline) implementing the same **Option-B hook strategy** (validated live for Claude Code 2026-06-23; hook contract verified for Codex per docs/hooks): inject `SessionStart` + `Stop` hooks → `SessionStart` payload delivers the authoritative `transcript_path`; `Stop` payload delivers `last_assistant_message` for turn classification. The sections below list only each adapter's *rendering specifics* — the flow, ctrl-dir layout, and signal shapes are core-owned and identical. Hook wire formats: implement against [`docs/hooks/claude-code.md`](../../../docs/hooks/claude-code.md) / [`docs/hooks/codex.md`](../../../docs/hooks/codex.md).

### 10.1 `claude-code` (mechanics validated by live experiment 2026-06-23 + live end-to-end PoC run)

- **Launch:** `claude "<prompt>" --permission-mode auto --session-id <fresh-uuid> --settings <ctrlDir>/settings.json`, PTY cwd = workspace. (**`auto` is the default** — USER RULING, do not flip. Model caveat, live-observed: Haiku-class models don't support auto mode and raise recurring un-clearable "create file?" prompts → session hang. When pinning such a model, override to `acceptEdits` in the case/profile config. The cheap tier avoids this entirely by using Sonnet 5 at low reasoning effort, which supports auto.)
- **Hooks:** injected via a `--settings` file; this settings layer **merges alongside** existing user/project/plugin hooks (validated — precondition per §5.2). Shape:
  ```json
  { "hooks": {
      "SessionStart": [{ "hooks": [{ "type": "command", "command": "cat > <ctrlDir>/session-start.json" }] }],
      "Stop":         [{ "hooks": [{ "type": "command", "command": "cat >> <ctrlDir>/stop.jsonl" }] }] } }
  ```
  `SessionStart` stdin: `{ session_id, transcript_path, cwd, model, source, … }`. `Stop` stdin: `{ session_id, transcript_path, last_assistant_message, stop_hook_active, … }`. Output validation is lenient (see hook doc).
- **Env (validated root causes — each caused silent `events: 0` failures when violated):**
  - strip `CLAUDECODE` + all `CLAUDE_CODE*` — else claude runs as a *nested child session* and never persists its transcript;
  - strip `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL` — else the agent silently picks up a harness-internal auth/endpoint override;
  - `ANTHROPIC_API_KEY` is **deliberately not** in `envRemove` — its forwarding is governed solely by the global `AGENT_API_KEY_ALLOWLIST` (§4): the harness must forward it so the agent can authenticate in CI (no interactive OAuth session), and the same key also serves the harness's own judge/QnA calls; listing it in `envRemove` would be a no-op;
  - `CLAUDE_CONFIG_DIR` is unset by default — transcripts go to `~/.claude`; claude's own auth is its stored config (P9). A profile may set it through `envSet` (`~`/`$HOME` expanded, like every `envSet` value and the profile `command`); the P10 preflight then probes that dir and the computed transcript fallback becomes `<CLAUDE_CONFIG_DIR>/projects/<encoded-cwd>/<sid>.jsonl`.
- **Provisioning (P11):** MCPs render into a workspace `.mcp.json` (unchanged). Plugins render as a `--plugin-dir <path>` launch flag per plugin (`renderProvisioning`) — session-scoped, so `~/.claude` is never mutated; a plugin config item without a `path` fails with a clear `ConfigError` rather than silently doing nothing. (Previously plugin provisioning was rejected outright with `PROVISION_UNSUPPORTED`.) The codex adapter still has no plugin-provisioning path.
- **Session id:** fresh `randomUUID()` per run — reuse exits instantly with "Session ID already in use".
- **Transcript:** live-appended (≤ ~1 s latency) to the path from the `SessionStart` payload (authoritative). **Fallback (validated):** computed path `~/.claude/projects/<encoded-cwd>/<session-id>.jsonl` where `<encoded-cwd>` = `realpath(cwd)` with every `/` → `-` (macOS temp dirs resolve through `/private`). Tail via `fs.watch`.
- **Not usable:** `--output-format stream-json` is headless-only (P1 forbids); `--debug`/`--debug-file` never logs the transcript path — useful only as a per-run failure-diagnostics log (auth/hook/MCP errors).
- **Structured questions:** `AskUserQuestion` tool_use in the trajectory tail → `detectStructuredQuestion`.
- **Dialect:** Claude session JSONL → `TrajectoryEvent`; usage from per-message `usage` fields. Each usage event carries the `model` and `messageId` of its API response.
- **Subagent usage:** Claude Code writes each subagent's API responses to `<transcript dir>/<session id>/subagents/agent-*.jsonl`, never to the main transcript. `usageEvents` adds them (usage only; their text and tool calls stay out of the trajectory) and counts each response once by `message.id` across all files. The count is still a floor: Claude Code also bills side requests it writes to no transcript (they re-read the main conversation from the prompt cache; −4.1% cache read on a 21-turn session, more on short ones). The CLI's own `/usage` screen includes them.
- **Status line (`captureStatusLine: true`):** the `--settings` layer adds `statusLine: {type: "command", command: "cat > <ctrlDir>/statusline.json"}`. The file holds `cost.total_cost_usd` (no per-model split) and updates only on a UI render, so it can lag the real cost while the agent is idle.
- **Known startup dialogs:** trust folder / theme / MCP consent — deterministic `dialogPatterns`.

### 10.2 `codex` (hook contract verified per docs/hooks/codex.md; CLI flags observed live 2026-07-02 on codex-cli 0.142.2)

- **Launch (as-built, live-validated on codex-cli 0.142.2):** `codex "<prompt>" -a never --sandbox workspace-write --dangerously-bypass-hook-trust -c features.hooks=true`, PTY cwd = workspace, with **`CODEX_HOME` pointed at a per-trial throwaway home** (user's `auth.json` symlinked in, never read) so ALL codex writes land in the disposable home — P11 non-mutation of the real `~/.codex` verified byte-identical across live runs. (`-a never` + sandbox = auto-permission analog; `--dangerously-bypass-hook-trust` lets injected hooks run without the interactive `/hooks` content-hash trust step. A flag preflight asserts these flags exist on the installed CLI.)
  - **Trust-seeding via `-c 'projects."<ws>".trust_level="trusted"'` is BROKEN on 0.142.2 — do not use:** it fails to suppress the trust dialog AND persists a stale `[projects.*]` entry into `config.toml`. The trust dialog ("Do you trust the contents of this directory?") is cleared deterministically via `dialogPatterns` instead.
  - **Clean exit:** interactive codex exits on **Ctrl+C ×2** (`/quit` and single Ctrl+C do not exit) — `terminate()` sends double Ctrl+C.
  - **Hooks confirmed firing on 0.142.2** (SessionStart + Stop ctrl files live-verified); the rollout fallback below remains a first-class path regardless.
- **Hooks:** workspace `.codex/hooks.json` (same registration shape as Claude; strict per-event output validation — an invalid payload marks the hook FAILED and the event **runs unhooked**, so treat "ctrl file never appeared" as a first-class fallback path, not an error). `SessionStart`/`Stop` common input includes `transcript_path`, `session_id`, `cwd`; `Stop` adds `last_assistant_message`, `turn_id`. *(Reading trap in the hook doc: the events table marks Stop's **matcher** as unsupported — the Stop hook itself is verified working.)*
- **Session id:** no `--session-id` flag — id comes from the `SessionStart` payload / rollout `session_meta`.
- **Transcript:** rollout JSONL `~/.codex/sessions/YYYY/MM/DD/rollout-<ts>-<uuid>.jsonl`. **Fallback location (no hook):** scan recent rollouts for `session_meta.cwd == workspace` and mtime ≥ trial start — the workspace path is unique per trial, so this is concurrency-safe; **never** select by "newest" alone.
- **Dialect:** rollout JSONL — `session_meta`, `turn_context`, `response_item` (`message|reasoning|function_call|function_call_output`), `event_msg` (`task_started|agent_message|user_message|token_count|task_complete`), `compacted` → `TrajectoryEvent`. Usage from `event_msg:token_count`; `event_msg:task_complete` corroborates the Stop signal.
- **Structured questions:** none — `detectStructuredQuestion` returns null; questions arrive as free-text via `Stop.last_assistant_message`.
- **Provisioning (P11):** per-invocation `-c` dotted-path TOML overrides (e.g. `-c 'mcp_servers.foo.command="…"'`) and workspace `.codex/` files only. `codex mcp add` / `codex plugin add` mutate the user's global `~/.codex` — **forbidden**.

### 10.3 `mock` (test fixture, D10)

A tiny scripted TUI (`test/fixtures/mock-agent/`, plain Node, runs from the repo — registered as a normal profile). Scenes driven by a JSON script: print banner → wait for prompt → emit "work" output → optionally ask a question → write a transcript JSONL (its own simple dialect) → exit. Purposes: (1) reference `AgentAdapter` implementation, (2) deterministic integration tests of fork + PTY + stall + QnA + evaluate with zero tokens (`npm run smoke`), (3) reproduction harness for interaction-engine bugs.

---

## 11. Evaluation & Verdict

Built-in evaluators (all params zod-validated at config load):

| Evaluator | Semantics |
|---|---|
| `file-exists` | Globs that must / must-not exist in the final workspace. Typically `gate:true`. |
| `command` | Run build/test/lint via execa in the workspace; assert exit code. Optional `timeoutSec` bounds execution (default 60 seconds); a timeout is a failed evaluator result. Typically `gate:true`. |
| `trajectory-check` | Assert `tool_call` events matching a pattern occurred — the "did our plugin actually run" gate. `toolPattern` is either one regex or a **per-agent map** (tool vocabularies differ across agents; a single pattern would produce false failures on cross-agent suites). |
| `hook-transcript-check` | Proves a Claude Code **plugin's own hooks** fired during the run — distinct from Curiocity's always-present capture hooks. **Version-agnostic:** derives the expected hook events dynamically from whatever the live, checked-in `plugins/rosetta-claude/hooks/hooks.json` declares — today just `SessionStart`, so the check verifies `SessionStart` fired the plugin's own command; if the plugin later declares `PreToolUse`/`PostToolUse`/etc., the check adapts automatically with no code or config change. It then scans the run's raw native transcript (`system` entries whose `subtype` ends `_hook_summary`; `hookInfos[].command` lists the commands that ran) and confirms each expected event both fired **and** ran the plugin's own command for it (matched by `.js` script basename, or a `hookSpecificOutput` token for printf-style `SessionStart` hooks). Params: `pluginManifest` (path to `hooks.json`; relative → resolved against `caseDir`), `ignoreEvents` (default `["PostCompact"]` — fires only on compaction), `requireCommands` (default `true`). Emits metrics `hook_events_{declared,checked,fired,plugin_matched}`. The event→subtype mapping (`eventToSubtype`) itself is empirically confirmed **only** for `Stop` → `stop_hook_summary`; other declared event names fall back to the same snake_case + `_hook_summary` pattern. If the transcript yields zero recognizable `*_hook_summary` entries, it fails **loud** with a clear message — a deliberate guard against silently reporting every event as "did not fire" when the transcript's hook-capture shape differs from the assumed one. |
| `llm-judge` | Judge-role model scores 0–100 with rationale via `generateObject`. **Input (fixed contract):** [1] `evaluation.md` verbatim, [2] distilled trajectory (tool steps, trimmed results, assistant text), [3] produced artifacts — `workspaceDiff` **plus only** files matching the evaluator's `artifacts` globs, each size-capped with explicit truncation markers (never the unbounded workspace), [4] QnA log. The harness interprets no criteria. The judge's output schema additionally requires `confidenceLevel` (0–100, §5.4) — **self-reported, always present**: the model's own estimate of how reliable its verdict is (verbalized confidence — a heuristic, imperfectly calibrated, but provider-independent; expected to track verdict reproducibility across repeats, untested). `perplexityLevel` (0–100, §5.4) is **measured, never asked**: computed from token logprobs over the judge's whole generated output when the provider exposes them (JSON/schema boilerplate tokens dilute the signal — known, accepted limitation); the Anthropic API exposes no logprobs, so with such judge models the field is absent, with a warning once per model per run — never an error (same warn-never-abort posture as P7). |
| `external` | **Pluggable deterministic evaluator, hook-style contract.** Params: `{command, args?, timeoutSec?}`. The harness runs the command with a **JSON object string on stdin**: `{workspacePath, workspaceDiffPath, trajectoryPath (normalized JSONL), rawTranscriptPath, qnaLogPath, caseDir, agentId, agentModel, sessionId}` (paths, not blobs — like hooks). The command prints a JSON object on stdout whose full shape is `{"values": [{"name": "<metric>", "value": <0-100>, "confidenceLevel": <0-100>, "perplexityLevel": <0-100>}]}` — per value entry `name` and `value` are required, `confidenceLevel` and `perplexityLevel` are optional (§5.4 semantics), every number is **normalized to 0–100**, and any out-of-range number → evaluator error. Each value is recorded as a named metric on the trial and rolled up per metric name across repeats/groups (mean/min/max/stddev), per model context like all stats. Scoring integration (all optional): `scoreMetric` designates one value as this evaluator's score; `passThreshold` derives pass from it; `gate`/`weight` behave as for any evaluator; with none set, metrics are informational only. Non-zero exit / invalid JSON / timeout / out-of-range number → the evaluator **throws**: its record is flagged `error:true` and the trial becomes status `eval-error` (§7) — an infra failure, never a clean gate-aware low score. |

Combiner (§5.4 `gated-mean` default) produces the per-trial verdict `{pass, score, rationale}`; both deterministic results and judge output are recorded in `trial.json`. If any evaluator **threw** (infra error), the combiner verdict is **discarded** and the trial is `eval-error` (§7) — the pipeline decides the status before the verdict is trusted, so the combiner needs no special-casing.

---

## 12. LLM Layer, Cost & Keys

- **Roles → models:** config maps `fast` / `workhorse` / `judge` (defaults to workhorse) to `"provider/model"` strings; a small provider map in `llm/providers.ts` resolves the prefix to an `@ai-sdk/*` factory. Adding a provider = add dependency + one map entry. Per-agent and per-case `models` overrides merge per D13, with the per-agent `AgentProfile.models` rung sitting between top-level `models` and case `models`: `top-level < agent profile < case < CLI`.
- **Canonical current Anthropic model ids (avoid inventing variants):** Haiku 5.5 = `claude-haiku-5-5`, Sonnet 5.5 = `claude-sonnet-5-5`, Opus 5.5 = `claude-opus-5-5`. Harness-role strings (`fast`/`workhorse`/`judge`) take the `anthropic/` provider prefix, e.g. `anthropic/claude-sonnet-5-5`; `AgentProfile.agentModel` takes the bare id, e.g. `claude-sonnet-5-5`.
- **Keyless `claude-cli` provider:** `claude-cli/<model>` bypasses the AI SDK. `llm/claude-cli.ts` runs one `claude -p` per call with the user's Claude Code login: `--setting-sources "" --strict-mcp-config --disable-slash-commands --no-session-persistence --model <m> --output-format json [--system-prompt <system>] [--json-schema <schema>] --tools ""`, prompt on stdin, an empty temp cwd, env without `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN`/`CLAUDE_CONFIG_DIR`/`CLAUDECODE`/`CLAUDE_CODE*`. Usage = `modelUsage[<m>]` (side requests on other models stay in `raw`); cost = `total_cost_usd`, recorded per role as `cost.roleCostUsd` (cost source `runner`) with `cost.runnerVersions` (`claude --version`). `cost-rollup` prices such a row with the runner cost, not the `pricing` map.
- **Keys:** resolved once at orchestrator startup — `CURIOCITY_<PROVIDER>_KEY` env, falling back to provider-standard vars, or a `.env` file; typically injected by the CI secret store. Held in memory, shipped to Curions via IPC only (§4 secrets mechanism), masked in logs, never on disk.
- **Cost meter:** every router call records `{role, model, usage}`; adapter `extractUsage` adds the agent's own tokens from the trajectory. Token counts are always reported. **Dollar amounts are computed only from the config `pricing` map** (`provider/model → {inputPer1M, outputPer1M}`); models missing from the map report tokens-only with a warning. Over configured budget → warn, never abort (P7).
- **Usage schema (full breakdown, maximal collection):** every usage record — harness-side and agent-side — carries `{ input, output, reasoning, cacheWrite, cacheRead, total }` (fields 0 when the provider doesn't report them) **plus `raw`**, a passthrough of the provider's native usage object so nothing is ever dropped. Sources: Anthropic reports `cache_creation_input_tokens`/`cache_read_input_tokens` (thinking tokens are included in output); OpenAI/Codex report `reasoning_output_tokens` and `cached_input_tokens`; the Claude transcript's per-message `usage` and Codex's `event_msg:token_count` carry the same fields — adapters map ALL of them, not just input/output. Itemization is always **per model × per source** (the agent's own models, and each harness role fast/workhorse/judge). The agent's usage is split per model in `cost.agentByModel` when the adapter reports a model per response (Claude Code: main agent + subagents); `cost-rollup` then prices each model with its own entry, else it prices `cost.agent` as `models.agent`, rolled up per trial → per (case×agent) group → suite. `pricing` optionally prices cache tiers (`cacheWritePer1M`, `cacheReadPer1M`, `reasoningPer1M` — falling back to `outputPer1M` for reasoning and `inputPer1M` discounts absent); unpriced components report tokens-only with a warning, never silently. Reporters render the full matrix (suite.md: one table row per model × source with all token classes + $).

**Stats built-ins (definitions):**

| Stat | Definition |
|---|---|
| `score-stats` | min / max / mean / median / stddev of scores per `(case×agent)` group (repeats > 1) |
| `pass-rate` | passed / (passed + failed); uncompleted trials excluded (D14) and counted as `errors` = infra-error statuses + not-run `skipped` (`UNCOMPLETED_STATUSES`, §7) |
| `stability` | classification per group: **stable-pass** (pass-rate ≥ threshold, tight spread), **flaky** (mixed or wide spread), **stable-fail**. A tight high band beats a wide one with the same mean. |
| `cost-rollup` | tokens (+$ if priced) itemized: agent usage vs harness `fast`/`workhorse`/`judge`, by model — makes visible *what drives cost* (cheap agent needing many interventions vs expensive one-shot agent) |
| `time-rollup` | full time decomposition (see below): total wall + per-phase + pure-vs-reaction split |

**Time decomposition (measured, not derived by subtraction):** each trial records
- `totalMs` — trial wall clock (lifecycle start → end) — plus per-phase walls: `workspaceMs, setupMs, provisionMs, launchMs (spawn→ready), interactMs, collectMs, evaluateMs, teardownMs`;
- a **per-turn timeline** inside interact: `turnStart` (prompt/answer submitted) → `stopAt` (Stop signal) → `reactionDoneAt` (harness reply typed), plus `harnessPausedMs` (case-controller calls inside a turn the controller kept open with `wait`). From it: **`agentPureMs` = Σ(stopAt − turnStart − harnessPausedMs)** — the agent's own execution time, excluding ALL harness reaction — and `harnessReactMs` = Σ(reactionDoneAt − stopAt + harnessPausedMs), itemized into `harnessLlmMs` (fast/workhorse call durations) vs `harnessOverheadMs` (detection windows, typing, bookkeeping);
- **every record is keyed by concrete model id, not just role**: each usage record AND each LLM duration record carries the exact `provider/model` that served it (roles are labels; the model is the unit of account). `harnessLlmMs` therefore also itemizes per model, exactly like tokens/$ — so if fast=haiku and judge=sonnet, time, tokens, and cost each break down by model consistently across trial → group → suite;
- inside evaluate: `checksMs` (deterministic) vs `judgeLlmMs`;
- **turn metrics** (from the same per-turn timeline): `turnsTotal` (all turns), `questionTurns` (turns where the harness answered ≥1 question — counted once per turn regardless of how many questions it contained: "how many times the agent asked"), and `interruptions` (maximal runs of CONSECUTIVE question-turns collapsed to one — the choppiness measure: 3 questions back-to-back = 1 interruption; 3 questions spread across the run = 3). Recorded per trial, rolled up per group/suite.
Stored per trial, rolled up per group/suite alongside tokens; suite.md renders total vs pure side by side so slow-harness vs slow-agent is immediately visible.

Because raw trial JSON is stored, new stats apply retroactively via `curiocity report` (D8).

---

## 13. CLI Surface & Exit Codes

```
curiocity run --source <dir> [options]           # suite mode (evaluate/cost/stats ON)
curiocity run --prompt <file|text> [options]     # inline mode (OFF by default; --evaluate etc. to enable)
curiocity report <resultsDir> [--reporter json,markdown]
curiocity validate --source <dir>                # discovery dry-run: valid cases + skip reasons; preflight checks (P10)
```

Key `run` options (all override config; every one usable in CI):

| Option | Meaning |
|---|---|
| `--agent <id>` (repeatable) | limit agents |
| `--case <glob>` (repeatable) | limit cases |
| `--repeats <n>` | override case repeats |
| `--concurrency <n>` | pool size (1 = serial debugging) |
| `--timeout <sec>` | per-trial cap |
| `--max-turns <n>` | per-trial interaction turn cap |
| `--evaluate/--no-evaluate`, `--collect-cost/--no-collect-cost` | feature toggles (D9 defaults) |
| `--only-evaluator <id>` / `--skip-evaluator <id>` | narrow the eval pipeline |
| `--mirror` | stream PTY output live |
| `--keep-workspace` | keep all workspaces |
| `--dry-run` | print resolved matrix + config, run nothing |
| `--qna <file|text>`, `--eval <file>`, `--src <zip|dir>` | inline-case inputs |
| `--fast-model / --workhorse-model / --judge-model <provider/model>` | tier overrides |
| `--out <dir>`, `--config <file>` | paths |

**Suite gating (aggregation contract):** the `gate` config is evaluated **per `(case×agent)` group**: `minScore` against the group's mean score, `minPassRate` against its pass-rate, `maxStddev` against its score stddev (stddev applies only when repeats > 1). **Any violating group fails the suite.** This is the dual gate: "looks fine on average but unreliable" must not pass. The gatekeeper is a pure function of stored `TrialResult`s, so `report` can re-gate with changed thresholds (D8).

**Exit codes:**

| Code | Meaning |
|---|---|
| `0` | all groups pass all gates; no infra-error trials (not-run `skipped` trials alongside runnable ones are allowed) |
| `1` | gate failure (score / pass-rate / flakiness) |
| `2` | config error or total infrastructure failure (invalid config, no runnable trials — including a suite whose every trial is not-run `skipped` — or preflight failed) |
| `3` | partial infrastructure failure: some trials ended in an infra-error status (`INFRA_ERROR_STATUSES`: `setup-error`/`launch-error`/`eval-error`/`timeout`/`agent-hung`/`agent-crash`; not `skipped`) but every gate on completed trials passes — distinguishable in CI from both "all good" and "benchmark failed" |

(Gate failure takes precedence over partial-infra: if both occur, exit `1`; suite.json carries the full detail.)

---

## 14. Results Store

```
<out>/run-2026-07-02T14-30-00Z/
  suite.json           # SuiteResult: config snapshot, matrix, per-group stats, gate outcome
  suite.md             # human report (markdown reporter)
  trials/<case>/<agent>/<repeat>/
    trial.json         # TrialResult: status, verdict, per-evaluator results, cost, timings, qna
    trajectory.jsonl   # normalized TrajectoryEvents
    raw-transcript.jsonl
    screen.log         # rendered snapshots at key moments (evidence)
    workspace.diff     # final diff vs unzipped source
```

`trial.json` / `suite.json` schemas live in `results/schema.ts` (zod) with a `schemaVersion` field. `curiocity report` loads any run dir, re-runs stats + reporters + gate — new stats/reporters/thresholds work on old runs; it never re-runs agents or evaluators.

Per-trial reported fields include: agent, case, repeat, status, verdict + score + rationale, per-evaluator results, turn count, questions answered (QnA log), cost block (tokens/$ itemized per §12), time breakdown, workspace path (if kept).

---

## 15. Testing Strategy

- **Unit (vitest):** trajectory dialect parsers (recorded fixtures incl. real transcript samples under `docs/hooks/`), stall detector, config precedence merge, evaluators, combiner, stats, cost meter/pricing. LLM router mocked.
- **Integration:** full `run` against mock-agent cases — fork (env-scrubbed), PTY, readiness, dialog patterns, prompt submit, structured + free-text question round-trips, transcript tail, evaluation, results-dir shape, exit codes. Deterministic, token-free, runs in CI. This is `npm run smoke`.
- **Adapter contract tests:** per real adapter, the hook-coexistence assertion (§5.2) and a capture smoke (hooks fire, ctrl files appear, transcript tails) against the locally installed CLI. Codex additionally preflights its launch flags (§10.2).
- **Live E2E (tagged, manual/nightly):** `tests/e2e-tests/` ships three live cases isolating prompt value from plugin value — `coding-vanilla` (plain Claude Code, bare prompt; control), `coding-vanilla-full` (plain Claude Code, prompt that explicitly asks to discover/build/run/validate) and `coding-rosetta` (Claude Code + the live, checked-in `plugins/rosetta-claude` plugin, referenced via a relative `../../../plugins/rosetta-claude` path and loaded via `--plugin-dir`) — all running the same health-endpoint coding task through the full gated lifecycle; `coding-rosetta` additionally gates on `hook-transcript-check` (§11). Each case's `src.zip` is the maintainer-provided fixture archive copied verbatim from `test-library/` (`coding-vanilla`/`coding-vanilla-full`: `spring-boot-react-mysql-not-initialized.zip`; `coding-rosetta`: `spring-boot-react-mysql-initialized.zip`, a Rosetta-pre-initialized workspace) — the archives are used as-is, never reprocessed — against the base config `tests/e2e-tests/curiocity.e2e.json`. `tests/e2e-tests/build-src-zip.mjs` is a manual-only utility for deriving a fresh fixture locally and is not part of this path. Driven by the manual `workflow_dispatch` workflow `.github/workflows/e2e-testing.yml` (verifies the live plugin is present, stages the fixtures, runs Curiocity, uploads all evidence). Requires authenticated CLIs + unsandboxed run (P10). Not part of default CI.
- **Results history (compare over time):** run output lands in the gitignored `tests/e2e-tests/.runtime/results/`; to keep a durable, comparable record, `node tests/e2e-tests/snapshot-run.mjs [<run-dir>]` copies a completed run's own artifacts **verbatim** (no hand-authored summaries) into the git-tracked `tests/e2e-tests/results-history/<run-stamp>/`, plus a factual `snapshot-meta.json` provenance stamp (source path, curiocity version, git commit + dirty flag, timestamps). Default source is the most recent run under `.runtime/results/`. Committing the snapshot is manual. Diff `suite.md`/`trial.json` across stamps to see how gates, judge scores, Manual-QA, hook coverage, tokens and cost moved; see `tests/e2e-tests/results-history/README.md`.

---

## 16. Dependencies (all active, widely maintained)

| Package | Use |
|---|---|
| `node-pty` | PTY (D12; native build — document toolchain prereq) |
| `@xterm/headless` | screen grid rendering |
| `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai` | LLM roles (D3); more providers on demand |
| `zod` | every boundary schema |
| `execa` | setup/teardown scripts, command evaluator |
| `commander` | CLI |
| `extract-zip` | `src.zip` |
| `p-limit` | bounded pool |
| `strip-ansi` | fallback ANSI cleanup |
| `pino` | structured NDJSON logging (child logs forwarded over IPC) |
| dev: `typescript`, `tsx`, `tsup`, `vitest` | toolchain |

Node built-ins otherwise (`crypto.randomUUID`, `fs.watch`, `child_process.fork`).

---

## 17. Extension Recipes (the point of the design)

| To add… | Do |
|---|---|
| **an agent** | new folder `agents/<id>/` implementing `AgentAdapter` (the three standard render steps + transcript dialect + signal normalizer) + register; add a profile under `codingagents` in config. No core changes, no new flow. |
| **an evaluator** | new module in `evaluators/` (id + paramsSchema + evaluate) + register; reference by `use` in case config. |
| **a stat** | pure reducer in `stats/` + register; appears in suite.json/report automatically; applies retroactively via `report`. |
| **a reporter** | module in `reporters/` + register; select via `--reporter`. |
| **a model provider** | `npm i @ai-sdk/<provider>`; one entry in `llm/providers.ts`; use `"<provider>/<model>"` in config (+ optional `pricing` entry). |
| **a verdict policy** | new combiner + register; `"combiner"` in case config. |
| **a scripted conversation** | a case `controller` program (§6): JSON in, one action out per event; no core changes. |

---

## 18. Risks & Open Items

- **node-pty native build on npx** (accepted, D12): fails without a compiler toolchain; README must state prerequisites; CI images need build tools.
- **Codex launch flags** (`--dangerously-bypass-hook-trust`, `-c features.hooks=true`, trust seeding): observed on codex-cli 0.142.2 but outside the approved hook contract — verified again by the build-start preflight (§10.2) before the adapter is built out.
- **Codex hook strictness:** strict output-schema validation means an invalid hook payload silently runs unhooked — the computed-rollout fallback (§10.2) is a first-class path, not an error branch.
- **Plugin provisioning beyond workspace scope:** if a case ever *requires* globally-installed plugins (P11 forbids mutating the user's real agent home), the fallback is per-trial agent-home isolation. **Codex: RESOLVED — the spike ran during the adapter build**: per-trial `CODEX_HOME` with `auth.json` symlinked in is live-validated (auth works, hooks fire, rollout persists, real `~/.codex` untouched) and is the as-built launch mechanism (§10.2). **Claude Code: resolved in design, pending live confirmation** — plugins are provisioned as a session-scoped `claude --plugin-dir <path>` launch flag (one per plugin), rendered by `renderProvisioning` (§10.1); `--plugin-dir` never touches `~/.claude`, so P11 holds with no `CLAUDE_CONFIG_DIR` spike needed. The code path is implemented and P11-safe, but a live run against the checked-in plugin has not yet confirmed it end-to-end (pending the first `coding-rosetta` workflow dispatch, §15). The claude adapter still uses the default home for everything else (transcripts, auth), which stays safe since MCPs remain workspace-scoped (`.mcp.json`). Codex still has no plugin-provisioning path.
- **Unsandboxed requirement (P10):** preflight in `validate`/`run`; clearest failure mode is "no transcript ever appears".
- **Future adapters** (Copilot, Cursor, Gemini, Windsurf): hook contracts partially verified in `docs/hooks/`; each needs the same capture spike + adapter contract tests before implementation.
- **Multi-pane TUIs:** `TerminalSession.panes` is the reserved seam; v1 implements exactly one pane. Implement full multi-pane capture only if a selected tool requires it.
- **Brittle TUI detection:** readiness banners / dialog patterns are config (data), not code — TUI redesigns are absorbed by profile updates, with the LLM screen-read as the stall-gated fallback.
