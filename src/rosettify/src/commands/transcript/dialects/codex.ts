/**
 * The codex dialect: Codex CLI `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`, one file per thread, the session's other
 * rollouts found by scanning the store. Format facts: agents/TEMP/transcript/formats-codex.md; oracle-qa/README.md wins on conflict.
 * FR-TRNS-0012, 0015, 0016, 0017, 0042, 0050, 0051, 0066, 0068, 0073, 0080, 0082.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { readLines } from "../session/line-reader.js";
import { codexTable } from "../tables/codex.js";
import { continuationGivenMessage, overlapDiffersMessage } from "../errors.js";
import { readJsonl } from "../session/jsonl.js";
import type { Params, SessionFile, SessionFiles, Warnings } from "../types.js";
import { type Head, assemble, headOf, orderFiles, hintOf, recordHash, scanStore, codexStoreOf, FALLBACK_DEPTH } from "./codex-store.js";
import { isRec, str, type Rec } from "./codex-content.js";
import { responseItem } from "./codex-calls.js";
import { compacted, sessionMeta, taskEvent, turnContext, usage, worldState } from "./codex-events.js";
import { itemFacts } from "./codex-items.js";
import { type CodexEntry, type Ctx, finish, newFact, privOf } from "./codex-state.js";
import { codexContext } from "./context-text.js";
import type { Dialect, EntryFacts } from "./types.js";

const realOf = (f: string): string => { try { return fs.realpathSync(f); } catch { return f; } };

async function discover(given0: string, p: Params, w: Warnings): Promise<SessionFiles> {
  // absolute paths on both sides, so a relative path or root does not count the same rollout twice
  const main = path.resolve(given0);
  const store = p.codex_root !== undefined ? path.resolve(p.codex_root) : codexStoreOf(path, main);
  // no store and no codex_root: the rollout's own folder (a shallow walk below it), never an unbounded scan; a home or filesystem root folder is not walked below
  const own = path.dirname(main);
  const wide = own === os.homedir() || own === path.parse(own).root;
  const all = await scanStore(store ?? own, store !== undefined ? Infinity : wide ? 0 : FALLBACK_DEPTH);
  let head = all.find((h) => h.path === main);
  if (!head) {
    const real = realOf(main);
    head = all.find((h) => realOf(h.path) === real);
  }
  if (!head) {
    let first: unknown;
    for await (const l of readLines(main)) { first = JSON.parse(l.text); break; }
    head = headOf(main, fs.statSync(main).size, first);
  }
  if (!head) throw new Error("not a codex rollout");
  // a continuation file of the thread given as path: read the thread from its earliest file (FR-TRNS-0015, 0042)
  const given = head;
  const earliest = orderFiles([given, ...all.filter((h) => h.id === given.id && h.path !== given.path)])[0] as Head;
  if (earliest.path !== given.path) {
    w.add({ code: "anomaly", message: continuationGivenMessage(given.path, earliest.path), key: `continuation:${given.path}` });
    head = earliest;
  }
  return assemble(head, all);
}

const LOOKAHEAD = 64;

const payloadOf = (e: CodexEntry): Rec => (isRec(e.record) && isRec(e.record["payload"]) ? e.record["payload"] : {});
const recOf = (e: CodexEntry): Rec => (isRec(e.record) ? e.record : {});

/** The prompt of the turn `tid`, when `e` is its first `UserMessage` item. */
function promptOf(e: CodexEntry, tid: string | undefined): string | undefined {
  const r = recOf(e);
  const p = payloadOf(e);
  const item = isRec(p["item"]) ? p["item"] : undefined;
  if (r["type"] !== "event_msg" || p["type"] !== "item_completed" || item?.["type"] !== "UserMessage" || str(p["turn_id"]) !== tid) return undefined;
  const c = item["content"];
  return Array.isArray(c) ? c.flatMap((b) => (isRec(b) && typeof b["text"] === "string" ? [b["text"] as string] : [])).join("\n") : "";
}

const endsTurn = (e: CodexEntry): boolean => {
  const p = payloadOf(e);
  return recOf(e)["type"] === "event_msg" && (p["type"] === "task_started" || p["type"] === "task_complete" || p["type"] === "turn_aborted");
};

/**
 * Entries of a file with position (ordinal, else `f<k>l<n>`), continuation overlap handling and read-ahead hints.
 * An ordinal repeated in the next file is read once when the records are identical; records that differ both stay
 * and the later one takes `f<k>l<n>` (FR-TRNS-0015, 0042).
 */
async function* read(f: SessionFile, w: Warnings): AsyncGenerator<CodexEntry> {
  const hint = hintOf(f);
  const k = hint?.k ?? 1;
  const src = readJsonl(f, w, { thread: f.thread as string })[Symbol.asyncIterator]();
  const pull = async (): Promise<CodexEntry | undefined> => {
    for (;;) {
      const n = await src.next();
      if (n.done) return undefined;
      const e: CodexEntry = n.value;
      const ord = isRec(e.record) && typeof e.record["ordinal"] === "number" ? e.record["ordinal"] : undefined;
      if (ord === undefined) e.pos = `f${k}l${e.line}`;
      else {
        e.pos = String(ord);
        if (hint) {
          const prior = hint.kept.get(ord);
          if (prior !== undefined && prior.k < k) {
            if (prior.h !== recordHash(e.record)) {
              w.add({ code: "anomaly", message: overlapDiffersMessage(f.thread ?? ""), key: `overlap:${f.thread}`, count: 1 });
            }
            continue; // a repeated (thread, ordinal) is read once: the earlier file's record (FR-TRNS-0015)
          } else if (hint.nextFloor !== undefined && ord >= hint.nextFloor) hint.kept.set(ord, { k, h: recordHash(e.record) });
        }
      }
      if (hint?.boundary !== undefined) e.boundary = hint.boundary;
      return e;
    }
  };
  const buf: CodexEntry[] = [];
  try {
    yield* withHints(pull, buf);
  } finally {
    await src.return?.(undefined);
  }
}

/** Entries in order, each task_started carrying the prompt found by reading ahead in its turn. */
async function* withHints(pull: () => Promise<CodexEntry | undefined>, buf: CodexEntry[]): AsyncGenerator<CodexEntry> {
  for (;;) {
    const e = buf.shift() ?? (await pull());
    if (!e) return;
    const p = payloadOf(e);
    if (recOf(e)["type"] === "event_msg" && p["type"] === "task_started") {
      const tid = str(p["turn_id"]);
      for (let i = 0; i < LOOKAHEAD; i++) {
        let x: CodexEntry | undefined = buf[i];
        if (!x) {
          x = await pull();
          if (!x) break;
          buf.push(x);
        }
        const prompt = promptOf(x, tid);
        if (prompt !== undefined) { e.prompt = prompt; break; }
        if (endsTurn(x)) break;
      }
    }
    yield e;
  }
}

function factsOf(e: CodexEntry, st: Parameters<Dialect["facts"]>[1]): EntryFacts[] {
  const r = e.record;
  if (!isRec(r)) return [];
  const type = str(r["type"]) ?? "unknown";
  const p = isRec(r["payload"]) ? r["payload"] : {};
  const ord = typeof r["ordinal"] === "number" ? r["ordinal"] : undefined;
  const c: Ctx = { e, r, p, st, priv: privOf(st), table: codexTable, out: [], type, ...(ord !== undefined ? { ordinal: ord } : {}) };
  const sub = str(p["type"]) ?? "";
  if (type === "session_meta") sessionMeta(c);
  else if (type === "turn_context") turnContext(c);
  else if (type === "token_usage_record") usage(c, "record");
  else if (type === "world_state") worldState(c);
  else if (type === "compacted") compacted(c);
  else if (type === "response_item") responseItem(c, sub);
  else if (type === "event_msg") {
    if (sub === "task_started" || sub === "task_complete" || sub === "turn_aborted") taskEvent(c, sub);
    else if (sub === "token_count") usage(c, "count");
    else if (sub === "item_completed") itemFacts(c);
    else c.out.push(newFact(type, { role: "metadata" }));
  } else c.out.push(newFact(type, { role: "metadata" }));
  return finish(c);
}

const sessionOf = (first: unknown): Rec | undefined => (isRec(first) && first["type"] === "session_meta" && isRec(first["payload"]) ? first["payload"] : undefined);

export const codexDialect: Dialect = {
  id: "codex",
  table: codexTable,
  classify: (first) => (sessionOf(first) ? "match" : null),
  mainFileOf(_file, first) {
    const m = sessionOf(first);
    if (!m) return null;
    const src = isRec(m["source"]) ? m["source"] : undefined;
    const sub = isRec(src?.["subagent"]) ? src["subagent"] : undefined;
    const spawn = isRec(sub?.["thread_spawn"]) ? sub["thread_spawn"] : undefined;
    const parent = str(m["parent_thread_id"]) ?? str(spawn?.["parent_thread_id"]);
    if (parent !== undefined) return { parentThread: parent };
    return sub !== undefined ? {} : null;
  },
  sessionId: (first, file) => {
    const m = sessionOf(first);
    return str(m?.["session_id"]) ?? str(m?.["id"]) ?? path.basename(file).replace(/\.jsonl$/, "");
  },
  discover,
  read,
  facts: factsOf,
  contextTexts: codexContext,
  endThread: () => [],
};
