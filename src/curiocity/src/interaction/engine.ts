import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentProfile, CheckpointConfig } from '../config/schema';
import type { ModelRouter } from '../shared/model-router';
import type { QnaEntry, TrajectoryEvent, Usage } from '../shared/trajectory';
import type { AgentAdapter, CanonicalStopSignal, TrialContext } from '../agents/types';
import type { TerminalSession } from '../terminal/session';
import type { CheckpointRecord } from '../shared/checkpoint';
import { CheckpointError, CheckpointTimeout, runCheckpoint, type CheckpointOptions, type CheckpointReply, type CheckpointSnapshot } from './checkpoint';
import { CheckpointTurn } from './checkpoint-turn';
import { ChangeMonitor } from './change-monitor';
import {
  classifyScreen,
  classifyStopMessage,
  composeAnswer,
} from './classify';
import { extractJsonObjectStrings } from './stop-reader';

/**
 * Interaction engine (§6) — the Curion-side turn loop / state machine
 * `launching → ready → submitted → working ⇄ answering → completing → done`
 * (+ terminal `timeout`, `agent-crash`, `agent-hung`).
 *
 * It implements the §6 QnA trigger decision table EXACTLY, row by row. P3 is the
 * prime directive: typed input is injected ONLY for (a) a pending structured
 * question, (b) a Stop-classified free-text question, (c) a screen-reader
 * input-prompt classification, and (d) deterministic startup `dialogPatterns` /
 * session termination. Ordinary tool activity NEVER causes input (the last table
 * row) — the loop simply keeps waiting.
 */

export type InteractionOutcome = 'done' | 'agent-hung' | 'agent-crash' | 'timeout' | 'checkpoint-error';

/** One turn's raw timeline (§12): submitted → Stop signal → harness reply typed.
 *  `question` marks a turn where the harness answered ≥1 question (drives turn metrics). */
export interface TurnTiming {
  turnStart: number;
  stopAt: number;
  reactionDoneAt: number;
  question: boolean;
  /** Time spent classifying an intermediate Stop while this turn remained open. */
  harnessPausedMs?: number;
}

export interface InteractionResult {
  outcome: InteractionOutcome;
  checkpoints?: CheckpointRecord[];
  idleContinuations?: { ts: number; text: string }[];
  turnCount: number;
  qna: QnaEntry[];
  events: TrajectoryEvent[];
  usage: Usage;
  /** Rendered snapshots captured at key moments (evidence, §7 collect). */
  screens: string[];
  transcriptPath: string;
  transcriptSource: 'authoritative' | 'fallback';
  /** Raw per-turn timeline (§12); persisted so stats re-derive retroactively (D8). */
  timeline: TurnTiming[];
  /** MEASURED agent execution time = Σ(stopAt − turnStart − harnessPausedMs). */
  agentPureMs: number;
  /** MEASURED harness reaction time = Σ(reactionDoneAt − stopAt + harnessPausedMs). */
  harnessReactMs: number;
  /** Readiness wall-clock (launching → ready), so lifecycle can bill launchMs vs interactMs. */
  readyMs: number;
  /** Agent model id where the CLI reported one (SessionStart payload), for per-model keying. */
  agentModel?: string;
  /** Reasoning effort the CLI reported running at (latest Stop-hook `effort`), when any
   *  turn's stop payload carried it (§5.2). Undefined for adapters with no effort surface. */
  agentEffort?: string;
}

export interface EngineDeps {
  session: TerminalSession;
  adapter: AgentAdapter;
  ctx: TrialContext;
  profile: AgentProfile;
  router: ModelRouter;
  qnaPolicy: string;
  qnaReferences?: boolean;
  checkpoint?: CheckpointOptions;
  /** End interaction in time for teardown, measured from trial start. */
  deadlineAt?: number;
  maxTurns?: number;
  maxWallClockMs?: number;
  pollIntervalMs?: number;
  now?: () => number;
  onQna?: (entry: QnaEntry) => void;
  log?: (msg: string, fields?: Record<string, unknown>) => void;
  /** (R2, orchestrator ruling) Wall-clock instant the agent process was spawned WITH
   *  the prompt already in its launch args (D15). Since the prompt is a launch
   *  argument, the agent starts working at spawn, not at readiness-settle — turn 1's
   *  `turnStart` anchors here so `agentPureMs` reflects real agent execution time
   *  instead of being swallowed into `launchMs`. Falls back to `now()` at the top of
   *  `run()` when the caller doesn't know a precise spawn instant (e.g. a bare unit
   *  test constructing the engine directly). */
  spawnedAt?: number;
}

const DEFAULT_POLL_MS = 25;
export const DEFAULT_MAX_TURNS = 100;
const TERMINATE_GRACE_MS = 2000;

type CheckAction = { action: 'answered' | 'follow-up' | 'terminate' | 'none' };

/** Deterministic "the turn ended by asking" heuristic: the final message ends with a
 *  question mark. Used to stop a completion marker (e.g. Codex `task_complete`) from
 *  swallowing a genuine turn-final question without an LLM call. */
function endsWithQuestion(msg: string | null): boolean {
  return msg !== null && msg.trim().endsWith('?');
}

/** Id of a reported background task that is a shell command; undefined for any other task. */
function shellTaskId(task: unknown): string | undefined {
  if (typeof task !== 'object' || task === null) return undefined;
  const { id, type } = task as { id?: unknown; type?: unknown };
  return type === 'shell' && typeof id === 'string' ? id : undefined;
}

export class InteractionEngine {
  private readonly session: TerminalSession;
  private readonly adapter: AgentAdapter;
  private readonly ctx: TrialContext;
  private readonly profile: AgentProfile;
  private readonly router: ModelRouter;
  private readonly qnaPolicy: string;
  private readonly qnaReferences: boolean;
  private readonly maxTurns: number;
  private readonly maxWallClockMs: number;
  private readonly pollMs: number;
  private readonly now: () => number;
  private readonly onQna: ((entry: QnaEntry) => void) | undefined;
  private readonly log: (msg: string, fields?: Record<string, unknown>) => void;
  private readonly spawnedAt: number | undefined;

  private readonly checkpoint: CheckpointOptions | undefined;
  private readonly checkpointStopPattern: RegExp | undefined;
  private readonly deadlineAt: number | undefined;
  private readonly checkpoints: CheckpointRecord[] = [];
  private backgroundWorkPending = false;
  /** Ids of the pending tasks when every one of them is a shell; otherwise empty. */
  private pendingShellIds: string[] = [];
  /** Shells already given up on: later Stops keep reporting them. */
  private readonly abandonedShellIds = new Set<string>();
  private nativeSessionId: string | undefined;
  private freeTextReplies = 0;
  private readonly idleContinuations: { ts: number; text: string }[] = [];
  private followUpTurn: CheckpointTurn | undefined;
  private pendingFinal: { message: string; stopAt: number } | undefined;
  private readonly qna: QnaEntry[] = [];
  private readonly screens: string[] = [];
  private readonly firedDialogs = new Set<string>();
  private readonly stopPath: string;

  private transcriptPath = '';
  private transcriptSource: 'authoritative' | 'fallback' = 'fallback';
  private agentModel: string | undefined;
  private agentEffort: string | undefined;
  private cachedEvents: TrajectoryEvent[] = [];
  private lastTranscriptSize = -1;
  private processedStopCount = 0;
  private turnCount = 0;
  private readyMs = 0;

  // --- Per-turn timeline (§12) -----------------------------------------------
  private readonly timeline: TurnTiming[] = [];
  /** When the current turn started (prompt/answer submitted); set at ready + after each reply. */
  private currentTurnStart = 0;
  private readonly pauses: { start: number; end: number }[] = [];

  private pausedBefore(stopAt: number): number {
    return this.pauses.reduce((sum, p) => sum + Math.max(0, Math.min(stopAt, p.end) - p.start), 0);
  }

  private recordPause(start: number): void {
    if (this.checkpoint) this.pauses.push({ start, end: this.now() });
  }

  /** Follow-ups start a new turn but do not count as questions the coding agent asked. */
  private recordTurn(stopAt: number, reactionDoneAt: number, question: boolean, continued = question): void {
    const paused = this.pausedBefore(stopAt);
    this.timeline.push({
      turnStart: this.currentTurnStart, stopAt, reactionDoneAt, question,
      ...(paused > 0 ? { harnessPausedMs: paused } : {}),
    });
    this.pauses.length = 0;
    if (continued) this.currentTurnStart = reactionDoneAt;
  }

  constructor(deps: EngineDeps) {
    this.session = deps.session;
    this.adapter = deps.adapter;
    this.ctx = deps.ctx;
    this.profile = deps.profile;
    this.router = deps.router;
    this.qnaPolicy = deps.qnaPolicy;
    this.qnaReferences = deps.qnaReferences ?? false;
    this.maxTurns = deps.maxTurns ?? DEFAULT_MAX_TURNS;
    this.maxWallClockMs = deps.maxWallClockMs ?? 10 * 60_000;
    this.pollMs = deps.pollIntervalMs ?? DEFAULT_POLL_MS;
    this.now = deps.now ?? Date.now;
    this.onQna = deps.onQna;
    this.log = deps.log ?? (() => {});
    this.spawnedAt = deps.spawnedAt;
    this.checkpoint = deps.checkpoint;
    const stopMessagePattern = this.checkpoint?.config.stopMessagePattern;
    this.checkpointStopPattern = stopMessagePattern ? new RegExp(stopMessagePattern, 'i') : undefined;
    this.deadlineAt = deps.deadlineAt;
    this.stopPath = join(this.ctx.ctrlDir, 'stop.jsonl');
  }

  get qnaLog(): QnaEntry[] {
    return this.qna;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  private recordQna(type: QnaEntry['type'], question: string, reply: Pick<QnaEntry, 'answer' | 'decisions'>): void {
    const entry: QnaEntry = { type, question, ...reply, ts: new Date().toISOString() };
    this.qna.push(entry);
    this.onQna?.(entry);
  }

  /** A classifier/workhorse call may take longer than the trial has left. Only its
   * caller may submit the returned text; an expired call cannot write to the PTY. */
  private async beforeDeadline<T>(operation: (signal?: AbortSignal) => Promise<T>): Promise<T> {
    if (this.deadlineAt === undefined) return operation();
    const remaining = this.deadlineAt - this.now();
    const expired = new CheckpointTimeout('trial deadline reached');
    if (remaining <= 0) throw expired;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        operation(controller.signal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(expired);
            controller.abort(expired);
          }, remaining);
        }),
      ]);
      if (this.now() >= this.deadlineAt) throw expired;
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  private async complete(lastMessage: string | null, stopAt: number): Promise<'follow-up' | 'terminate'> {
    this.pendingFinal = undefined;
    if (!this.checkpoint) {
      this.recordTurn(stopAt, this.now(), false);
      return 'terminate';
    }
    const { config, cwd } = this.checkpoint;
    let deadline = Math.min(this.deadlineAt ?? Infinity, this.now() + config.timeoutSec * 1000);
    const snapshot: CheckpointSnapshot & { sessionId: string } = {
      sessionId: this.ctx.sessionId,
      index: this.checkpoints.length + 1,
      stopAt,
      agentPureMs: this.timeline.reduce(
        (ms, t) => ms + Math.max(0, t.stopAt - t.turnStart - (t.harnessPausedMs ?? 0)),
        Math.max(0, stopAt - this.currentTurnStart - this.pausedBefore(stopAt)),
      ),
      lastMessage,
    };
    this.log(`checkpoint ${snapshot.index}: started`);
    let waits = 0;
    let waitedMs = 0;
    try {
      if (config.captureUsage && this.adapter.captureUsageScreen) {
        const screen = await this.adapter.captureUsageScreen(this.session, deadline);
        if (screen !== undefined) snapshot.usageScreen = screen;
      }
      let reply: CheckpointReply;
      for (;;) {
        reply = await runCheckpoint(this.checkpoint, {
          ...snapshot, spawnedAt: this.spawnedAt, caseName: this.ctx.caseName, agentId: this.ctx.agentId, repeat: this.ctx.repeat,
          caseDir: cwd, workspacePath: this.ctx.workspace, ctrlDir: this.ctx.ctrlDir,
          transcriptPath: this.transcriptPath, qna: this.qna, idleContinuations: this.idleContinuations,
          waits, waitedMs,
        }, deadline, this.now);
        if (this.now() >= deadline) throw new CheckpointTimeout('checkpoint deadline reached');
        if (reply.action !== 'wait') break;
        const delayMs = await this.waitForRecheck(config, reply.recheckAfterSec * 1000, waitedMs);
        this.log(`checkpoint ${snapshot.index}: waited ${Math.round(delayMs / 1000)}s${reply.reason ? ` (${reply.reason})` : ''}`);
        waits += 1;
        waitedMs += delayMs;
        // Each recheck gets its own command deadline; the trial deadline still bounds it.
        deadline = Math.min(this.deadlineAt ?? Infinity, this.now() + config.timeoutSec * 1000);
      }
      if (this.session.hasExited) throw new CheckpointError('agent exited during completion checkpoint');
      if (reply.action === 'follow-up') {
        // The slow checkpoint (/usage, browser/validator work) may have queued
        // old Stop hooks. Consume those BEFORE sending the next turn's prompt.
        this.readNewStopSignals();
        this.followUpTurn = new CheckpointTurn(this.readEvents().length, reply.text);
        await this.session.submitLine(reply.text);
      }
      this.checkpoints.push({ ...snapshot, ...reply, ...(waits ? { waits, waitedMs } : {}) });
      this.log(`checkpoint ${snapshot.index}: ${reply.action}`);
      this.recordTurn(stopAt, this.now(), false, reply.action === 'follow-up');
      return reply.action === 'follow-up' ? 'follow-up' : 'terminate';
    } catch (err) {
      const failure = err instanceof CheckpointTimeout ? err : new CheckpointError(err instanceof Error ? err.message : String(err));
      this.checkpoints.push({ ...snapshot, action: failure instanceof CheckpointTimeout ? 'timeout' : 'error', error: failure.message });
      this.log(`checkpoint ${snapshot.index}: ${failure instanceof CheckpointTimeout ? 'timeout' : 'error'}`);
      this.recordTurn(stopAt, this.now(), false);
      throw failure;
    }
  }

  /**
   * Hold the completion open while the case waits for something it cannot yet see
   * (background agent work, a gap between reminders). Returns the time waited.
   * The agent process stays open, and the wait ends early only by failing.
   */
  private async waitForRecheck(config: CheckpointConfig, requestedMs: number, waitedMs: number): Promise<number> {
    const maxMs = (config.maxWaitSec ?? 0) * 1000;
    if (maxMs <= 0) throw new CheckpointError('checkpoint asked to wait but checkpoint.maxWaitSec is not set');
    if (waitedMs >= maxMs) throw new CheckpointError(`checkpoint wait limit reached (${config.maxWaitSec}s)`);
    const delayMs = Math.min(requestedMs, maxMs - waitedMs);
    const started = this.now();
    if (this.deadlineAt !== undefined && started + delayMs >= this.deadlineAt) throw new CheckpointTimeout('trial deadline reached while waiting');
    while (this.now() - started < delayMs) {
      if (this.session.hasExited) throw new CheckpointError('agent exited while the completion checkpoint waited');
      await this.sleep(Math.min(1000, delayMs - (this.now() - started)));
    }
    return this.now() - started;
  }

  /** Best-effort agent model id from the SessionStart ctrl payload (per-model keying,
   *  §12). Claude/mock report `model`; Codex may not — undefined then. */
  private readAgentModel(): string | undefined {
    const startPath = join(this.ctx.ctrlDir, 'session-start.json');
    if (!existsSync(startPath)) return undefined;
    try {
      const payload = JSON.parse(readFileSync(startPath, 'utf8')) as { model?: unknown; session_id?: unknown };
      if (typeof payload.session_id === 'string') this.nativeSessionId = payload.session_id;
      return typeof payload.model === 'string' && payload.model !== '' ? payload.model : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Re-locate the transcript while the current path does not exist yet. Codex has no
   * `--session-id`, so on the fallback path its rollout file may not exist at t0 (the
   * adapter returns a non-existent sentinel); `locateTranscript` is idempotent and
   * cheap, so we retry it until a real file appears (otherwise the trajectory stays
   * empty forever and the agent flies blind). Once the file exists we stop re-locating.
   */
  private async ensureTranscript(): Promise<void> {
    if (this.transcriptPath !== '' && existsSync(this.transcriptPath)) return;
    try {
      const located = await this.adapter.locateTranscript(this.ctx);
      if (located.path !== this.transcriptPath) {
        this.transcriptPath = located.path;
        this.transcriptSource = located.kind;
        this.lastTranscriptSize = -1; // force a re-read
        if (existsSync(located.path)) this.agentModel = this.readAgentModel();
      }
    } catch {
      // keep the current (sentinel) path; try again next tick
    }
  }

  private transcriptSize(): number {
    if (!existsSync(this.transcriptPath)) return 0;
    try {
      return statSync(this.transcriptPath).size;
    } catch {
      return 0;
    }
  }

  private readEvents(): TrajectoryEvent[] {
    const size = this.transcriptSize();
    if (size === this.lastTranscriptSize) return this.cachedEvents;
    this.lastTranscriptSize = size;
    if (size === 0 || !existsSync(this.transcriptPath)) {
      this.cachedEvents = [];
      return this.cachedEvents;
    }
    try {
      this.cachedEvents = this.adapter.parseEvents(readFileSync(this.transcriptPath, 'utf8'));
    } catch {
      // leave cache as-is on a transient read error
    }
    return this.cachedEvents;
  }

  /**
   * (R1, orchestrator ruling) Blank lines are dropped and any line carrying more
   * than one concatenated JSON object (the newline-loss failure mode) is
   * defensively re-split — see `stop-reader.ts`. `processedStopCount` counts
   * extracted JSON items, not raw lines, so it stays correct under either shape.
   */
  private readNewStopSignals(): CanonicalStopSignal[] {
    if (!existsSync(this.stopPath)) return [];
    let content: string;
    try {
      content = readFileSync(this.stopPath, 'utf8');
    } catch {
      return [];
    }
    const items = extractJsonObjectStrings(content);
    if (items.length <= this.processedStopCount) return [];
    const fresh = items.slice(this.processedStopCount);
    this.processedStopCount = items.length;
    const signals: CanonicalStopSignal[] = [];
    for (const item of fresh) {
      const sig = this.adapter.parseStopSignal(item);
      // A subagent hook sharing the control directory cannot advance the trial.
      if (sig && (!this.checkpoint || !this.nativeSessionId || !sig.sessionId || sig.sessionId === this.nativeSessionId)) {
        signals.push(sig);
      }
    }
    return signals;
  }

  private processDialogPatterns(snapshot: string): void {
    for (const rule of this.profile.dialogPatterns ?? []) {
      if (this.firedDialogs.has(rule.pattern)) continue;
      let re: RegExp;
      try {
        re = new RegExp(rule.pattern);
      } catch {
        continue;
      }
      if (re.test(snapshot)) {
        this.firedDialogs.add(rule.pattern);
        // Deterministic dialog clearing — NOT P3 input injection.
        void this.session.write(rule.send);
      }
    }
  }

  /** Await PTY exit up to a grace, then hard-kill. */
  private async awaitExit(graceMs: number): Promise<void> {
    const deadline = Math.min(this.now() + graceMs, this.deadlineAt ?? Infinity);
    while (!this.session.hasExited && this.now() < deadline) {
      await this.sleep(this.pollMs);
    }
    if (!this.session.hasExited) this.session.kill();
  }

  // --- Readiness (launching → ready) -----------------------------------------
  private async waitForReadiness(): Promise<'ready' | 'agent-crash'> {
    const monitor = new ChangeMonitor();
    const banner = this.profile.readiness.bannerPattern;
    const bannerRe = banner ? new RegExp(banner) : null;
    const start = this.now();
    for (;;) {
      if (this.session.hasExited) return 'agent-crash';
      if (this.deadlineAt !== undefined && this.now() >= this.deadlineAt) throw new CheckpointTimeout('trial deadline reached during readiness');
      if (this.now() - start > this.maxWallClockMs) return 'agent-crash';
      const snapshot = this.session.snapshot();
      this.processDialogPatterns(snapshot);
      if (bannerRe && bannerRe.test(snapshot)) {
        this.screens.push(snapshot);
        return 'ready';
      }
      if (!bannerRe && snapshot.trim() !== '') {
        const now = this.now();
        monitor.update({ screen: snapshot, transcriptSize: 0 }, now);
        if (monitor.unchangedMs(now) >= this.profile.readiness.quietMs) {
          this.screens.push(snapshot);
          return 'ready';
        }
      }
      await this.sleep(this.pollMs);
    }
  }

  // --- Turn handling (§6 rows 2/3/4) -----------------------------------------
  private async handleStop(
    signal: CanonicalStopSignal,
    snapshot: string,
    events: TrajectoryEvent[],
  ): Promise<'answered' | 'follow-up' | 'terminate' | 'keep-waiting'> {
    if (signal.backgroundTasks || signal.lastAssistantMessage?.trim()) {
      const pending = (signal.backgroundTasks ?? []).filter((task) => {
        const id = shellTaskId(task);
        return id === undefined || !this.abandonedShellIds.has(id);
      });
      const ids = pending.map(shellTaskId);
      this.backgroundWorkPending = pending.length > 0;
      this.pendingShellIds = ids.every((id) => id !== undefined) ? (ids as string[]) : [];
    }
    this.turnCount += 1;
    // Capture the observed reasoning effort the CLI ran at (§5.2): the Stop payload
    // reports it (claude: `effort.level`), so keep the latest non-empty value across
    // turns — this is the observed truth compared against the requested effort.
    if (signal.effort !== undefined && signal.effort !== '') this.agentEffort = signal.effort;
    // stopAt: the Stop signal marks the end of the agent's own execution for this turn.
    const stopAt = this.now();
    const rechecks = this.checkpoint?.config.idleContinue || this.checkpoint?.config.backgroundShellQuietSec;
    if (rechecks && signal.lastAssistantMessage?.trim()) {
      this.pendingFinal = { message: signal.lastAssistantMessage, stopAt };
    }
    const base = this.adapter.classifyTurn(signal); // deterministic pre-gate (P4)
    // row 4 (deterministic): a `working` continuation is NOT a turn boundary — the
    // agent is still executing, so we don't close the turn (currentTurnStart holds).
    if (base === 'working') return 'keep-waiting';
    if (base === 'done') {
      if (this.checkpoint && this.backgroundWorkPending) return 'keep-waiting';
      return this.complete(signal.lastAssistantMessage, stopAt);
    }

    const message = signal.lastAssistantMessage;
    if (message?.trim() && !endsWithQuestion(message) && this.checkpointStopPattern?.test(message)) {
      if (this.backgroundWorkPending) return 'keep-waiting';
      this.log('stop matched the checkpoint message pattern');
      return this.complete(message, stopAt);
    }

    // Deterministic completion marker in the trajectory corroborates done (P4, §10.2)
    // → terminate without an LLM call — BUT only when the turn-final message is not a
    // question. Codex emits `task_complete` at the END OF EVERY turn, including a turn
    // that ended by ASKING (verified live: it asks free-text when `request_user_input`
    // is unavailable, then task_completes). Treating that as done swallowed the question
    // and never answered it. A message ending in '?' is a genuine question → fall
    // through to classification/answer; anything else keeps the cheap deterministic
    // done-path (preserves the no-LLM done shortcut for real completions).
    if (this.adapter.detectCompletion?.(events) && !endsWithQuestion(signal.lastAssistantMessage)) {
      if (this.checkpoint && this.backgroundWorkPending) return 'keep-waiting';
      return this.complete(signal.lastAssistantMessage, stopAt);
    }

    return this.classifyFinal(signal.lastAssistantMessage ?? '', snapshot, stopAt, true);
  }

  private async classifyFinal(
    question: string,
    snapshot: string,
    stopAt: number,
    isStop: boolean,
  ): Promise<'answered' | 'follow-up' | 'terminate' | 'keep-waiting'> {
    const started = this.now();
    const cls = await this.beforeDeadline((signal) => classifyStopMessage(this.router, question, signal));
    if (this.checkpoint) this.log(`stop classified as ${cls}`);
    if (cls === 'working' || (cls === 'done' && this.checkpoint && this.backgroundWorkPending)) {
      this.recordPause(started);
      return 'keep-waiting';
    }
    if (cls === 'done') return this.complete(question, stopAt);

    // Only a native free-text reply to an actual Stop consumes this cap.
    const cap = this.checkpoint?.config.maxRepliesBeforeCompletion;
    if (isStop && cap !== undefined && !this.checkpoints.length) {
      if (this.freeTextReplies >= cap) throw new CheckpointError(`pre-completion reply limit reached (${cap})`);
      this.freeTextReplies++;
    }
    const reply = await this.beforeDeadline((signal) => composeAnswer(this.router, this.qnaPolicy, question, snapshot, this.qnaReferences, signal));
    this.pendingFinal = undefined;
    this.recordQna('free-text', question, reply);
    await this.session.submitLine(reply.answer);
    this.recordTurn(stopAt, this.now(), true); // reply typed → next turn starts now
    return 'answered';
  }

  /**
   * The escalation check set shared by the stall detector (row 1 & row 5) and the
   * freeze watchdog's first window (row 6): structured question first, then — only
   * for screen-reader/hybrid profiles and only when no Stop/structured question is
   * pending — a screen classification.
   */
  private async runChecks(snapshot: string, events: TrajectoryEvent[]): Promise<CheckAction> {
    // The stall/freeze that triggered these checks is itself the "agent stopped"
    // moment for timeline accounting (a structured question may fire no Stop hook).
    const stopAt = this.now();
    // Row 1: pending structured question (stall/freeze confirms the TUI is waiting).
    // Prefer the transcript signal; fall back to the SCREEN for CLIs that buffer the
    // pending question out of the transcript (e.g. Claude Code AskUserQuestion).
    // Runs on EVERY settled screen (per-episode) — never latched off after the first
    // answer, so multi-gate and multi-part (tabbed) questions each get answered as they
    // surface (answer → Enter advances → observe next → answer → … → Submit). Re-answer
    // of the SAME screen is prevented by run()'s per-episode change gate (screen-change
    // is the sole detector), not by a one-shot flag.
    {
      let sq = this.adapter.detectStructuredQuestion(events);
      let fromScreen = false;
      if (!sq && this.adapter.detectScreenQuestion) {
        sq = this.adapter.detectScreenQuestion(snapshot);
        fromScreen = sq !== null;
      }
      if (sq) {
        const reply = await this.beforeDeadline((abortSignal) => composeAnswer(this.router, this.qnaPolicy, sq, snapshot, this.qnaReferences, abortSignal));
        this.pendingFinal = undefined;
        this.recordQna('structured', sq.question, reply);
        // A screen menu is answered by navigation keystrokes (adapter-native), not by
        // typing a line; the transcript path uses the ordinary typed reply.
        if (fromScreen && this.adapter.submitStructuredAnswer) {
          await this.adapter.submitStructuredAnswer(this.session, sq, reply.answer);
        } else {
          await this.session.submitLine(reply.answer);
        }
        this.turnCount += 1;
        this.recordTurn(stopAt, this.now(), true); // reply sent → next turn starts now
        return { action: 'answered' };
      }
    }
    // Row 5: screen-reader/hybrid only — classify the settled screen.
    if (this.profile.strategy === 'screen-reader' || this.profile.strategy === 'hybrid') {
      const kind = await this.beforeDeadline((abortSignal) => classifyScreen(this.router, snapshot, abortSignal));
      if (kind === 'input-prompt') {
        const reply = await this.beforeDeadline((abortSignal) => composeAnswer(this.router, this.qnaPolicy, snapshot, snapshot, this.qnaReferences, abortSignal));
        this.pendingFinal = undefined;
        this.recordQna('free-text', snapshot, reply);
        await this.session.submitLine(reply.answer);
        this.turnCount += 1;
        this.recordTurn(stopAt, this.now(), true);
        return { action: 'answered' };
      }
      if (kind === 'finished') {
        if (this.checkpoint && (this.backgroundWorkPending || (this.followUpTurn && !this.followUpTurn.hasAssistantReply(events)))) {
          this.recordPause(stopAt);
          return { action: 'none' };
        }
        return { action: await this.complete(snapshot, stopAt) };
      }
      this.recordPause(stopAt); // screen classifier observed ongoing work
    }
    return { action: 'none' };
  }

  private buildResult(outcome: InteractionOutcome): InteractionResult {
    const events = this.readEvents();
    let agentPureMs = 0;
    let harnessReactMs = 0;
    for (const t of this.timeline) {
      const paused = t.harnessPausedMs ?? 0;
      agentPureMs += Math.max(0, t.stopAt - t.turnStart - paused);
      harnessReactMs += Math.max(0, t.reactionDoneAt - t.stopAt) + paused;
    }
    return {
      outcome,
      ...(this.checkpoint ? { checkpoints: this.checkpoints, idleContinuations: this.idleContinuations } : {}),
      turnCount: this.turnCount,
      qna: this.qna,
      events,
      usage: this.adapter.extractUsage(events),
      screens: this.screens,
      transcriptPath: this.transcriptPath,
      transcriptSource: this.transcriptSource,
      timeline: this.timeline,
      agentPureMs,
      harnessReactMs,
      readyMs: this.readyMs,
      ...(this.agentModel !== undefined ? { agentModel: this.agentModel } : {}),
      ...(this.agentEffort !== undefined ? { agentEffort: this.agentEffort } : {}),
    };
  }

  private async finish(outcome: InteractionOutcome): Promise<InteractionResult> {
    this.screens.push(this.session.snapshot());
    await this.adapter.terminate(this.session);
    await this.awaitExit(TERMINATE_GRACE_MS);
    return this.buildResult(outcome);
  }

  async run(): Promise<InteractionResult> {
    try {
      return await this.interact();
    } catch (err) {
      if (!(err instanceof CheckpointTimeout || err instanceof CheckpointError)) throw err;
      this.log(err.message);
      this.screens.push(this.session.snapshot());
      this.session.kill();
      return this.buildResult(err instanceof CheckpointTimeout ? 'timeout' : 'checkpoint-error');
    }
  }

  private async interact(): Promise<InteractionResult> {
    const readyStart = this.now();
    // (R2, orchestrator ruling) The prompt is a launch argument (D15) — the agent
    // starts working the instant its process is spawned WITH that prompt, not when
    // the harness's readiness detector later settles (banner/quiet). Anchoring turn
    // 1's `turnStart` at readiness-settle instead of spawn misattributes the agent's
    // real think time (which happens WHILE the screen is still busy, i.e. exactly
    // the window readiness is waiting out) into `launchMs`, leaving `agentPureMs`
    // near-zero for single-turn trials. `spawnedAt` (measured by the caller at the
    // actual PTY spawn instant) is the correct anchor; fall back to `readyStart`
    // (this method's own entry, still earlier than ready-settle) when the caller
    // doesn't supply one.
    this.currentTurnStart = this.spawnedAt ?? readyStart;
    const ready = await this.waitForReadiness();
    this.readyMs = Math.max(0, this.now() - readyStart);
    if (ready === 'agent-crash') return this.buildResult('agent-crash');

    const located = await this.adapter.locateTranscript(this.ctx);
    this.transcriptPath = located.path;
    this.transcriptSource = located.kind;
    this.agentModel = this.readAgentModel();

    const monitor = new ChangeMonitor();
    let lastKey: string | null = null;
    let checksRanThisEpisode = false;
    let freezeWindow1Logged = false;
    const start = this.now();
    const windowMs = this.profile.freeze.windowMs;

    for (;;) {
      if (this.session.hasExited) {
        // PTY died before we asked it to (no terminate in flight) → crash.
        return this.buildResult('agent-crash');
      }
      const now = this.now();
      if (this.deadlineAt !== undefined && now >= this.deadlineAt) throw new CheckpointTimeout('trial deadline reached');
      if (now - start > this.maxWallClockMs) {
        this.screens.push(this.session.snapshot());
        await this.adapter.terminate(this.session);
        await this.awaitExit(TERMINATE_GRACE_MS);
        return this.buildResult('timeout');
      }
      if (this.turnCount > this.maxTurns) {
        await this.adapter.terminate(this.session);
        await this.awaitExit(TERMINATE_GRACE_MS);
        return this.buildResult('timeout');
      }

      // Codex fallback: the rollout may appear after t0 — keep trying to locate it
      // until a real transcript file exists (otherwise events stay empty forever).
      await this.ensureTranscript();

      const snapshot = this.session.snapshot();
      const events = this.readEvents();
      const size = this.transcriptSize();

      this.processDialogPatterns(snapshot);

      monitor.update({ screen: snapshot, transcriptSize: size }, now);
      if (monitor.key !== lastKey) {
        lastKey = monitor.key;
        checksRanThisEpisode = false;
        freezeWindow1Logged = false;
      }

      // (1) Turn loop — Stop signals drive everything first (§6).
      const fresh = this.readNewStopSignals();
      const stops = this.followUpTurn?.take(fresh, events) ?? fresh;
      if (stops.length > 0) {
        let terminate = false;
        for (const sig of stops) {
          const action = await this.handleStop(sig, snapshot, events);
          if (action === 'follow-up') break; // rest of this batch predates the new prompt
          if (action === 'terminate') {
            terminate = true;
            break;
          }
        }
        if (terminate) {
          return this.finish('done');
        }
        monitor.reset();
        lastKey = null;
        continue;
      }

      const unchanged = monitor.unchangedMs(now);

      // A background shell that never ends must not hold completion until the deadline.
      // Give up on the shells only; the classifier still decides whether the agent is done.
      const shellQuietSec = this.checkpoint?.config.backgroundShellQuietSec;
      if (shellQuietSec !== undefined && this.pendingShellIds.length > 0 && this.pendingFinal && unchanged >= shellQuietSec * 1000) {
        this.log(`no change for ${shellQuietSec}s: stopped waiting for background shell(s) ${this.pendingShellIds.join(', ')}`);
        for (const id of this.pendingShellIds) this.abandonedShellIds.add(id);
        this.pendingShellIds = [];
        this.backgroundWorkPending = false;
        const { message, stopAt } = this.pendingFinal;
        if ((await this.classifyFinal(message, snapshot, stopAt, false)) === 'terminate') return this.finish('done');
        monitor.reset();
        lastKey = null;
        continue;
      }

      // (2) Freeze watchdog (zero change; stricter than stall).
      if (unchanged >= 2 * windowMs && !(this.checkpoint && this.backgroundWorkPending)) {
        // Second consecutive identical window → deterministic fail-safe (row 7).
        this.log('freeze watchdog: agent-hung', { unchangedMs: unchanged });
        this.screens.push(snapshot);
        await this.adapter.terminate(this.session);
        await this.awaitExit(TERMINATE_GRACE_MS);
        return this.buildResult('agent-hung');
      }
      if (unchanged >= windowMs && !freezeWindow1Logged) {
        freezeWindow1Logged = true;
        this.log('freeze watchdog: first window', { unchangedMs: unchanged });
        // Row 6: run the checks once. Unified with the stall escalation below via
        // `checksRanThisEpisode` so the same static screen is never checked twice.
        if (!checksRanThisEpisode) {
          checksRanThisEpisode = true;
          const res = await this.runChecks(snapshot, events);
          if (res.action === 'terminate') {
            await this.adapter.terminate(this.session);
            await this.awaitExit(TERMINATE_GRACE_MS);
            return this.buildResult('done');
          }
          if (res.action === 'follow-up') {
            monitor.reset();
            lastKey = null;
            continue;
          }
          if (res.action === 'answered') {
            // Restart the freeze timer after injecting input, but KEEP `lastKey`: the
            // just-answered screen stays the current episode so it is not re-answered.
            // A real screen change (menu clears / next tab or question) re-arms the gate.
            monitor.reset();
            continue;
          }
        }
        const idle = this.checkpoint?.config.idleContinue;
        if (idle && !this.backgroundWorkPending) {
          // A Stop initially classified as working may be waiting for us after
          // all. Reclassify only its unanswered final message, once per window.
          if (this.pendingFinal) {
            const { message, stopAt } = this.pendingFinal;
            const action = await this.classifyFinal(message, snapshot, stopAt, false);
            if (action === 'terminate') {
              return this.finish('done');
            }
            if (action !== 'keep-waiting') {
              monitor.reset();
              lastKey = null;
              continue;
            }
          }
          if (this.idleContinuations.length >= idle.maxReplies) throw new CheckpointError(`idle reply limit reached (${idle.maxReplies})`);
          this.pendingFinal = undefined;
          await this.session.submitLine(idle.text);
          this.idleContinuations.push({ ts: now, text: idle.text });
          this.recordTurn(now, this.now(), false, true);
          monitor.reset();
          lastKey = null;
        }
        continue;
      }

      // (3) Stall detector (output settled) → escalate once per episode (rows 1 & 5).
      if (unchanged >= this.profile.stall.quietMs && !checksRanThisEpisode) {
        checksRanThisEpisode = true;
        const res = await this.runChecks(snapshot, events);
        if (res.action === 'terminate') {
          await this.adapter.terminate(this.session);
          await this.awaitExit(TERMINATE_GRACE_MS);
          return this.buildResult('done');
        }
        if (res.action === 'follow-up') {
          monitor.reset();
          lastKey = null;
          continue;
        }
        if (res.action === 'answered') {
          // Restart the stall timer after injecting input, but KEEP `lastKey`: the
          // just-answered screen stays the current episode so it is not re-answered.
          // A real screen change (menu clears / next tab or question) re-arms the gate.
          monitor.reset();
        }
        continue;
      }

      await this.sleep(this.pollMs);
    }
  }
}
