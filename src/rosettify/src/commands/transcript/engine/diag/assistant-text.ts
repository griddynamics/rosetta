/**
 * Assistant text messages (FR-TRNS-0059; thread last text of FR-TRNS-0088): count and last ref
 * per turn; last descriptor and ref per thread. No text is kept, only the measures.
 */
import type { DescriptorKind } from "../../output-types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx, TurnOf } from "./context.js";

export interface AssistantTextInfo {
  pos: string;
  words: number;
  chars: number;
  lines: number;
  kind: DescriptorKind;
}

interface ThreadText {
  last?: AssistantTextInfo;
  bySeg: Map<number, { count: number; lastPos: string }>;
}

export class AssistantTextCollector {
  private readonly threads = new Map<string, ThreadText>();

  constructor(private readonly enabled: boolean) {}

  fact(c: FactCtx): void {
    const a = c.f.assistantText;
    if (!this.enabled || !a || !c.inArea) return;
    let t = this.threads.get(c.thread);
    if (!t) this.threads.set(c.thread, (t = { bySeg: new Map() }));
    const pos = c.f.pos ?? c.pos;
    t.last = { pos, words: a.words, chars: a.chars, lines: a.lines, kind: a.kind };
    const s = t.bySeg.get(c.seg);
    if (s) { s.count += 1; s.lastPos = pos; } else t.bySeg.set(c.seg, { count: 1, lastPos: pos });
  }

  endThread(t: ThreadAnalysis, turnOf: TurnOf): void {
    if (!this.enabled) return;
    for (const turn of t.turns) turn.assistantTexts = 0;
    const w = this.threads.get(t.nativeId);
    this.threads.delete(t.nativeId);
    if (!w) return;
    if (w.last) t.lastText = w.last;
    for (const [seg, s] of w.bySeg) {
      const turn = t.turns[turnOf(seg)];
      if (!turn) continue;
      turn.assistantTexts = (turn.assistantTexts ?? 0) + s.count;
      turn.lastTextPos = s.lastPos; // segments arrive in order, so the last write is the latest
    }
  }
}
