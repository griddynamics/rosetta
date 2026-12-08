/** Aggregates of the extract result (FR-TRNS-0063): shapes the collected buckets, aliases the refs. Items keep every entry; the `top_n` item cut belongs to the budget. */
import type { AgentTable } from "../dialects/types.js";
import type { Aggregates, FileAgg, HookAgg, McpAgg, RuleAgg, SkillAgg, SpawnAgg, ToolAgg, WebAgg } from "../output-types.js";
import type { Params, Ref } from "../types.js";
import { type AggBucket, type Counted, ranked } from "./aggregates.js";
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

const OMITTABLE = ["files", "tools", "skills_loaded", "rules", "hooks", "web", "mcp", "spawns"] as const;

export function aggregatesOf(b: AggBucket, c: AggCtx, d: AggDetail = { refs: true }): Aggregates {
  const base = (it: Counted): { count: number; refs?: string[]; omitted?: number } => d.refs
    ? { count: it.count, refs: it.refs.map((r) => refText(c.alias, r)), omitted: it.count - it.refs.length }
    : { count: it.count };
  const failedOf = (n: number): { failed?: number } => whenRecorded(c.table, "per_call_failures", { failed: n });
  const top = <T extends Counted>(items: Iterable<T>): T[] => (d.limit === undefined ? ranked(items) : ranked(items).slice(0, d.limit));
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
  const mcp: McpAgg[] = top(b.mcp.values()).map((it) => ({ server: it.server, tool: it.tool, ...failedOf(it.failed), ...base(it) }));
  const spawns: SpawnAgg[] = (d.limit === undefined ? [...b.spawns].sort((x, y) => y.count - x.count) : [...b.spawns].sort((x, y) => y.count - x.count).slice(0, d.limit)).map((it) => {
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
  // a format that records no hook runs still lists the hook items it does show (a Codex HookPrompt, FR-TRNS-0083)
  const listHooks = c.hooksRecorded || hooks.length > 0;
  const out: Aggregates = {
    files, tools, skills_loaded: skills,
    skills_available: { ...(b.skillsAvailable.names ? { names: [...b.skillsAvailable.names] } : {}), listings: b.skillsAvailable.listings },
    rules, ...(listHooks ? { hooks } : {}), web, mcp, spawns,
  };
  if (d.limit !== undefined) {
    const total: Record<(typeof OMITTABLE)[number], number> = {
      files: b.files.size, tools: b.tools.size, skills_loaded: b.skillsLoaded.size, rules: b.rules.size, hooks: b.hooks.size,
      web: b.web.size, mcp: b.mcp.size, spawns: b.spawns.length,
    };
    const omitted: Record<string, number> = {};
    for (const k of OMITTABLE) {
      if (k === "hooks" && !listHooks) continue;
      const left = total[k] - (out[k]?.length ?? 0);
      if (left > 0) omitted[k] = left;
    }
    if (Object.keys(omitted).length > 0) out.omitted_items = omitted;
  }
  return out;
}
