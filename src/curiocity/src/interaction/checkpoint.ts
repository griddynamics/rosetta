import { spawn } from 'node:child_process';
import { z } from 'zod';
import type { CheckpointConfig } from '../config/schema';
import type { QnaEntry } from '../shared/trajectory';

export interface CheckpointOptions {
  config: CheckpointConfig;
  cwd: string;
  env: Record<string, string>;
}

export interface CheckpointSnapshot {
  index: number;
  stopAt: number;
  agentPureMs: number;
  lastMessage: string | null;
  usageScreen?: string;
}

export interface CheckpointInput extends CheckpointSnapshot {
  /** Wall-clock instant when this trial spawned its agent PTY. */
  spawnedAt?: number;
  sessionId: string;
  caseName: string;
  agentId: string;
  repeat: number;
  caseDir: string;
  workspacePath: string;
  transcriptPath: string;
  ctrlDir: string;
  qna: QnaEntry[];
  idleContinuations: { ts: number; text: string }[];
  /** `wait` replies already given for this completion, and the time spent on them. */
  waits: number;
  waitedMs: number;
}

const replySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('finish') }).strict(),
  z.object({ action: z.literal('wait'), recheckAfterSec: z.number().int().positive(), reason: z.string().optional() }).strict(),
  z.object({ action: z.literal('follow-up'), text: z.string().refine((text) => text.trim().length > 0) }).strict(),
]);

export type CheckpointReply = z.infer<typeof replySchema>;

export class CheckpointTimeout extends Error {}
export class CheckpointError extends Error {}

/** A trusted case executable handles just this completion; its descendants share a
 * process group so a slow browser/helper cannot outlive this checkpoint's deadline. */
export function runCheckpoint(
  { config, cwd, env }: CheckpointOptions,
  input: CheckpointInput,
  deadlineAt: number,
  now = Date.now,
): Promise<CheckpointReply> {
  const ms = deadlineAt - now();
  if (ms <= 0) return Promise.reject(new CheckpointTimeout('checkpoint deadline reached'));
  return new Promise((resolve, reject) => {
    // The result is persisted. Keep arbitrary command diagnostics (which may
    // include its environment) out of the trial JSON.
    const child = spawn(config.command, config.args, { cwd, env, detached: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let stdout = '';
    let bytes = 0;
    let terminated: Error | undefined;
    function abort(error: Error): void {
      if (terminated) return;
      terminated = error;
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
      // A subprocess can retain an inherited output descriptor even after the
      // command itself exits. Never wait beyond the deadline for pipe closure.
      clearTimeout(timer);
      child.stdin.destroy();
      child.stdout.destroy();
      reject(error);
    }
    const timer = setTimeout(() => abort(new CheckpointTimeout('checkpoint deadline reached')), ms);
    child.once('error', (err) => {
      clearTimeout(timer);
      reject(new CheckpointError(`cannot start checkpoint: ${err.message}`));
    });
    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      bytes += Buffer.byteLength(data);
      if (bytes > 1024 * 1024) abort(new CheckpointError('checkpoint reply exceeds 1 MiB'));
      else stdout += data;
    });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (terminated) return;
      if (code !== 0) return reject(new CheckpointError(`checkpoint exited with ${signal ?? `code ${code}`}`));
      try {
        resolve(replySchema.parse(JSON.parse(stdout)));
      } catch {
        reject(new CheckpointError('invalid checkpoint reply: expected finish, wait or a nonempty follow-up'));
      }
    });
    child.stdin.on('error', () => { /* An early exit is reported on close. */ });
    child.stdin.end(JSON.stringify(input));
  });
}
