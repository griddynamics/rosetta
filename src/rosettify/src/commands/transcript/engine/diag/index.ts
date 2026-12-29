/**
 * Diagnostics state A and B (FR-TRNS-0052, 0059, 0075-0079, 0084-0089): the one place the collectors
 * are registered and fed. Later diagnostics register here too. Collectors see non-copied facts
 * (FR-TRNS-0051) and count only facts inside the area (FR-TRNS-0072). A metric the table does not
 * mark recorded is not collected and is listed in `notRecorded` (FR-TRNS-0070).
 */
import { EVENT_KINDS, EventRefsCollector, type EventKind, type EventRefsState } from "./event-refs.js";
import type { AgentTable, Metric } from "../../dialects/types.js";
import type { Params } from "../../types.js";
import type { ThreadAnalysis, GapAnalysis } from "../analysis-types.js";
import type { Census } from "../census/census.js";
import type { InArea } from "../area-filter.js";
import { AssistantTextCollector } from "./assistant-text.js";
import { CacheCollector, type CacheState } from "./cache.js";
import { ContextJumpsCollector, type ContextJumpsState } from "./context-jumps.js";
import type { FactCtx, TurnOf } from "./context.js";
import { OutputCharsCollector, type OutputCharsState } from "./output-chars.js";
import { DelegationCollector, type DelegationState } from "./delegation.js";
import { InstructionCollector, type InstructionsState } from "./instructions.js";
import { InterventionCollector, type InterventionsState } from "./interventions.js";
import { LedgerCollector, type LedgerState } from "./ledger.js";
import { OutcomeCollector, type OutcomeState } from "./outcome.js";
import { RepetitionCollector, type RepetitionState } from "./repetition.js";
import { CallRegistry } from "./roles.js";
import { SignatureCollector, type SignaturesState } from "./signatures.js";
import { TimeCollector } from "./time.js";
import { failureGaps as failureGaps_ } from "../recorded.js";

export interface DiagnosticsState {
  outputChars?: OutputCharsState;
  contextJumps?: ContextJumpsState;
  cache?: CacheState;
  /** Diagnostics B (always collected; a metric the format lacks just yields no events). */
  repetition?: RepetitionState;
  signatures?: SignaturesState;
  interventions?: InterventionsState;
  delegation?: DelegationState;
  ledger?: LedgerState;
  instructions?: InstructionsState;
  outcome?: OutcomeState;
  eventRefs?: EventRefsState;
  /** Union of the wait_user time of every thread, in seconds. */
  waitUserS?: number;
  /** Metrics of this state the format does not record: omit them and warn once each. */
  notRecorded: Metric[];
  /** The format records call failures for some tool kinds only (FR-TRNS-0073): failure lists are left out. */
  failuresPartial?: true;
  /** Failure fields left out, each with its reason (FR-TRNS-0109); absent when every one is recorded. */
  failureGaps?: Record<string, string>;
  /** Partial formats: the tool kinds whose failures are recorded, their in-area calls and how many failed. */
  failureCover?: { kinds: string[]; calls: number; failed: number };
}

/** What the analyzer hands over for one fact. */
export type FactInput = Omit<FactCtx, "inArea" | "call" | "paired">;

export const DIAG_METRICS = [
  "tool_output_chars", "context_jumps", "time_breakdown", "cache_reuse", "assistant_text",
  "interrupt", "rejected_call", "mid_turn_message", "permission_denial", "hook_block", "hook_context",
  "agent_definition", "fork_mode", "compactions",
] as const;

export class Diagnostics {
  private readonly registry: CallRegistry;
  private readonly out: OutputCharsCollector;
  private readonly jumps: ContextJumpsCollector;
  private readonly time: TimeCollector;
  private readonly cache: CacheCollector;
  private readonly text: AssistantTextCollector;
  private readonly rep: RepetitionCollector;
  private readonly sig: SignatureCollector;
  private readonly iv: InterventionCollector;
  private readonly del: DelegationCollector;
  private readonly ledger: LedgerCollector;
  private readonly ins: InstructionCollector;
  private readonly outcome: OutcomeCollector;
  private readonly events: EventRefsCollector;
  private readonly notRecorded: Metric[];
  private readonly failuresPartial: boolean;
  private readonly table: AgentTable;
  /** In-area call-layer calls of the tool kinds whose failures a partial format records. */
  private kindCalls = 0;

  constructor(
    table: AgentTable, params: Pick<Params, "top_n" | "path_classes"> & Partial<Pick<Params, "path_classes_table">>, private readonly inArea: InArea,
    private readonly alias: (nativeId: string) => string,
    /** The census of `stats` (FR-TRNS-0130): sees each fact with its paired call. */
    private readonly census?: Census,
  ) {
    const on = (m: Metric): boolean => table.capabilities[m] === "recorded";
    this.registry = new CallRegistry(table);
    this.out = new OutputCharsCollector(on("tool_output_chars"), params.top_n, params.path_classes, params.path_classes_table === "default" ? "project" : "none");
    this.jumps = new ContextJumpsCollector(on("context_jumps"), params.top_n);
    this.time = new TimeCollector(on("time_breakdown"), table);
    this.cache = new CacheCollector(on("cache_reuse"), params.top_n);
    this.text = new AssistantTextCollector(on("assistant_text"));
    this.rep = new RepetitionCollector(params.top_n);
    this.sig = new SignatureCollector(params.top_n);
    this.iv = new InterventionCollector(params.top_n);
    this.del = new DelegationCollector(params.top_n, table.nativeFormatTools);
    this.ledger = new LedgerCollector(params.top_n);
    this.ins = new InstructionCollector(params.top_n, on("hook_context"), params.path_classes, params.path_classes_table === "default");
    this.outcome = new OutcomeCollector(params.top_n);
    this.events = new EventRefsCollector(new Set<EventKind>(EVENT_KINDS.filter((k) =>
      k === "skill_load" || k === "spawn" ? true : k === "failed_call" ? on("per_call_failures") : on(k))));
    this.failuresPartial = table.failureKinds !== undefined;
    this.table = table;
    this.notRecorded = [...DIAG_METRICS, "per_call_failures" as const].filter((m) => !on(m));
  }

  fact(i: FactInput): void {
    const c: FactCtx = { ...i, inArea: this.inArea(this.alias(i.thread), i.f.pos ?? i.pos) };
    const tool = c.f.call?.tool;
    if (this.failuresPartial && c.inArea && tool && tool.layer !== "item" && (this.table.failureKinds as readonly string[]).includes(tool.kind)) this.kindCalls += 1;
    this.registry.attach(c);
    this.out.fact(c);
    this.jumps.fact(c);
    this.time.fact(c);
    this.cache.fact(c);
    this.text.fact(c);
    this.rep.fact(c);
    this.sig.fact(c);
    this.iv.fact(c);
    this.del.fact(c);
    this.ledger.fact(c);
    this.ins.fact(c);
    this.outcome.fact(c);
    this.events.fact(c);
    this.census?.fact(c);
    this.registry.release(c);
  }

  /** `turnOf` maps a candidate-turn segment to the thread's turn index. */
  endThread(t: ThreadAnalysis, turnOf: TurnOf, hasOrigin: boolean): void {
    this.registry.endThread(t.nativeId);
    this.out.endThread(t, turnOf);
    this.jumps.endThread(t);
    this.time.endThread(t, turnOf, hasOrigin);
    this.cache.endThread(t);
    this.text.endThread(t, turnOf);
    this.rep.endThread(t);
    this.iv.endThread(t, turnOf);
    this.del.endThread(t);
    this.ledger.endThread(t);
    this.ins.endThread(t, turnOf);
    this.census?.endThread(t);
  }

  /** See DelegationCollector.unlinkedRows. */
  unlinkedSpawnRows(): { count: number; first?: { parent: string; pos: string } } {
    return this.del.unlinkedRows();
  }

  /** See DelegationCollector.linkChild. */
  linkChild(parent: string, pos: string, child: string): void {
    this.del.linkChild(parent, pos, child);
  }

  result(): DiagnosticsState {
    const outputChars = this.out.result();
    const contextJumps = this.jumps.result();
    const cache = this.cache.result();
    const waitUserS = this.time.waitUserS();
    const eventRefs = this.events.result();
    const failed = eventRefs.failed_call?.count ?? 0;
    const failureGaps = failureGaps_(this.table, this.kindCalls, failed);
    return {
      ...(outputChars ? { outputChars } : {}), ...(contextJumps ? { contextJumps } : {}), ...(cache ? { cache } : {}),
      ...(waitUserS !== undefined ? { waitUserS } : {}),
      repetition: this.rep.result(), signatures: this.sig.result(), interventions: this.iv.result(),
      delegation: this.del.result(), ledger: this.ledger.result(), instructions: this.ins.result(),
      outcome: this.outcome.result(), eventRefs, notRecorded: this.notRecorded, ...(this.failuresPartial ? { failuresPartial: true as const } : {}),
      ...(failureGaps ? { failureGaps } : {}),
      ...(this.table.failureKinds ? { failureCover: { kinds: [...this.table.failureKinds], calls: this.kindCalls, failed } } : {}),
    };
  }
}

export type { GapAnalysis };
