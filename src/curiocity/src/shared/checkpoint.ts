import { z } from 'zod';

/** A case command invoked when the runner detects completion, while the PTY is still open. */
export const checkpointConfigSchema = z.object({
  command: z.string().min(1),
  args: z.array(z.string()).default([]),
  timeoutSec: z.number().int().positive().default(60),
  captureUsage: z.boolean().default(false),
  stopMessagePattern: z.string().trim().min(1).refine((value) => {
    try { new RegExp(value, 'i'); return true; } catch { return false; }
  }, 'Expected a valid stop-message regular expression').optional(),
  maxRepliesBeforeCompletion: z.number().int().nonnegative().optional(),
  /** Total time one completion may spend in `wait` replies. Without it, a `wait` reply is an error. */
  maxWaitSec: z.number().int().positive().optional(),
  idleContinue: z.object({
    text: z.string().trim().min(1),
    maxReplies: z.number().int().positive(),
  }).optional(),
  /** When screen and transcript are unchanged this long and only background shells keep
   *  the completion open, stop waiting for those shells. Unset: wait for them until the
   *  trial deadline. Subagents and other task types are always waited for. */
  backgroundShellQuietSec: z.number().int().positive().optional(),
}).strict();
export type CheckpointConfig = z.infer<typeof checkpointConfigSchema>;

/** Evidence for one detected completion. Follow-ups are separate from answers to agent questions. */
export const checkpointRecordSchema = z.object({
  sessionId: z.string(),
  index: z.number().int().positive(),
  lastMessage: z.string().nullable(),
  stopAt: z.number(),
  agentPureMs: z.number().nonnegative(),
  usageScreen: z.string().optional(),
  action: z.enum(['follow-up', 'finish', 'timeout', 'error']),
  text: z.string().optional(),
  error: z.string().optional(),
  /** How many `wait` replies preceded this decision, and how long Curiocity waited for them. */
  waits: z.number().int().positive().optional(),
  waitedMs: z.number().nonnegative().optional(),
});
export type CheckpointRecord = z.infer<typeof checkpointRecordSchema>;
