/**
 * The claude dialect: Claude Code `~/.claude/projects/<cwd>/<session>.jsonl` plus `<session>/subagents/`.
 * Format facts: agents/TEMP/transcript/formats-claude.md; oracle-qa/README.md wins on conflict.
 * FR-TRNS-0012, 0015, 0016, 0017, 0022, 0042, 0050, 0051, 0066, 0068, 0073.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { claudeTable } from "../tables/claude.js";
import { readJsonl } from "../session/jsonl.js";
import { readLines } from "../session/line-reader.js";
import { persistedKind, readSubagentMetas, toolResultsDir } from "../session/sidecars/claude.js";
import { readPersistedUnder } from "../session/sidecars/persisted.js";
import type { Params, SessionFile, SessionFiles, ThreadInfo, Warnings } from "../types.js";
import { attachmentFacts, systemFacts } from "./claude-attach.js";
import { type Rec, isRec, str } from "./claude-content.js";
import { assistantFacts, groupFact, userFacts } from "./claude-facts.js";
import { type Ctx, endFact, finish, isCopied, newFact, noteCopy, privOf } from "./claude-state.js";
import type { Dialect, EntryFacts } from "./types.js";

type PathMod = Pick<typeof path, "dirname" | "basename" | "join" | "sep">;

/** `<id>/subagents/agent-x.jsonl` to its main file `<id>.jsonl` beside the `<id>/` folder (FR-TRNS-0017). Separator-aware via `pm`. */
export function mainFileIn(pm: PathMod & { normalize(p: string): string }, file: string): string | undefined {
  const dir = pm.dirname(file);
  if (pm.basename(dir) !== "subagents") return undefined;
  const sessionDir = pm.dirname(dir);
  return pm.join(pm.dirname(sessionDir), pm.basename(sessionDir) + ".jsonl");
}

const stem = (file: string, pm: Pick<PathMod, "basename"> = path): string => pm.basename(file).replace(/\.jsonl$/, "");

async function firstOf(file: string): Promise<unknown> {
  for await (const l of readLines(file)) {
    try { return JSON.parse(l.text); } catch { return undefined; }
  }
  return undefined;
}

async function discover(main: string, p: Params, w: Warnings): Promise<SessionFiles> {
  const sid = stem(main);
  const files: SessionFile[] = [{ index: 0, path: main, bytes: fs.statSync(main).size, thread: sid, kind: "main" }];
  const dir = path.join(path.dirname(main), sid, "subagents");
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^agent-.+\.jsonl$/.test(n)).sort();
  } catch { /* no subagents */ }
  names.forEach((n, i) => {
    const f = path.join(dir, n);
    files.push({ index: i + 1, path: f, bytes: fs.statSync(f).size, thread: stem(f).slice("agent-".length), kind: "subagent" });
  });
  const heads = await Promise.all(files.map((f) => firstOf(f.path)));
  const metas = p.include_subagent_meta ? await readSubagentMetas(files.slice(1), w) : [];
  const threads: ThreadInfo[] = files.map((f, i) => {
    const ts = i > 0 && isRec(heads[i]) ? str((heads[i] as Rec)["timestamp"]) : undefined;
    const m = i > 0 ? metas[i - 1] : undefined;
    return {
      nativeId: f.thread as string, files: [f.index], ...(ts !== undefined ? { start: ts } : {}),
      ...(m ? { meta: m, ...(m.agentType !== undefined ? { role: m.agentType } : {}) } : {}),
    };
  });
  return { files, threads, heads };
}

function factsOf(e: Parameters<Dialect["facts"]>[0], st: Parameters<Dialect["facts"]>[1]): EntryFacts[] {
  const r = e.record;
  if (!isRec(r)) return [];
  const type = str(r["type"]) ?? "unknown";
  const p = privOf(st);
  noteCopy(st, p);
  const c: Ctx = { e, r, st, p, table: claudeTable, out: [], type, sidechain: r["isSidechain"] === true };
  if (type === "assistant") assistantFacts(c);
  else if (type === "user") userFacts(c);
  else if (type === "attachment") attachmentFacts(c);
  else if (type === "system") systemFacts(c);
  else c.out.push(newFact(type, [["type", type]], { role: "metadata" }));
  return finish(c);
}

export const claudeDialect: Dialect = {
  id: "claude",
  table: claudeTable,
  classify: (first) => (isRec(first) && typeof first["type"] === "string" && claudeTable.knownTypes["type"]?.[first["type"]] !== undefined ? "match" : null),
  mainFileOf(file, first) {
    const main = mainFileIn(path, file);
    if (main !== undefined) return { main };
    return isRec(first) && first["isSidechain"] === true ? {} : null;
  },
  sessionId: (_first, file) => stem(file),
  discover,
  read: (f: SessionFile, w: Warnings) => readJsonl(f, w),
  async readPersisted(session, file) {
    const main = (session.files.find((x) => x.kind === "main") ?? session.files[0])?.path;
    if (main === undefined || persistedKind(toolResultsDir(main), file) === "outside") return { read: false };
    return readPersistedUnder(toolResultsDir(main), file);
  },
  facts: factsOf,
  endThread(st) {
    const p = privOf(st);
    noteCopy(st, p);
    const out: EntryFacts[] = [];
    if (p.group && !isCopied(p, p.group.pos)) out.push(groupFact(p.group));
    if (p.open && p.last && !isCopied(p, p.last.pos)) out.push(endFact(p.last, "user"));
    for (const s of p.skills.values()) {
      if (isCopied(p, s.pos)) continue;
      out.push(newFact("user", [], { role: "metadata", pos: s.pos, skill: { name: s.name, state: "loaded" } }));
    }
    for (const h of p.hooks.values()) {
      if (h === true || isCopied(p, h.pos)) continue;
      out.push(newFact("attachment", [], { role: "hook", pos: h.pos, hook: { event: h.event, ...(h.name !== undefined ? { name: h.name } : {}) } }));
    }
    p.hooks.clear();
    p.group = undefined;
    p.skills.clear();
    return out;
  },
};
