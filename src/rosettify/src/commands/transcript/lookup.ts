/**
 * lookup delegate (FR-TRNS-0095, 0096): one engine run in the `search` profile with a matching sink. The search set is
 * the `truncated` exclude list's survivors plus the table's instruction text (engine/search.ts). A copied entry matches
 * once, under its owning ref: with no area its owner matches itself so every copy is skipped; with an area the copy is
 * reported under the owner ref unless the owner entry lies inside the area too (a copy with no nameable owner keeps its own ref).
 * `kind`, `tool` and `role` narrow the entries (FR-TRNS-0096). `probes` are evaluated on the same pass by the probe sink
 * (FR-TRNS-0097, 0098); `query` is then optional.
 */
import type { RunEnvelope } from "../../registry/types.js";
import { ok } from "../../shared/envelope.js";
import { AreaMatcher } from "./engine/area-match.js";
import { areaFilter } from "./engine/area-filter.js";
import { areaScope } from "./engine/area-scope.js";
import { parseArea } from "./engine/area.js";
import { CopyIndex } from "./engine/copies.js";
import { runEngine, type Sink } from "./engine/run.js";
import { makeSearcher, makeWalker } from "./engine/search.js";
import { WarningSink } from "./engine/warnings.js";
import { EntryDescriber, acceptsEntry, needsCalls } from "./engine/entry-filter.js";
import { ProbeSink } from "./engine/probe-sink.js";
import { TranscriptError } from "./errors.js";
import type { LookupMatch, LookupResult } from "./output-types.js";
import { openSession } from "./session/files.js";
import type { Params } from "./types.js";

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
  const describer = new EntryDescriber(table, needsCalls(filters) || probes.some((x) => needsCalls(x)));
  const probeSink = probes.length > 0
    ? new ProbeSink(probes, table, makeWalker(table, p), { hasArea: matcher !== undefined, inArea })
    : undefined;
  const matches: LookupMatch[] = [];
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
      const hit = searcher.first(e.record);
      if (!hit) return;
      total += 1;
      if (matches.length < p.max_matches) matches.push({ ref, type, path: hit.path, snippet: hit.snippet });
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
  return ok({
    total, matches, ...(missing.length > 0 ? { missing } : {}),
    ...(rows ? { probes: rows.probes, probe_summary: rows.summary } : {}), warnings: warnings.list(),
  });
}
