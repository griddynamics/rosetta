/**
 * Result shapes of the analyzer (stage S4). Refs are native: aliases are formatted at output
 * (FR-TRNS-0041, 0040). Everything here is derived from raw-derived facts only (FR-TRNS-0039).
 */
import type { AdvisorUsage, FailedCount, FirstCall, Layers, PeakContext, TimeSteps, TokenClasses, TokenUsage, TurnStatus } from "../output-types.js";
import type { Ref, ThreadMeta } from "../types.js";
import type { CallRole, SessionFacts } from "../dialects/types.js";
import type { AggregateState } from "./aggregates.js";
import type { AssistantTextInfo } from "./diag/assistant-text.js";
import type { Subtree } from "./diag/delegation.js";
import type { DiagnosticsState } from "./diag/index.js";
import type { CharsBreakdown } from "./diag/output-chars.js";
import type { TimeBreakdown } from "./diag/time.js";
import type { StatsState } from "./stats.js";

export interface CallAnalysis {
  tool: string;
  pos: string;
  layer: "call" | "item";
  failed: boolean;
  /** The failure of this operation was already counted on another listed call (call and item of one operation, FR-TRNS-0073): counts of failed calls skip it; `failed` stays per layer. */
  opDup?: true;
  /** Result time minus call time, only when not negative (FR-TRNS-0069). */
  ms?: number;
  /** Role from the table (FR-TRNS-0052); absent when the table has no row. */
  role?: CallRole;
}

export interface TurnAnalysis {
  firstPos: string;
  lastPos: string;
  start?: string;
  durationS?: number;
  origin?: string;
  status?: TurnStatus;
  prompt?: unknown;
  injected: Record<string, number>;
  modelCalls: number;
  tokens: TokenClasses;
  callsPerModelCall?: { max: number; mean: number };
  /** Native ids of the subagent threads spawned in the turn. */
  spawned: string[];
  calls: CallAnalysis[];
  /** Diagnostics A, present when the format records the metric (FR-TRNS-0059, 0075, 0077). */
  assistantTexts?: number;
  lastTextPos?: string;
  outputChars?: CharsBreakdown;
  time?: TimeBreakdown;
}

export interface GapAnalysis {
  s: number;
  from: string;
  to: string;
  /** What follows the gap (FR-TRNS-0077): role of the next entry, and of the next model call, reasoning tokens and thinking time. */
  nextRole?: string;
  nextReasoningTokens?: number;
  nextThinkingMs?: number;
}

export interface CompactionAnalysis {
  pos: string;
  pre?: number;
  post?: number;
  window?: number;
}

export interface PromptPhase { ref?: string; ms?: number; tokens: TokenClasses; spawned: string[] }

export interface ThreadAnalysis {
  nativeId: string;
  /** Alias at the time the thread ended; final aliases are formatted at output. */
  alias: string;
  isMain: boolean;
  parent?: string;
  spawnRef: Ref | null;
  unlinked: boolean;
  role?: string;
  /** Subagent meta.json values (FR-TRNS-0022). */
  meta?: ThreadMeta;
  effort?: string;
  models: string[];
  firstPos?: string;
  lastPos?: string;
  turns: TurnAnalysis[];
  modelCalls: number;
  tokens: TokenUsage[];
  /** Advisor sub-calls by advisor model (FR-TRNS-0076). */
  advisor?: AdvisorUsage[];
  peakContext?: PeakContext & { thread: string; pos: string };
  firstCall?: FirstCall;
  start?: string;
  end?: string;
  spanS?: number;
  /** Calls of the call layer (calls with no layer included). */
  toolCalls: number;
  failedCalls: FailedCount;
  /** Present when any call carried a layer (Codex). */
  layers?: Layers;
  msgsSent: number;
  msgsReceived: number;
  /** Turns with status failed, aborted or canceled. */
  failedTurns: number;
  apiErrors: number;
  /** User records with no tool result (Claude); absent when the dialect marks none (FR-TRNS-0111). */
  userRecords?: number;
  /** Creation time the format records for the thread (Codex session_meta payload timestamp). */
  created?: string;
  /** Per prompt phase of the thread (index 0 = before the first prompt record): own tokens and spawned threads (FR-TRNS-0101). */
  promptPhases?: PromptPhase[];
  /** Longest step (exact ms, refs) and backward steps between consecutive timed entries in file order. */
  steps?: TimeSteps;
  gaps: GapAnalysis[];
  compactions: CompactionAnalysis[];
  /** Records of this thread that are copies of another thread's history (not counted anywhere). */
  copied: number;
  /** Diagnostics A (FR-TRNS-0075, 0077, 0088, 0089): absent when the format does not record the metric. */
  outputChars?: CharsBreakdown;
  time?: TimeBreakdown;
  cacheReadShare?: number;
  lastText?: AssistantTextInfo;
  /** Thread and descendants (FR-TRNS-0085); set once parents are resolved, full profile only. */
  subtree?: Subtree;
}

export interface AnalyzerState {
  mainId: string;
  /** In processing order. */
  threads: ThreadAnalysis[];
  models: string[];
  versions: string[];
  cwd?: string;
  repository?: string;
  branch?: string;
  start?: string;
  end?: string;
  wallS?: number;
  startOffset?: string;
  approx: boolean;
  /** From `Dialect.endSession`. */
  session?: SessionFacts;
  /** Full profile only; area-aware (FR-TRNS-0072). */
  aggregates?: AggregateState;
  stats?: StatsState;
  /** Full profile only (diagnostics A; later diagnostics extend it). */
  diag?: DiagnosticsState;
  copiedRecords: number;
}
