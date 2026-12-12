/**
 * Shared shapes of the diagnostics collectors (state A: FR-TRNS-0052, 0059, 0075-0077, 0089).
 * One `FactCtx` per fact; each collector reads facts only (FR-TRNS-0039). Copies never arrive
 * here (FR-TRNS-0051); `inArea` tells a collector whether the fact is counted (FR-TRNS-0072).
 */
import type { CallRole, EntryFacts } from "../../dialects/types.js";
import type { TokenClasses } from "../../output-types.js";
import type { GapAnalysis } from "../analysis-types.js";

/** A call seen but not yet answered (kept until its result arrives). */
export interface PairedCall {
  tool: string;
  role?: CallRole;
  /** Tool that gave the role when it is not the call's own (a call of a code-mode script, FR-TRNS-0114). */
  roleTool?: string;
  /** Layer of the call tool (a call with no layer is `call`). */
  layer: "call" | "item";
  thread: string;
  pos: string;
  seg: number;
  /** Call time, when recorded and exact. */
  ms?: number;
  /** Paths of the call's file artifacts. */
  files: string[];
  /** Paths that class the call's output (FR-TRNS-0075): an explicit path field, else the path tokens of its command; absent = `files`. */
  classPaths?: string[];
}

export interface FactCtx {
  /** Native thread id the fact belongs to. */
  thread: string;
  pos: string;
  /** Candidate-turn segment after this fact's own effect (a turn start opens a new one). */
  seg: number;
  f: EntryFacts;
  /** Exact time of the fact; absent for approximate or missing time. */
  ms?: number;
  inArea: boolean;
  /** True for a deferred fact (it carries its own position, not the arrival order). */
  deferred: boolean;
  /** The call this fact opens. */
  call?: PairedCall;
  /** The call this fact's result answers. */
  paired?: PairedCall;
  /** A tokens fact that is the first one of its model call (counted once). */
  counted: boolean;
  /** For a counted tokens fact: the model and token classes as counted into the thread (FR-TRNS-0085). */
  usage?: { model: string; classes: TokenClasses };
  /** For a tokens fact: position of the last tool result or injected input before its model call. */
  cause?: string;
  /** The gap (FR-TRNS-0069) this fact created. */
  gap?: GapAnalysis;
}

/** Turn index of a segment, -1 before the first turn. */
export type TurnOf = (seg: number) => number;
