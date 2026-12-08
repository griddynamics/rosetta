/**
 * Authored error and warning strings of the transcript command (FR-TRNS-0099, 0037, 0038).
 * Error form: `<code>: <detail>`. Detail may echo user values.
 */
import type { RunEnvelope } from "../../registry/types.js";
import { err } from "../../shared/envelope.js";
import { AGENTS } from "./types.js";

export type ErrorCode =
  | "unsupported_agent"
  | "invalid_parameter"
  | "path_not_found"
  | "invalid_path"
  | "agent_mismatch"
  | "unsupported_store"
  | "not_main_file"
  | "invalid_area"
  | "invalid_level"
  | "missing_query"
  | "invalid_regex"
  | "invalid_probe";

/** Codes that attach help (usage errors). */
const USAGE_CODES: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  "unsupported_agent",
  "invalid_parameter",
  "invalid_area",
  "invalid_level",
  "missing_query",
  "invalid_regex",
  "invalid_probe",
]);

export class TranscriptError {
  readonly usage: boolean;
  constructor(
    readonly code: ErrorCode,
    readonly detail: string,
  ) {
    this.usage = USAGE_CODES.has(code);
  }
  toEnvelope(): RunEnvelope<never> {
    return err(`${this.code}: ${this.detail}`, this.usage);
  }
}

export const VALID_AGENTS_TEXT = AGENTS.join(", ");

export const unsupportedAgent = (value: string): TranscriptError =>
  new TranscriptError("unsupported_agent", `${value} | valid: ${VALID_AGENTS_TEXT}`);

export const invalidParameter = (field: string, what = "a positive integer"): TranscriptError =>
  new TranscriptError("invalid_parameter", `${field} must be ${what}`);

export const invalidSection = (value: string, valid: string): TranscriptError =>
  new TranscriptError("invalid_parameter", `sections: ${value} is not a section | valid: ${valid}`);

export const invalidPathClasses = (detail: string): TranscriptError => new TranscriptError("invalid_parameter", detail);

export const invalidLevel = (value: string): TranscriptError =>
  new TranscriptError("invalid_level", `${value} | valid: truncated, full`);

export const missingQuery = (): TranscriptError =>
  new TranscriptError("missing_query", "query must not be empty");

export const invalidRegex = (reason: string): TranscriptError =>
  new TranscriptError("invalid_regex", reason);

export const invalidProbe = (who: string, reason: string): TranscriptError =>
  new TranscriptError("invalid_probe", `${who} ${reason}`);

export const tooManyProbes = (count: number, max: number): TranscriptError =>
  new TranscriptError("invalid_parameter", `probes: ${count} probes given, at most ${max}`);

export const invalidRole = (value: string, valid: string): TranscriptError =>
  new TranscriptError("invalid_parameter", `role: ${value} is not an entry role or a call role | valid: ${valid}`);

export const pathNotFound = (what: "path" | "codex_root" | "probes", value: string): TranscriptError =>
  new TranscriptError("path_not_found", `${what}: ${value}`);

export const invalidPath = (what: "path" | "codex_root" | "probes", value: string, reason: string): TranscriptError =>
  new TranscriptError("invalid_path", `${what}: ${value} | ${reason}`);

export const agentMismatch = (agent: string, detected: string | undefined, path: string): TranscriptError =>
  new TranscriptError(
    "agent_mismatch",
    detected
      ? `${path} is not a ${agent} session file | looks like: ${detected}`
      : `${path} is not a ${agent} session file | no supported format recognized`,
  );

export const unsupportedStore = (agent: string, path: string): TranscriptError =>
  new TranscriptError("unsupported_store", `${path} is not a supported ${agent} store`);

export const notMainFile = (path: string, hint: { main?: string; parentThread?: string }): TranscriptError =>
  new TranscriptError(
    "not_main_file",
    hint.main
      ? `${path} is a subagent file | main file: ${hint.main}`
      : hint.parentThread
        ? `${path} is a subagent file | parent thread: ${hint.parentThread}`
        : `${path} is a subagent file`,
  );

export const missingField = (field: string): RunEnvelope<never> => err(`missing required field: ${field}`, true);

export const unknownSubcommand = (value: string, valid: string): RunEnvelope<never> =>
  err(`unknown_command: ${value} | valid: ${valid}`, true);

export const twinSessionFileMessage = (jsonPath: string): string =>
  `read the .jsonl twin of ${jsonPath}; the .json snapshot was not read`;

// --- engine warning texts (FR-TRNS-0037, 0069, 0050) ---

export const unknownTypeMessage = (path: string, value: string): string =>
  `the type ${value} at ${path} is not listed for this agent; its records are returned as recorded`;

export const malformedLineMessage = (firstLine: number): string =>
  `lines that are not valid JSON or are cut off were skipped; the first is line ${firstLine}`;

export const oversizeLineMessage = (line: number, bytes: number, cap: number): string =>
  `line ${line} is ${bytes} bytes, over the ${cap} byte line limit; it was skipped`;

export const unlinkedThreadMessage = (): string =>
  "the spawning call of these threads could not be resolved; they are listed under main";

export const negativeDurationMessage = (): string =>
  "a tool result is timestamped before its call; no duration is reported for it";

export const overlapDiffersMessage = (thread: string): string =>
  `thread ${thread}: ordinals repeated in a continuation file hold different records than the earlier file; the earlier file's records are read`;

export const continuationGivenMessage = (given: string, earliest: string): string =>
  `${given} is a continuation file of its thread; the thread is read from its earliest file ${earliest}`;

export const copiedHistoryMessage = (): string =>
  "records copied from another thread count once, in the thread that holds them first; the copies keep their refs and are marked copied";

export const notRecordedMessage = (metric: string, reason: string): string =>
  `${metric} is not recorded: ${reason}`;
