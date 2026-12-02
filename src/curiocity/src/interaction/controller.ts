import { spawn } from 'node:child_process';
import { z } from 'zod';
import type { ControllerConfig } from '../config/schema';
import { CuriocityError } from '../shared/errors';
import { qnaEntrySchema } from '../shared/trajectory';

/**
 * Case controller (§6): an external program that drives the conversation in place of
 * the fast classifier and the free-text workhorse. The engine runs it once per event
 * — a new process each time, cwd = the case folder, a JSON object on stdin, a JSON
 * object on stdout. It keeps its own memory between calls in a file of its choice
 * (e.g. `<ctrlDir>/controller-state.json`); the engine passes no state.
 *
 * Events:
 *  - `stop`  — every Stop with a non-empty final message;
 *  - `idle`  — the first freeze window (zero screen and transcript change);
 *  - `usage` — reply to the controller's own `usage` action, carrying the captured
 *              `/usage` screen (`usageScreen`).
 * AskUserQuestion menus stay with the workhorse; their answers arrive in `qna`.
 *
 * Actions: `send` (type the text, close the turn), `wait` (send nothing, keep the
 * turn open), `end` (end the session; optional `status` kept for the report),
 * `usage` (capture the CLI's `/usage` screen, then call again with `event: "usage"`).
 */

export const controllerSendKindSchema = z.enum(['answer', 'method-step', 'hidden-check', 'follow-up', 'post-prompt']);

const costField = { costUsd: z.number().nonnegative().optional() };

export const controllerOutputSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('send'),
    text: z.string().min(1),
    kind: controllerSendKindSchema,
    meta: z.record(z.unknown()).optional(),
    ...costField,
  }),
  z.object({ action: z.literal('wait'), ...costField }),
  z.object({ action: z.literal('end'), status: z.string().min(1).optional(), ...costField }),
  z.object({ action: z.literal('usage'), ...costField }),
]);
export type ControllerOutput = z.infer<typeof controllerOutputSchema>;

export type ControllerEvent = 'stop' | 'idle' | 'usage';

export interface ControllerInput {
  event: ControllerEvent;
  /** Stop count so far (every Stop, including empty-message ones). */
  turn: number;
  lastMessage: string | null;
  /** Running background tasks the agent reported on its last Stop (Claude Code). */
  backgroundTasks: unknown[];
  sessionId: string;
  transcriptPath: string;
  workspacePath: string;
  ctrlDir: string;
  caseDir: string;
  qna: z.infer<typeof qnaEntrySchema>[];
  timing: { agentPureMs: number; harnessReactMs: number; elapsedMs: number };
  /** Runner-reported harness LLM cost so far (USD), when known. */
  harnessCostUsd: number;
  /** Only on `event: "usage"`: the captured `/usage` screen text. */
  usageScreen?: string;
}

/** One controller call, for the trial result (duration per call goes to the report). */
export interface ControllerCall {
  event: ControllerEvent;
  action: ControllerOutput['action'] | 'error';
  kind?: string;
  startedAt: number;
  ms: number;
  costUsd?: number;
}

export class ControllerError extends CuriocityError {
  constructor(message: string) {
    super(message, 'CONTROLLER_FAILED');
  }
}

/** The call was cut by the trial's soft deadline (not a controller failure). */
export class ControllerDeadlineError extends CuriocityError {
  constructor() {
    super('controller call stopped at the soft trial deadline', 'CONTROLLER_DEADLINE');
  }
}

export interface RunControllerOptions {
  cwd: string;
  env?: NodeJS.ProcessEnv;
  /** Absolute soft deadline (epoch ms); the call's process group is killed there. */
  deadlineAt?: number;
  now?: () => number;
}

/**
 * Run one controller call. The process gets its own process group, so a timeout or
 * the soft deadline kills everything it started (its `claude -p` helpers, a browser).
 */
export function runController(
  cfg: ControllerConfig,
  input: ControllerInput,
  opts: RunControllerOptions,
): Promise<ControllerOutput> {
  const now = opts.now ?? Date.now;
  return new Promise((resolve, reject) => {
    const child = spawn(cfg.command, cfg.args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let cut: 'timeout' | 'deadline' | undefined;
    const killGroup = (): void => {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        try {
          child.kill('SIGKILL');
        } catch {
          /* already gone */
        }
      }
    };
    const timeoutMs = cfg.timeoutSec * 1000;
    const toDeadline = opts.deadlineAt !== undefined ? Math.max(0, opts.deadlineAt - now()) : Infinity;
    const timer = setTimeout(
      () => {
        cut = toDeadline < timeoutMs ? 'deadline' : 'timeout';
        killGroup();
      },
      Math.min(timeoutMs, toDeadline),
    );
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')));
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new ControllerError(`cannot run controller "${cfg.command}": ${err.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (cut === 'deadline') return reject(new ControllerDeadlineError());
      if (cut === 'timeout') return reject(new ControllerError(`controller call timed out after ${cfg.timeoutSec} s`));
      if (code !== 0) {
        return reject(new ControllerError(`controller exited ${code}: ${(stderr || stdout).trim().slice(0, 500)}`));
      }
      let raw: unknown;
      try {
        raw = JSON.parse(stdout);
      } catch {
        return reject(new ControllerError(`controller printed no JSON object: ${stdout.trim().slice(0, 300)}`));
      }
      const parsed = controllerOutputSchema.safeParse(raw);
      if (!parsed.success) {
        return reject(new ControllerError(`controller output is invalid: ${parsed.error.message.slice(0, 300)}`));
      }
      resolve(parsed.data);
    });
    child.stdin.on('error', () => {
      // the controller exited before reading stdin; its exit status reports it
    });
    child.stdin.end(JSON.stringify(input));
  });
}
