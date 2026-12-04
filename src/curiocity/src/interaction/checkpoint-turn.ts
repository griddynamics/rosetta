import type { CanonicalStopSignal } from '../agents/types';
import type { TrajectoryEvent } from '../shared/trajectory';

function normalized(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

function messageText(event: TrajectoryEvent): string {
  const text = (event.payload as { text?: unknown } | null)?.text;
  return typeof text === 'string' ? normalized(text) : '';
}

/**
 * Hook delivery and transcript flush are independent. After sending a checkpoint
 * follow-up, require its user turn and matching assistant text before consuming
 * another final hook. This rejects even a delayed hook for a different old reply.
 */
export class CheckpointTurn {
  private readonly pending = new Map<string, CanonicalStopSignal>();
  private consumed = -1;
  private readonly prompt: string;

  constructor(private readonly cursor: number, prompt: string) {
    this.prompt = normalized(prompt);
  }

  private assistantTurnStart(events: TrajectoryEvent[]): number {
    // Claude may append synthetic user records (e.g. background task
    // notifications) on either side of the final hook. Only the submitted
    // follow-up establishes this boundary.
    const from = events.length < this.cursor ? 0 : this.cursor;
    for (let i = from; i < events.length; i++) {
      const event = events[i]!;
      if (event.kind !== 'user') continue;
      const text = event.payload as { submittedText?: string; text?: string } | null;
      if (normalized(text?.submittedText ?? text?.text ?? '') === this.prompt) return i + 1;
    }
    return -1;
  }

  hasAssistantReply(events: TrajectoryEvent[]): boolean {
    const start = this.assistantTurnStart(events);
    return start >= 0 && events.slice(start).some(e => e.kind === 'assistant' && messageText(e));
  }

  take(stops: CanonicalStopSignal[], events: TrajectoryEvent[]): CanonicalStopSignal[] {
    const continuations = stops.filter(stop => !stop.lastAssistantMessage?.trim());
    for (const stop of stops) {
      if (stop.lastAssistantMessage?.trim()) this.pending.set(normalized(stop.lastAssistantMessage), stop);
    }
    if (!this.pending.size) return continuations;
    const start = this.assistantTurnStart(events);
    if (start < 0) return continuations;

    // Claude splits a single assistant message into multiple canonical text
    // events. Match the suffix at the latest assistant event on the current turn.
    let suffix = '';
    let end = -1;
    const maxLength = Math.max(...Array.from(this.pending.keys(), key => key.length));
    for (let i = events.length - 1; i >= start && i > this.consumed && suffix.length < maxLength; i--) {
      const event = events[i]!;
      if (event.kind !== 'assistant') continue;
      const text = messageText(event);
      if (!text) continue;
      if (end < 0) end = i;
      suffix = suffix ? `${text} ${suffix}` : text;
      const match = this.pending.get(suffix);
      if (match) {
        this.consumed = end;
        this.pending.clear();
        return [...continuations, match];
      }
    }
    return continuations;
  }
}
