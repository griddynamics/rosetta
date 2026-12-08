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
  idleContinue: z.object({
    text: z.string().trim().min(1),
    maxReplies: z.number().int().positive(),
  }).optional(),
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
});
export type CheckpointRecord = z.infer<typeof checkpointRecordSchema>;
