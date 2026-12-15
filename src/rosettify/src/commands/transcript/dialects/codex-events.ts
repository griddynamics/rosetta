/** Session, turn, usage, world-state and compaction records of the codex store. FR-TRNS-0060, 0066, 0068, 0069, 0084, 0087. */
import { type Ctx, newFact, openCall } from "./codex-state.js";
import { isRec, num, str, type Rec } from "./codex-content.js";
import { cpLen } from "../engine/measure.js";
import type { EntryFacts } from "./types.js";

export function sessionMeta(c: Ctx): void {
  const f = newFact(c.type, { role: "metadata" });
  if (c.e.line === 1 && !c.priv.metaSeen) {
    c.priv.metaSeen = true;
    const m = isRec(c.r["payload"]) ? c.r["payload"] : {};
    const parent = str(m["parent_thread_id"]) ?? str(isRec(m["source"]) && isRec(m["source"]["subagent"]) && isRec(m["source"]["subagent"]["thread_spawn"]) ? m["source"]["subagent"]["thread_spawn"]["parent_thread_id"] : undefined);
    c.priv.fork = parent !== undefined && str(m["forked_from_id"]) !== undefined;
    c.priv.noKey = parent !== undefined && !c.priv.fork;
    c.priv.burst = c.priv.fork;
    c.priv.ts0 = str(c.r["timestamp"]);
    const cwd = str(m["cwd"]);
    const version = str(m["cli_version"]);
    const agentPath = str(m["agent_path"]);
    const created = str(m["timestamp"]);
    if (cwd !== undefined || version !== undefined || agentPath !== undefined || created !== undefined) {
      f.session = {
        ...(cwd !== undefined ? { cwd } : {}), ...(version !== undefined ? { version } : {}), ...(agentPath !== undefined ? { agentPath } : {}),
        ...(created !== undefined ? { created } : {}),
      };
    }
  }
  c.out.push(f);
}

export function turnContext(c: Ctx): void {
  const f = newFact(c.type, { role: "metadata" });
  const model = str(c.p["model"]);
  const effort = str(c.p["effort"]);
  const cwd = str(c.p["cwd"]);
  const s: NonNullable<EntryFacts["session"]> = {};
  if (model !== undefined && model !== c.priv.model) { c.priv.model = model; s.model = model; }
  if (effort !== undefined && effort !== c.priv.session.effort) { c.priv.session.effort = effort; s.effort = effort; }
  if (cwd !== undefined && cwd !== c.priv.session.cwd) { c.priv.session.cwd = cwd; s.cwd = cwd; }
  if (Object.keys(s).length > 0) f.session = s;
  c.out.push(f);
}

const taskStatus = (p: Rec): "ok" | "failed" => (isRec(p["error"]) || typeof p["error"] === "string" ? "failed" : "ok");

/** Task boundaries: a turn starts at `task_started` and ends at `task_complete` or `turn_aborted` of the same turn id (FR-TRNS-0066). */
export function taskEvent(c: Ctx, kind: string): void {
  const key = str(c.p["turn_id"]);
  if (kind === "task_started") {
    c.priv.turnOpen = true;
    c.priv.prompted = false;
    c.out.push(newFact(c.type, {
      // the turn starts here; the role `prompt` belongs to the UserMessage items (codex-items.ts)
      role: "metadata", turn: { start: { prompt: c.e.prompt, ...(key !== undefined ? { key } : {}) } },
    }));
    return;
  }
  c.priv.turnOpen = false;
  const ms = num(c.p["duration_ms"]);
  const f = newFact(c.type, { role: "metadata" });
  if (kind === "task_complete") {
    const status = taskStatus(c.p);
    const err = isRec(c.p["error"]) ? str(c.p["error"]["message"]) : str(c.p["error"]);
    f.turn = { end: { ...(key !== undefined ? { key } : {}), status, ...(ms !== undefined ? { duration_ms: ms } : {}), ...(status === "failed" && err !== undefined ? { errorText: err.split("\n", 1)[0]?.slice(0, 500) as string } : {}) } };
    const ttft = num(c.p["time_to_first_token_ms"]);
    if (ms !== undefined || ttft !== undefined) f.durations = { ...(ms !== undefined ? { turn_ms: ms } : {}), ...(ttft !== undefined ? { ttft_ms: ttft } : {}) };
  } else {
    f.turn = { end: { ...(key !== undefined ? { key } : {}), status: "aborted", ...(ms !== undefined ? { duration_ms: ms } : {}) } };
    if (ms !== undefined) f.durations = { turn_ms: ms };
    if (c.p["reason"] === "interrupted") f.intervention = { kind: "interrupt", method: "format" };
  }
  c.out.push(f);
}

const cls = (u: Rec, key: string, model: string | undefined): NonNullable<EntryFacts["tokens"]> => {
  const input = num(u["input_tokens"]);
  const cached = num(u["cached_input_tokens"]);
  const write = num(u["cache_write_input_tokens"]);
  const output = num(u["output_tokens"]);
  const reasoning = num(u["reasoning_output_tokens"]);
  return {
    key, ...(model !== undefined ? { model } : {}),
    ...(input !== undefined ? { input: Math.max(0, input - (cached ?? 0)) } : {}),
    ...(cached !== undefined ? { cache_read: cached } : {}), ...(write !== undefined ? { cache_write: write } : {}),
    ...(output !== undefined ? { output } : {}), ...(reasoning !== undefined ? { reasoning } : {}),
    ...(input !== undefined ? { context: input } : {}),
  };
};

/** One model call from `token_usage_record` (unique `response_id`), or a changed `token_count` where the thread has no records (FR-TRNS-0068). */
export function usage(c: Ctx, kind: "record" | "count"): void {
  const f = newFact(c.type, { role: "metadata" });
  c.out.push(f);
  const priv = c.priv;
  let u: Rec | undefined;
  let model = priv.model;
  if (kind === "record") {
    priv.tur = true;
    // a record of another thread is copied history: kept as a copy, never counted as this thread's call (the old metrics kept thread_id == own id only)
    const owner = str(c.p["thread_id"]);
    if (owner !== undefined && owner !== c.st.nativeId) {
      f.copied = { method: "heuristic", ownerless: true };
      return;
    }
    const id = str(c.p["response_id"]) ?? `r${c.e.pos}`;
    if (priv.seenResp.has(id)) return;
    priv.seenResp.add(id);
    u = isRec(c.p["usage"]) ? c.p["usage"] : undefined;
    model = str(c.p["model"]) ?? model;
  } else {
    const info = isRec(c.p["info"]) ? c.p["info"] : undefined;
    if (priv.tur || !info) return;
    const total = JSON.stringify(info["total_token_usage"] ?? null);
    if (total === priv.lastTotal) return;
    priv.lastTotal = total;
    u = isRec(info["last_token_usage"]) ? info["last_token_usage"] : undefined;
  }
  if (!u) return;
  const key = openCall(c);
  priv.pending = undefined;
  f.tokens = cls(u, key, model);
  f.mc = key;
  f.role = "model_call";
}

/** Rules and skills named by `world_state`, emitted when they change (FR-TRNS-0082, 0087). */
export function worldState(c: Ctx): void {
  c.out.push(newFact(c.type, { role: "metadata" }));
  const st = isRec(c.p["state"]) ? c.p["state"] : {};
  const md = isRec(st["agents_md"]) ? st["agents_md"] : undefined;
  const dir = str(md?.["directory"]);
  const text = str(md?.["text"]);
  if (dir !== undefined && text !== undefined && text !== c.priv.agentsMd) {
    c.priv.agentsMd = text;
    const path = `${dir.replace(/[\\/]+$/, "")}/AGENTS.md`;
    c.out.push(newFact(c.type, { role: "metadata", rule: { path }, instruction: { kind: "rule", name: path, chars: cpLen(text) } }));
  }
  const sk = isRec(st["skills"]) ? st["skills"] : undefined;
  const entries = Array.isArray(sk?.["entries"]) ? (sk["entries"] as unknown[]) : [];
  const names = entries.map((e) => (typeof e === "string" ? e : isRec(e) ? str(e["name"]) : undefined)).filter((x): x is string => x !== undefined);
  if (names.length > 0 && names.join("\0") !== c.priv.skillNames) {
    c.priv.skillNames = names.join("\0");
    c.out.push(newFact(c.type, { role: "metadata", skill: { state: "available", names } }));
  }
}

export function compacted(c: Ctx): void {
  const w = c.p["window_number"];
  c.out.push(newFact(c.type, { role: "compaction", compaction: typeof w === "number" ? { window: w } : {} }));
}
