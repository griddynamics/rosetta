/**
 * transcript command entry point. Routes stats | extract | dig | lookup and runs the input checks
 * (FR-TRNS-0099 order). Engine modules are imported lazily so registry load stays light.
 */
import { compileQuery } from "./engine/search.js";
import type { RunEnvelope, ToolDef } from "../../registry/types.js";
import { ok } from "../../shared/envelope.js";
import { parseArea } from "./engine/area.js";
import {
  TranscriptError, invalidLevel, invalidParameter, invalidPathClasses, invalidRegex, invalidRole, invalidSection, missingField, missingQuery,
  unknownSubcommand, unsupportedAgent,
} from "./errors.js";
import { KNOWN_ROLES_TEXT, isKnownRole, loadProbes } from "./probes.js";
import {
  EXTRACT_FIELDS_TOPIC, STATS_TABLES_TOPIC, PATH_CLASSES_TOPIC, PROBES_TOPIC, TRANSCRIPT_BRIEF, TRANSCRIPT_DESCRIPTION, transcriptHelpContent,
} from "./help-content.js";
import {
  NON_NEGATIVE_INTEGER_FIELDS, POSITIVE_INTEGER_FIELDS, TRANSCRIPT_SUBCOMMANDS, isAgent, parsePathClasses, resolveParams, sectionNamesOf, toList, type TranscriptInput,
} from "./params.js";
import { transcriptInputSchema, transcriptOutputSchema, transcriptSchemasDict } from "./schemas.js";
import type { TranscriptProbe, TranscriptSubcommand } from "./types.js";

export type { TranscriptInput };

const VALID_SUBCOMMANDS_STR = TRANSCRIPT_SUBCOMMANDS.join(", ");

/** Output of the usage checks: the first failure, or nothing. */
function checkInput(i: TranscriptInput, sub: TranscriptSubcommand, loaded: { probes?: TranscriptProbe[] }): RunEnvelope<never> | null {
  // 2. required session inputs
  if (!i.agent) return missingField("agent");
  if (!i.path) return missingField("path");
  // 3. agent value
  if (!isAgent(i.agent)) return unsupportedAgent(i.agent).toEnvelope();
  // 4. positive integers
  const fields = i as Record<string, unknown>;
  for (const f of POSITIVE_INTEGER_FIELDS) {
    const v = fields[f];
    if (typeof v === "number" && !(v > 0)) return invalidParameter(f).toEnvelope();
  }
  for (const f of NON_NEGATIVE_INTEGER_FIELDS) {
    const v = fields[f];
    if (typeof v === "number" && !(Number.isInteger(v) && v >= 0)) return invalidParameter(f, "a non-negative integer").toEnvelope();
  }
  // 4b. path_classes items
  const pc = parsePathClasses(i.path_classes);
  if (!pc.ok) return invalidPathClasses(pc.detail).toEnvelope();
  // 4c. sections names (FR-TRNS-0056)
  const names = sectionNamesOf(sub);
  for (const name of toList(i.sections)) {
    if (!names.includes(name)) return invalidSection(name, names.join(", ")).toEnvelope();
  }
  // 4d. output format of stats (FR-TRNS-0138)
  if (sub === "stats" && i.format !== undefined && i.format !== "json" && i.format !== "text") return invalidParameter("format", "json or text").toEnvelope();
  // 5. dig
  if (sub === "dig") {
    if (toList(i.area).length === 0) return missingField("area");
    if (i.level !== undefined && i.level !== "truncated" && i.level !== "full") return invalidLevel(i.level).toEnvelope();
  }
  // 6. lookup
  if (sub === "lookup") {
    const pr = loadProbes(i.probes);
    if (!i.query && !pr.probes && !pr.error) return missingQuery().toEnvelope();
    if (i.query && i.regex === true) {
      try {
        compileQuery(i.query, true);
      } catch (e) {
        return invalidRegex(e instanceof Error ? e.message : String(e)).toEnvelope();
      }
    }
    if (pr.error) return pr.error.toEnvelope();
    if (pr.probes) loaded.probes = pr.probes;
    if (i.role !== undefined && !isKnownRole(i.role)) return invalidRole(i.role, KNOWN_ROLES_TEXT).toEnvelope();
  }
  // 7. area grammar (FR-TRNS-0092); alias existence is checked after discovery
  const area = toList(i.area);
  if (area.length > 0) {
    const parsed = parseArea(area);
    if (parsed instanceof TranscriptError) return parsed.toEnvelope();
  }
  return null;
}

async function runTranscript(i: TranscriptInput): Promise<RunEnvelope<unknown>> {
  const { subcommand } = i;
  if (!subcommand) return ok(transcriptHelpContent);
  if (!(TRANSCRIPT_SUBCOMMANDS as readonly string[]).includes(subcommand)) {
    return unknownSubcommand(subcommand, VALID_SUBCOMMANDS_STR);
  }
  const sub = subcommand as TranscriptSubcommand;
  const loaded: { probes?: TranscriptProbe[] } = {};
  const failure = checkInput(i, sub, loaded);
  if (failure) return failure;
  const p = resolveParams(i, sub);
  if (loaded.probes) p.probes = loaded.probes;
  switch (sub) {
    case "stats":
      return (await import("./stats.js")).cmdStats(p);
    case "extract":
      return (await import("./extract.js")).cmdExtract(p);
    case "dig":
      return (await import("./dig.js")).cmdDig(p);
    case "lookup":
      return (await import("./lookup.js")).cmdLookup(p);
  }
}

/** Schema names of dig and lookup (inputs, results, probes, rendered values). */
const DIG_LOOKUP = /^(TranscriptDigInput|TranscriptLookupInput|TranscriptProbe|Dig|Lookup|Probe|Omission|Descriptor|Truncated|More)/;
/** Schema names of the extract diagnostics section and its items. */
const DIAGNOSTICS = /^(Diagnostics|ClassOutput|ContextJump|RepeatedCall|FailureRun|RewrittenFile|PollingRun|FailureSignature|Intervention|SpawnRow|CrossThreadRead|Ledger|Instruction|Outcome|CacheDrop|Phases|PhaseRow|Compaction|EventRefSummary)/;
/** Schema names of stats. */
const STATS = /^(TranscriptStatsInput|Stats)/;
type SchemaPart = "stats" | "extract" | "diagnostics" | "dig-lookup";
const partOf = (k: string): SchemaPart => (STATS.test(k) ? "stats" : DIG_LOOKUP.test(k) ? "dig-lookup" : DIAGNOSTICS.test(k) ? "diagnostics" : "extract");
function schemasPart(part: SchemaPart): Record<string, unknown> {
  return Object.fromEntries(Object.entries(transcriptSchemasDict).filter(([k]) => partOf(k) === part));
}

export const transcriptToolDef: ToolDef<TranscriptInput, unknown> = {
  name: "transcript",
  brief: TRANSCRIPT_BRIEF,
  description: TRANSCRIPT_DESCRIPTION,
  inputSchema: transcriptInputSchema,
  outputSchema: transcriptOutputSchema,
  cli: true,
  mcp: true,
  run: runTranscript,
  helpContent: transcriptHelpContent,
  helpTopics: {
    // four topics, so each answer stays under the 28,000-byte output ceiling (FR-TRNS-0100)
    schemas: { description: "Shapes of the extract input and output, as a flat dictionary (stats: topic schemas-stats; diagnostics: topic schemas-diagnostics; dig and lookup: topic schemas-dig-lookup)", schemas: schemasPart("extract") },
    "schemas-stats": { description: "Shapes of the stats input and output, as a flat dictionary", schemas: schemasPart("stats") },
    "schemas-diagnostics": { description: "Shapes of the extract diagnostics section and its items, as a flat dictionary", schemas: schemasPart("diagnostics") },
    "schemas-dig-lookup": { description: "Shapes of the dig and lookup inputs and outputs, probes included, as a flat dictionary", schemas: schemasPart("dig-lookup") },
    "extract-fields": EXTRACT_FIELDS_TOPIC,
    "stats-tables": STATS_TABLES_TOPIC,
    "path-classes": PATH_CLASSES_TOPIC,
    probes: PROBES_TOPIC,
  },
};
