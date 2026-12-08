/** Aggregates of the extract result (FR-TRNS-0063): shapes the collected buckets, aliases the refs. Items keep every entry; the `top_n` item cut belongs to the budget. */
import type { AgentTable } from "../dialects/types.js";
import type { Aggregates, ScopedFileAgg, CandidateAgg, FileAgg, HookAgg, McpAgg, RuleAgg, SkillAgg, SpawnAgg, ToolAgg, WebAgg } from "../output-types.js";
import type { Params, Ref } from "../types.js";
import { type AggBucket, type Counted, type ScopedFile, ranked } from "./aggregates.js";
import { whenRecorded } from "./recorded.js";
import { OmissionTally, render } from "./render.js";

export interface AggCtx {
  alias: (nativeId: string) => string;
  table: AgentTable;
  params: Params;
  hooksRecorded: boolean;
}

export const refText = (alias: (id: string) => string, r: Ref): string => `${alias(r.thread)}:${r.pos}`;

/** What the budget cut leaves in an aggregate: `refs` false = counts only (step 6); `limit` = items kept per list (step 7). */
export interface AggDetail {
  refs: boolean;
  limit?: number;
}

const OMITTABLE = ["files", "tools", "skills_loaded", "rules", "hooks", "web", "mcp", "spawns", "candidates"] as const;

export function aggregatesOf(b: AggBucket, c: AggCtx, d: AggDetail = { refs: true }): Aggregates {
  const base = (it: Counted): { count: number; refs?: string[]; omitted?: number } => d.refs
    ? { count: it.count, refs: it.refs.map((r) => refText(c.alias, r)), omitted: it.count - it.refs.length }
    : { count: it.count };
  const failedOf = (n: number): { failed?: number } => whenRecorded(c.table, "per_call_failures", { failed: n });
  // `offset` skips the first items of each list; the budget's item cut (step 7) keeps `limit` items after them (FR-TRNS-0100)
  // page mode (offset given): every list shows at most top_n items from the offset on
  const off = c.params.offset ?? 0;
  const limit = d.limit ?? (c.params.offset !== undefined ? c.params.top_n : undefined);
  const win = <T>(l: T[]): T[] => (limit === undefined ? l.slice(off) : l.slice(off, off + limit));
  const top = <T extends Counted>(items: Iterable<T>): T[] => win(ranked(items));
  const files: FileAgg[] = top(b.files.values()).map((it) => ({
    path: it.path, op: it.op, methods: [...it.methods], ...(it.readChars !== undefined ? { read_chars: it.readChars } : {}),
    ...(it.shared ? { shared: true as const } : {}), ...base(it),
  }));
  const tools: ToolAgg[] = top(b.tools.values()).map((it) => ({
    tool: it.tool, ...(c.table.failureKinds === undefined || (it.kind !== undefined && c.table.failureKinds.includes(it.kind as never)) ? failedOf(it.failed) : {}), ...(it.layer ? { layer: it.layer } : {}), ...base(it),
  }));
  const skills: SkillAgg[] = top(b.skillsLoaded.values()).map((it) => ({ name: it.name, methods: [...it.methods], ...base(it) }));
  const rules: RuleAgg[] = top(b.rules.values()).map((it) => ({ path: it.path, methods: [...it.methods], ...base(it) }));
  const hooks: HookAgg[] = top(b.hooks.values()).map((it) => ({
    event: it.event, ...(it.name !== undefined ? { name: it.name } : {}), runs: it.runs, ...failedOf(it.failed),
    ...(it.durationMs !== undefined ? { duration_ms: it.durationMs } : {}), ...base(it),
  }));
  const web: WebAgg[] = top(b.web.values()).map((it) => ({ kind: it.kind, value: it.value, ...base(it) }));
  const candidates: CandidateAgg[] = top(b.candidates.values()).map((it) => ({ kind: it.kind, value: it.value, source: it.source, method: "regex-heuristic" as const, ...base(it) }));
  const mcp: McpAgg[] = top(b.mcp.values()).map((it) => ({ server: it.server, tool: it.tool, ...failedOf(it.failed), ...base(it) }));
  const spawns: SpawnAgg[] = win([...b.spawns].sort((x, y) => y.count - x.count)).map((it) => {
    const first = it.refs[0];
    const args = Object.keys(it.args).length === 0 ? undefined : render(it.args, {
      level: "overview", table: c.table, params: c.params, ref: first ? refText(c.alias, first) : "", type: "spawn",
      omissions: new OmissionTally(),
    }) as Record<string, unknown>;
    return {
      ...(it.child !== undefined ? { alias: c.alias(it.child) } : {}), ...(it.type !== undefined ? { type: it.type } : {}),
      ...(it.model !== undefined ? { model: it.model } : {}), ...(args ? { args } : {}), ...base(it),
    };
  });
  // file lists per scope and group (FR-TRNS-0102): `native:read`, `shell:written`, ...; each list is ranked and cut like the others
  const scopedLists = new Map<string, ScopedFile[]>();
  for (const it of b.scoped.values()) {
    const k = `${it.scope}:${it.group}`;
    (scopedLists.get(k) ?? scopedLists.set(k, []).get(k)!).push(it);
  }
  const fileScopes: Record<string, ScopedFileAgg[]> = {};
  for (const [k, l] of [...scopedLists].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const items = top(l).map((it) => ({
      path: it.path, ...(it.group === "read" ? {} : { ops: [...it.ops] }), ...((it.threads?.size ?? 0) > 1 ? { threads: it.threads!.size } : {}), ...base(it),
    }));
    if (items.length > 0) fileScopes[k] = items;
  }
  // a format that records no hook runs still lists the hook items it does show (a Codex HookPrompt, FR-TRNS-0083)
  const listHooks = c.hooksRecorded || hooks.length > 0;
  const out: Aggregates = {
    files, tools, skills_loaded: skills,
    // the names are a list like the others: paged by offset and cut by the item step (FR-TRNS-0063, 0100)
    skills_available: { ...(b.skillsAvailable.names ? { names: win([...b.skillsAvailable.names]) } : {}), listings: b.skillsAvailable.listings },
    rules, ...(listHooks ? { hooks } : {}), web, mcp, spawns,
    ...(candidates.length > 0 ? { candidates } : {}), ...(b.candidatesUntracked > 0 ? { candidates_untracked: b.candidatesUntracked } : {}),
    ...(Object.keys(fileScopes).length > 0 ? { file_scopes: fileScopes } : {}),
  };
  if (limit !== undefined) {
    const total: Record<(typeof OMITTABLE)[number], number> = {
      files: b.files.size, tools: b.tools.size, skills_loaded: b.skillsLoaded.size, rules: b.rules.size, hooks: b.hooks.size,
      web: b.web.size, mcp: b.mcp.size, spawns: b.spawns.length, candidates: b.candidates.size,
    };
    const omitted: Record<string, number> = {};
    for (const k of OMITTABLE) {
      if (k === "hooks" && !listHooks) continue;
      const left = total[k] - Math.min(total[k], off) - (out[k]?.length ?? 0);
      if (left > 0) omitted[k] = left;
    }
    const names = b.skillsAvailable.names?.size ?? 0;
    const namesLeft = names - Math.min(names, off) - (out.skills_available.names?.length ?? 0);
    if (namesLeft > 0) omitted["skills_available.names"] = namesLeft;
    for (const [k, l] of scopedLists) {
      const left = l.length - Math.min(l.length, off) - (fileScopes[k]?.length ?? 0);
      if (left > 0) omitted[`file_scopes.${k}`] = left;
    }
    if (Object.keys(omitted).length > 0) out.omitted_items = omitted;
  }
  return out;
}
