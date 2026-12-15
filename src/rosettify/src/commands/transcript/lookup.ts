/**
 * lookup delegate (FR-TRNS-0095, 0096): one engine run in the `search` profile with a matching sink. The search set is
 * the `truncated` exclude list's survivors plus the table's instruction text (engine/search.ts). A copied entry matches
 * once, under its owning ref: with no area its owner matches itself so every copy is skipped; with an area the copy is
 * reported under the owner ref unless the owner entry lies inside the area too (a copy with no nameable owner keeps its own ref).
 * `kind`, `tool` and `role` narrow the entries (FR-TRNS-0096). `probes` are evaluated on the same pass by the probe sink
 * (FR-TRNS-0097, 0098); `query` is then optional. `offset` skips matches; `next_offset` continues past the shown ones (FR-TRNS-0100).
 */
import { basename } from "node:path";
import type { RunEnvelope } from "../../registry/types.js";
import { ok } from "../../shared/envelope.js";
import { AreaMatcher } from "./engine/area-match.js";
import { areaFilter } from "./engine/area-filter.js";
import { areaScope } from "./engine/area-scope.js";
import { parseArea } from "./engine/area.js";
import { CopyIndex } from "./engine/copies.js";
import { runEngine, type Sink } from "./engine/run.js";
import { callFiltered, makeSearcher, makeWalker } from "./engine/search.js";
import { WarningSink } from "./engine/warnings.js";
import { EntryDescriber, acceptsEntry, needsCalls } from "./engine/entry-filter.js";
import { ProbeSink } from "./engine/probe-sink.js";
import { TranscriptError } from "./errors.js";
import type { LookupMatch, LookupResult, ProbeRow } from "./output-types.js";
import { openSession } from "./session/files.js";
import type { Params } from "./types.js";
import { OUTPUT_CEILING, measure } from "./engine/page.js";

/** Bytes of matches with snippets, then of refs-only matches, so the whole result stays under the output ceiling. */
const SNIPPET_ROOM = OUTPUT_CEILING - 8_000;
const REF_ROOM = 5_000;
/** Bytes of probe rows in one call; the rows after them are reached with `probes_offset` (FR-TRNS-0100). */
const PROBE_ROOM = 9_000;

/** The rows from `from` that fit `room` bytes, at least one so a page always advances; the offset that continues, when rows are left. */
export function pageProbeRows(rows: readonly ProbeRow[], from: number, room: number): { page: ProbeRow[]; next?: number } {
  const page: ProbeRow[] = [];
  let bytes = 0;
  for (let i = from; i < rows.length; i++) {
    const n = measure(rows[i]) + 1;
    if (page.length > 0 && bytes + n > room) return { page, next: i };
    page.push(rows[i] as ProbeRow);
    bytes += n;
  }
  return { page };
}

export async function cmdLookup(p: Params): Promise<RunEnvelope<LookupResult>> {
  const s = await openSession(p);
  if (s instanceof TranscriptError) return s.toEnvelope();
  const { resolved, discovered } = s;
  const items = parseArea(p.area ?? []);
  if (items instanceof TranscriptError) return items.toEnvelope();
  const sc = areaScope(discovered, items);
  if ("code" in sc) return sc.toEnvelope();
  const warnings = new WarningSink();
  for (const w of discovered.warnings) warnings.add({ ...w, key: w.message });
  const table = resolved.dialect.table;
  const searcher = p.query ? makeSearcher(p.query, p.regex, table, p) : undefined;
  const matcher = items.length > 0 ? new AreaMatcher(items) : undefined;
  const inArea = areaFilter(items);
  const echoes = new Set(table.echoTypes ?? []);
  const filters = { kind: p.kind, tool: p.tool, role: p.role };
  const probes = p.probes ?? [];
  if (p.probes_offset !== undefined && probes.length === 0) {
    return new TranscriptError("invalid_parameter", "probes_offset needs probes").toEnvelope();
  }
  const describer = new EntryDescriber(table, needsCalls(filters) || probes.some((x) => needsCalls(x)));
  const probeSink = probes.length > 0
    ? new ProbeSink(probes, table, makeWalker(table, p), { hasArea: matcher !== undefined, inArea })
    : undefined;
  const offset = p.offset ?? 0;
  const matches: LookupMatch[] = [];
  const moreRefs: string[] = [];
  let snippetBytes = 0;
  let refBytes = 0;
  let total = 0;
  const sink: Sink = {
    onRecord(e, facts, v, owner, copy) {
      const alias = v.alias(owner);
      // the call index sees every entry, so a result inside the area still finds a call outside it
      const info = describer.describe(e, facts);
      if (matcher && matcher.firstMatch(alias, e.pos, e.phys) < 0) return;
      // an echo of another entry is not a searchable event, unless that consumer (the plain query, or a probe) asked for the record type
      const echo = echoes.has(info.type);
      probeSink?.record({ e, facts, owner, copy, info, v, echo });
      if (!searcher || !acceptsEntry(info, filters) || (echo && filters.kind !== info.type)) return;
      const type = info.type;
      let ref = `${alias}:${e.pos}`;
      if (copy) {
        // no area: the owner's own entry matches, so every copy is skipped, also one whose owner ref cannot be named
        if (!matcher) return;
        if (copy.owner) {
          const ownerAlias = v.alias(copy.owner.thread);
          if (inArea(ownerAlias, copy.owner.pos)) return;
          ref = `${ownerAlias}:${copy.owner.pos}`;
        }
      }
      // with a tool or a call-tied role the query matches the call input and the result output (FR-TRNS-0122)
      // role file_write: the query matches the paths the entry writes (FR-TRNS-0123)
      const hit = filters.role === "file_write" ? searcher.firstOf(info.written ?? [], "written") : searcher.first(e.record, callFiltered(filters));
      if (!hit) return;
      total += 1;
      // offset skips the first matches; max_matches caps the matches after it (FR-TRNS-0100)
      if (total <= offset || total - offset > p.max_matches) return;
      const m: LookupMatch = {
        ref, type, path: hit.path, snippet: hit.snippet,
        // a position that is not the file line (codex ordinal) also names file and line (FR-TRNS-0042)
        ...(!copy && e.pos !== String(e.line) ? { file_line: `${basename(discovered.files.find((f) => f.index === e.file)?.path ?? "")}:L${e.line}` } : {}),
      };
      // the output ceiling (FR-TRNS-0100): past the snippet room only refs are kept, past the ref room only the total
      if (moreRefs.length === 0 && snippetBytes + measure(m) <= SNIPPET_ROOM) {
        matches.push(m);
        snippetBytes += measure(m) + 1;
      } else if (refBytes + ref.length + 3 <= REF_ROOM) {
        moreRefs.push(ref);
        refBytes += ref.length + 3;
      }
    },
  };
  await runEngine({
    dialect: resolved.dialect, session: discovered, params: p, warnings, profile: "search", sinks: [sink],
    copies: new CopyIndex({ keep: "ref" }), ...(sc.scope ? { scope: sc.scope } : {}),
  });
  const reversed = matcher?.reversed();
  if (reversed) return reversed.toEnvelope();
  const missing = matcher?.missing() ?? [];
  const rows = probeSink?.rows();
  const probeFrom = p.probes_offset ?? 0;
  if (rows && probeFrom >= rows.probes.length) {
    return new TranscriptError("invalid_parameter", `probes_offset ${probeFrom} is past the ${rows.probes.length} probes`).toEnvelope();
  }
  const probePage = rows ? pageProbeRows(rows.probes, probeFrom, PROBE_ROOM) : undefined;
  const result = (): LookupResult => {
    const shown = matches.length + moreRefs.length;
    const after = Math.max(0, total - offset);
    const window = Math.min(after, p.max_matches);
    return {
      total, matches, ...(moreRefs.length > 0 ? { more_refs: moreRefs } : {}),
      ...(shown < window ? { unshown: window - shown } : {}),
      // every match past the shown ones is reached by the same call with this offset; never the offset of this call (no loop)
      ...(shown < after && shown > 0 ? { next_offset: offset + shown } : {}),
      ...(missing.length > 0 ? { missing } : {}),
      ...(rows && probePage ? {
        probes: probePage.page, probe_summary: rows.summary, probe_total: rows.probes.length,
        ...(probePage.next !== undefined ? { probes_next_offset: probePage.next } : {}),
      } : {}),
      warnings: warnings.list(),
    };
  };
  // warnings are never cut and probe rows are paged above: snippets give way to refs, then refs to the unshown count,
  // but one match stays shown so `next_offset` always moves forward (FR-TRNS-0100)
  let out = result();
  while (measure(out) > OUTPUT_CEILING && matches.length + moreRefs.length > 1) {
    if (matches.length > 0) moreRefs.unshift(matches.pop()!.ref);
    else moreRefs.pop();
    out = result();
  }
  return ok(out);
}
