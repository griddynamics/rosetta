import { z } from 'zod';
import { matrixCellSchema } from '../shared/matrix';
import { qnaEntrySchema, usageSchema } from '../shared/trajectory';

/**
 * Results schemas (§14). `trial.json` and `suite.json` both carry `schemaVersion`
 * so `curiocity report` can load older runs. `report` recomputes stats + reporters
 * + gate from stored `TrialResult`s — it never re-runs agents/evaluators (D8).
 */
export const SCHEMA_VERSION = 2;

/** Trial statuses (§7). Only `passed`/`failed` carry verdicts; error statuses are
 *  reported separately and never enter score statistics (D14). `eval-error` = the trial
 *  completed interact+collect but ≥1 evaluator threw (infra error) → never judged. */
export const trialStatusSchema = z.enum([
  'passed',
  'failed',
  'setup-error',
  'launch-error',
  'eval-error',
  'timeout',
  'agent-hung',
  'agent-crash',
  'skipped',
]);
export type TrialStatus = z.infer<typeof trialStatusSchema>;

/**
 * The trial status persisted as `skipped` means **not run**: the matrix cell was never
 * attempted because no runnable spec could be built for it (e.g. an agent id with
 * neither a built-in default nor a `codingagents` entry). No workspace, no agent, no
 * evaluation. It is NOT "evaluation skipped" — a trial that ran but was not evaluated
 * (`--no-evaluate`, no evaluators) is persisted as `passed` with no verdict (§7).
 *
 * The on-disk spelling stays `skipped` (trial.json / suite.json / reports read by
 * `curiocity report` on older runs); code refers to it through this name.
 */
export const NOT_RUN_STATUS = 'skipped' satisfies TrialStatus;

/**
 * Infra-error statuses: the trial was ATTEMPTED and the harness/infra broke before a
 * valid verdict (setup, launch, evaluator crash, timeout, hang, crash). Any of these
 * drives the gatekeeper's partial-infra exit code 3 (§13).
 *
 * The not-run status (`skipped`, see `NOT_RUN_STATUS`) is deliberately absent: a cell
 * that was never attempted is a configuration outcome, not an infrastructure failure.
 * It stays non-fatal at the gate when other trials ran; an all-not-run suite exits 2
 * ("no runnable trials"). Compare `UNCOMPLETED_STATUSES` (stats/types.ts), the
 * report's `errors` count, which DOES include not-run trials.
 */
export const INFRA_ERROR_STATUSES: ReadonlySet<TrialStatus> = new Set<TrialStatus>([
  'setup-error',
  'launch-error',
  'eval-error',
  'timeout',
  'agent-hung',
  'agent-crash',
]);

/** One named metric emitted by an evaluator (§11 `external`): value normalized 0-100.
 *  `confidenceLevel`/`perplexityLevel` are optional per-metric fields (§5.4), each 0-100. */
export const evalMetricSchema = z.object({
  name: z.string(),
  value: z.number(),
  confidenceLevel: z.number().min(0).max(100).optional(),
  perplexityLevel: z.number().min(0).max(100).optional(),
});
export type EvalMetric = z.infer<typeof evalMetricSchema>;

/** One evaluator's result (mirrors `EvalResult`, §5.4). */
export const evalResultSchema = z.object({
  id: z.string(),
  pass: z.boolean(),
  score: z.number().optional(),
  gate: z.boolean(),
  details: z.string(),
  cost: usageSchema.optional(),
  /** 0-100, self-reported by the judge (§5.4); optional so older runs still parse. */
  confidenceLevel: z.number().min(0).max(100).optional(),
  /** 0-100, measured from logprobs (§5.4); absent for no-logprobs providers. */
  perplexityLevel: z.number().min(0).max(100).optional(),
  /** Named metrics (§11 `external`), recorded per trial and rolled up per metric name. */
  metrics: z.array(evalMetricSchema).optional(),
  /** Set ONLY when the evaluator THREW (infra error, e.g. judge key insufficient_quota) —
   *  never on a clean non-passing result. Drives trial status `eval-error` (§7). Optional
   *  so older stored trials (which never carried it) still parse. */
  error: z.boolean().optional(),
});
export type EvalResultRecord = z.infer<typeof evalResultSchema>;

/** Requested-vs-observed agent-CLI model (§5.2, M6.6). `mismatch` is set only when
 *  both are known (tolerant alias/full-id comparison); see `curion/agent-model.ts`. */
export const agentModelRecordSchema = z.object({
  requested: z.string().optional(),
  observed: z.string().optional(),
  mismatch: z.boolean().optional(),
});
export type AgentModelRecord = z.infer<typeof agentModelRecordSchema>;

/** Requested-vs-observed agent-CLI reasoning effort (§5.2). Same shape and `mismatch`
 *  semantics as `agentModelRecordSchema` — `mismatch` only when both sides are known
 *  (case-insensitive equality); see `curion/agent-model.ts`. */
export const agentEffortRecordSchema = z.object({
  requested: z.string().optional(),
  observed: z.string().optional(),
  mismatch: z.boolean().optional(),
});
export type AgentEffortRecord = z.infer<typeof agentEffortRecordSchema>;

/** Turn metrics (§12), derived from the per-turn timeline. `turnsTotal` = all turns;
 *  `questionTurns` = turns where the harness answered ≥1 question (once per turn,
 *  regardless of question count within); `interruptions` = maximal runs of CONSECUTIVE
 *  question-turns collapsed to one each (the choppiness measure). */
export const turnMetricsSchema = z.object({
  turnsTotal: z.number().int().nonnegative(),
  questionTurns: z.number().int().nonnegative(),
  interruptions: z.number().int().nonnegative(),
});
export type TurnMetrics = z.infer<typeof turnMetricsSchema>;

/** Per-trial verdict from the combiner (§5.4). */
export const verdictSchema = z.object({
  pass: z.boolean(),
  score: z.number(),
  rationale: z.string(),
});
export type Verdict = z.infer<typeof verdictSchema>;

/** Itemized cost block (§12): agent tokens vs harness fast/workhorse/judge, each a
 *  full-breakdown usage record, keyed to a concrete `provider/model` id. */
export const costBlockSchema = z
  .object({
    agent: usageSchema.optional(),
    /** The agent's usage split per model that served it (main agent + subagents may
     *  run different models). When present, `cost-rollup` prices each model with its
     *  own pricing entry instead of pricing `agent` as `models.agent`. */
    agentByModel: z.record(usageSchema).optional(),
    fast: usageSchema.optional(),
    workhorse: usageSchema.optional(),
    judge: usageSchema.optional(),
    usd: z.number().optional(),
    /** Resolved model string per source (`agent` + each harness role) — the model is
     *  the unit of account for $/token/time itemization (§12). */
    models: z.record(z.string()).optional(),
    /** USD per harness role as reported by the serving runner itself (CLI-backed
     *  providers such as `claude-cli`; cost source "runner"). `cost-rollup` uses it
     *  for that role instead of pricing its tokens. */
    roleCostUsd: z.record(z.number()).optional(),
    /** Runner version per harness model (e.g. `claude --version` for `claude-cli/*`). */
    runnerVersions: z.record(z.string()).optional(),
    /** USD the case controller reported for its own LLM calls (cost source "runner"). */
    controllerCostUsd: z.number().nonnegative().optional(),
  })
  .passthrough();

/** One turn's raw timeline (§12): submitted → Stop signal → harness reply typed. */
export const turnTimingSchema = z.object({
  turnStart: z.number().nonnegative(),
  stopAt: z.number().nonnegative(),
  reactionDoneAt: z.number().nonnegative(),
  /** True when the harness answered ≥1 question this turn (a "question turn", §12).
   *  Drives the turn metrics; optional so pre-M6.6 timelines still validate. */
  question: z.boolean().optional(),
  /** Harness time spent inside this open turn (controller calls that answered `wait`):
   *  subtracted from the agent's time, added to the harness's (§12). */
  harnessPausedMs: z.number().nonnegative().optional(),
});
export type TurnTiming = z.infer<typeof turnTimingSchema>;

/** Case-controller record (§6): every call with its duration, the controller's own
 *  end status (e.g. `infra-fail`) and its failure, if any. */
export const controllerRecordSchema = z.object({
  calls: z.array(
    z.object({
      event: z.string(),
      action: z.string(),
      kind: z.string().optional(),
      startedAt: z.number(),
      ms: z.number().nonnegative(),
      costUsd: z.number().nonnegative().optional(),
    }),
  ),
  status: z.string().optional(),
  error: z.string().optional(),
  costUsd: z.number().nonnegative(),
});

/**
 * Full time decomposition (§12) — every leg MEASURED, not derived by subtraction.
 * Per-phase walls + a per-turn timeline; `agentPureMs` is measured from the timeline
 * (Σ stopAt − turnStart), and the harness-reaction time splits into per-model LLM time
 * vs overhead. Persisted raw so future stats can re-derive (D8). All fields optional so
 * `report` on a pre-bump run (which had only totalMs/agentMs/harnessLlmMs/checksMs)
 * still validates — missing legs render as zeros.
 */
export const timeBlockSchema = z
  .object({
    totalMs: z.number().nonnegative().optional(),
    // Per-phase walls (§7 lifecycle steps).
    workspaceMs: z.number().nonnegative().optional(),
    setupMs: z.number().nonnegative().optional(),
    provisionMs: z.number().nonnegative().optional(),
    launchMs: z.number().nonnegative().optional(),
    interactMs: z.number().nonnegative().optional(),
    collectMs: z.number().nonnegative().optional(),
    evaluateMs: z.number().nonnegative().optional(),
    teardownMs: z.number().nonnegative().optional(),
    // Interact decomposition (measured from the per-turn timeline).
    agentPureMs: z.number().nonnegative().optional(),
    harnessReactMs: z.number().nonnegative().optional(),
    harnessLlmMs: z.number().nonnegative().optional(),
    harnessOverheadMs: z.number().nonnegative().optional(),
    /** Per-model harness LLM wall-clock (ms) — same per-model keying as tokens/$. */
    harnessLlmByModel: z.record(z.number().nonnegative()).optional(),
    // Evaluate decomposition.
    checksMs: z.number().nonnegative().optional(),
    judgeLlmMs: z.number().nonnegative().optional(),
    /** Legacy (pre-bump) alias for agentPureMs; kept for backward-compat reads. */
    agentMs: z.number().nonnegative().optional(),
    /** Raw per-turn timeline (§12) — cheap to store, lets future stats re-derive. */
    timeline: z.array(turnTimingSchema).optional(),
  })
  .passthrough();

export const trialResultSchema = z.object({
  schemaVersion: z.number().int().positive(),
  agent: z.string(),
  case: z.string(),
  repeat: z.number().int().positive(),
  status: trialStatusSchema,
  verdict: verdictSchema.optional(),
  evaluators: z.array(evalResultSchema).default([]),
  turnCount: z.number().int().nonnegative().default(0),
  /** Turn metrics derived from the per-turn timeline (§12). */
  turnMetrics: turnMetricsSchema.optional(),
  qna: z.array(qnaEntrySchema).default([]),
  cost: costBlockSchema.optional(),
  /** Case-controller record (§6), when the case has a controller. */
  controller: controllerRecordSchema.optional(),
  timings: timeBlockSchema.optional(),
  /** Requested-vs-observed agent-CLI model + mismatch flag (§5.2, M6.6). */
  agentModel: agentModelRecordSchema.optional(),
  /** Requested-vs-observed agent-CLI reasoning effort + mismatch flag (§5.2, M6.7). */
  agentEffort: agentEffortRecordSchema.optional(),
  /** Which transcript source drove the trial (§10, Part 3.2): the injected capture
   *  hook (authoritative session-start payload) or the computed fallback location. */
  transcriptSource: z.enum(['hook', 'fallback']).optional(),
  /** Present when a workspace was kept (failed trials, or `--keep-workspace`). */
  workspacePath: z.string().optional(),
});
export type TrialResult = z.infer<typeof trialResultSchema>;
/** Input shape (pre-defaults) accepted by the store writer. */
export type TrialResultInput = z.input<typeof trialResultSchema>;

/** Per-`(case×agent)` stat block (§12). Kept structural; stat ids are open. */
export const statBlockSchema = z
  .object({
    id: z.string(),
    case: z.string().optional(),
    agent: z.string().optional(),
  })
  .passthrough();
export type StatBlock = z.infer<typeof statBlockSchema>;

/** Suite gate outcome (§13). */
export const gateOutcomeSchema = z.object({
  passed: z.boolean(),
  exitCode: z.number().int(),
  failures: z.array(z.string()).default([]),
});

export const suiteResultSchema = z.object({
  schemaVersion: z.number().int().positive(),
  runDir: z.string(),
  createdAt: z.string(),
  /** Snapshot of the resolved config for this run. */
  config: z.unknown(),
  matrix: z.array(matrixCellSchema),
  /** Per-group + suite-wide stats (populated by the stats layer). */
  groups: z.array(statBlockSchema).default([]),
  gate: gateOutcomeSchema.optional(),
});
export type SuiteResult = z.infer<typeof suiteResultSchema>;
/** Input shape (pre-defaults) accepted by the store writer. */
export type SuiteResultInput = z.input<typeof suiteResultSchema>;
