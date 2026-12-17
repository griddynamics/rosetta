import { z } from 'zod';
import type { ModelRouter } from '../shared/model-router';
import { qnaDecisionSchema, type QnaEntry } from '../shared/trajectory';
import type { StructuredQuestion } from '../agents/types';

/**
 * The four LLM calls the interaction engine makes (§6). Deterministic detection
 * always gates these (P4) — they run only when the trigger table says so, never on
 * ordinary tool activity (P3). `fast` classifies; `workhorse` composes replies.
 */

export const stopClassificationSchema = z.object({
  classification: z.enum(['question', 'done', 'working']),
});

export const screenClassificationSchema = z.object({
  kind: z.enum(['input-prompt', 'finished', 'thinking']),
});

const STOP_CLASSIFIER_SYSTEM =
  'You are classifying the FINAL assistant message of a coding-agent turn. Reply with ' +
  '"question" if the agent needs an answer, decision or approval from the user. A ' +
  'declarative pause such as "Awaiting your plan approval." also needs an answer. Reply ' +
  '"done" if the task is delivered ' +
  'or nothing is pending, or "working" if it is a mid-task continuation.';

const SCREEN_CLASSIFIER_SYSTEM =
  'You are reading a terminal screen of a coding-agent TUI. Reply "input-prompt" if it is ' +
  'waiting for user input, "finished" if the task is complete, or "thinking" if it is still working.';

export async function classifyStopMessage(
  router: ModelRouter,
  message: string | null,
  abortSignal?: AbortSignal,
): Promise<'question' | 'done' | 'working'> {
  const { object } = await router.generateObject(
    'fast',
    { system: STOP_CLASSIFIER_SYSTEM, prompt: message ?? '', ...(abortSignal ? { abortSignal } : {}) },
    stopClassificationSchema,
  );
  return object.classification;
}

export async function classifyScreen(
  router: ModelRouter,
  snapshot: string,
  abortSignal?: AbortSignal,
): Promise<'input-prompt' | 'finished' | 'thinking'> {
  const { object } = await router.generateObject(
    'fast',
    { system: SCREEN_CLASSIFIER_SYSTEM, prompt: snapshot, ...(abortSignal ? { abortSignal } : {}) },
    screenClassificationSchema,
  );
  return object.kind;
}

type Reply = Pick<QnaEntry, 'answer' | 'decisions'>;
const decisionsSchema = z.object({ decisions: z.array(qnaDecisionSchema) });

/** The original workhorse request also produces private policy references when
 * the case requires them. Only the rendered answer is sent to the agent. */
export async function composeAnswer(
  router: ModelRouter,
  qnaPolicy: string,
  question: string | StructuredQuestion,
  snapshot: string,
  includeReferences: boolean,
  abortSignal?: AbortSignal,
): Promise<Reply> {
  const menu = typeof question !== 'string';
  const options = menu ? question.options ?? [] : [];
  const prompt = menu
    ? `The coding agent asked a structured question:\n${question.question}${options.length ? '\nOptions: ' + options.join(', ') : ''}\n\nReply with the single best answer per the policy above. Answer only THIS question — it may be one of several asked together and answered one at a time. If this is a final submit/confirmation step, choose to submit/proceed unless the work clearly violates the policy (a cancel/abort option discards all prior answers).`
    : `The coding agent asked:\n${question}\n\nCurrent screen:\n${snapshot}\n\nCompose a concise reply per the policy above.`;
  const request = { system: qnaPolicy, prompt, ...(abortSignal ? { abortSignal } : {}) };
  if (!includeReferences) {
    const { text } = await router.generateText('workhorse', request);
    return { answer: text };
  }
  const format = 'Return one decision per distinct question, in order. Put only text for the coding agent in each answer. ' +
    'Put policy reference identifiers in references. The runner numbers multiple answers for you.' +
    (options.length ? ' Return exactly one decision. Copy its answer verbatim from the offered option labels.' : '');
  const { object: { decisions } } = await router.generateObject(
    'workhorse', { ...request, system: qnaPolicy + '\n\n' + format }, decisionsSchema,
  );
  if (!decisions.length || decisions.some(d => !d.question.trim() || !d.answer.trim())) {
    throw new Error('Workhorse returned an incomplete Q&A decision');
  }
  if (options.length && (decisions.length !== 1 || !options.includes(decisions[0].answer))) {
    throw new Error('Workhorse did not select an offered Q&A option');
  }
  const answer = decisions.length === 1 ? decisions[0].answer
    : decisions.map((d, i) => `${i + 1}. ${d.answer}`).join('\n\n');
  return { answer, decisions };
}
