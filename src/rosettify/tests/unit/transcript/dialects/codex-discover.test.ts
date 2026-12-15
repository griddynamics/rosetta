/** Codex store discovery, positions, thread tree and copy handling. FR-TRNS-0015, 0016, 0017, 0042, 0050, 0051. */
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it, afterEach } from "vitest";
import { codexDialect } from "../../../../src/commands/transcript/dialects/codex.js";
import { storeRootOf, FALLBACK_DEPTH } from "../../../../src/commands/transcript/dialects/codex-store.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import { runEngine } from "../../../../src/commands/transcript/engine/run.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { CodexThread, idOf, writeCodexStore } from "../../../fixtures/transcript/codex.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { openSession } from "../../../../src/commands/transcript/session/files.js";
import { codexRunner, openCodex, threadOf } from "./codex-helpers.js";
import { usage } from "../../../fixtures/transcript/claude.js";

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

const run = codexRunner();
const T1 = "turn-1";
const simple = (t: CodexThread, turn = T1): CodexThread =>
  t.started(turn).context(turn).user(turn, "go").reason(turn).say(turn, "ok").tur(turn, `r-${t.id}-${turn}`, t.usage(100, 20, 10)).complete(turn);

describe("store root (FR-TRNS-0015)", () => {
  it("is the nearest .codex/sessions ancestor, else the folder of the file", () => {
    expect(storeRootOf(path, "/h/.codex/sessions/2026/09/03/rollout-a.jsonl")).toBe("/h/.codex/sessions");
    expect(storeRootOf(path, "/h/runs/e1/rollout-a.jsonl")).toBe("/h/runs/e1");
    expect(storeRootOf(path, "/h/sessions/2026/rollout-a.jsonl")).toBe("/h/sessions/2026");
  });
  it("applies the same rule to windows separators", () => {
    expect(storeRootOf(path.win32, "C:\\Users\\u\\.codex\\sessions\\2026\\09\\03\\rollout-a.jsonl")).toBe("C:\\Users\\u\\.codex\\sessions");
    expect(storeRootOf(path.win32, "D:\\runs\\e1\\rollout-a.jsonl")).toBe("D:\\runs\\e1");
  });
});

describe("file and agent checks (FR-TRNS-0016, 0017)", () => {
  it("reads a rollout whose first record is session_meta (0016.AC2)", async () => {
    const r = await run([{ thread: simple(new CodexThread(idOf(1)).meta()) }]);
    expect(r.state.threads).toHaveLength(1);
    expect(codexDialect.classify({ type: "session_meta", payload: {} }, "x")).toBe("match");
    expect(codexDialect.classify({ type: "user" }, "x")).toBeNull();
  });
  it("answers not_main_file with the parent thread id for a child rollout (0017.AC2)", async () => {
    const root = simple(new CodexThread(idOf(1)).meta());
    const child = simple(new CodexThread(idOf(2), { parent: idOf(1), sessionId: idOf(1) }).meta());
    const { opened, store } = await openCodex([{ thread: root }, { thread: child }], { main: 1 });
    store.cleanup();
    expect(opened).toBeInstanceOf(TranscriptError);
    expect((opened as TranscriptError).code).toBe("not_main_file");
    expect((opened as TranscriptError).detail).toContain(idOf(1));
  });
  it("treats a guardian child without parent as a subagent file too", () => {
    expect(codexDialect.mainFileOf("f", { type: "session_meta", payload: { id: "g", source: { subagent: { other: "guardian" } } } })).toEqual({});
    expect(codexDialect.mainFileOf("f", { type: "session_meta", payload: { id: "g", source: "cli" } })).toBeNull();
    expect(codexDialect.sessionId({ type: "session_meta", payload: { id: "a", session_id: "s" } }, "f.jsonl")).toBe("s");
    expect(codexDialect.sessionId({ type: "session_meta", payload: { id: "a" } }, "f.jsonl")).toBe("a");
  });
});

describe("files of a session (FR-TRNS-0015)", () => {
  it("finds a continuation file in another day folder by scanning the store (AC2)", async () => {
    const main = simple(new CodexThread(idOf(1)).meta());
    const cont = new CodexThread(idOf(1), { firstOrdinal: 50, historyEnd: 50, startSec: 5000 }).meta().started("t2").context("t2").user("t2", "again").tur("t2", "r2", main.usage(5)).complete("t2");
    const r = await run([{ thread: main }, { thread: cont, day: "04", name: `rollout-2026-09-04T00-00-00-${idOf(1)}_${idOf(9)}.jsonl` }]);
    expect(r.state.threads).toHaveLength(1);
    expect(r.files).toHaveLength(2);
    expect(threadOf(r, idOf(1)).turns).toHaveLength(2);
    expect(threadOf(r, idOf(1)).modelCalls).toBe(2);
  });
  it("a continuation file given as path resolves to the earliest file of its thread, warns naming it, and reads as the root path does", async () => {
    const mk = (): CodexThread[] => {
      const main = simple(new CodexThread(idOf(1)).meta());
      const cont = new CodexThread(idOf(1), { firstOrdinal: 50, historyEnd: 50, startSec: 5000 }).meta().started("t2").context("t2").user("t2", "again").tur("t2", "r2", main.usage(5)).complete("t2");
      return [main, cont];
    };
    const name = `rollout-2026-09-04T00-00-00-${idOf(1)}_${idOf(9)}.jsonl`;
    const [m1, c1] = mk();
    const fromRoot = await run([{ thread: m1! }, { thread: c1!, day: "04", name }], { main: 0 });
    const [m2, c2] = mk();
    const fromCont = await run([{ thread: m2! }, { thread: c2!, day: "04", name }], { main: 1 });
    const a = threadOf(fromRoot, idOf(1));
    const b = threadOf(fromCont, idOf(1));
    expect(b.turns).toHaveLength(2);
    expect(b.turns.map((t) => [t.prompt, t.status])).toEqual(a.turns.map((t) => [t.prompt, t.status]));
    expect(b.modelCalls).toBe(a.modelCalls);
    expect([b.start, b.end, b.spanS]).toEqual([a.start, a.end, a.spanS]);
    expect(fromRoot.warnings.filter((w) => w.message.includes("continuation file"))).toEqual([]);
    const w = fromCont.warnings.filter((x) => x.message.includes("continuation file"));
    expect(w).toHaveLength(1);
    expect(w[0]!.code).toBe("anomaly");
    expect(w[0]!.message).toContain(path.basename(fromCont.store.paths[0]!));
  });
  it("scans only the folder of an eval run outside any .codex tree (AC3)", async () => {
    const main = simple(new CodexThread(idOf(1)).meta());
    const child = simple(new CodexThread(idOf(2), { parent: idOf(1), sessionId: idOf(1) }).meta());
    const r = await run([{ thread: main }, { thread: child }], { eval: true });
    expect(r.state.threads.map((t) => t.nativeId).sort()).toEqual([idOf(1), idOf(2)].sort());
    expect(r.params.path.startsWith(r.store.root)).toBe(true);
    expect(r.store.root.includes(`${path.sep}.codex${path.sep}`)).toBe(false);
  });
  it("FR-TRNS-0015.AC3: an eval-folder main rollout scans only that folder: a continuation inside is found, one in a sibling folder is not", async () => {
    const main = simple(new CodexThread(idOf(1)).meta());
    const store = writeCodexStore([{ thread: main }], { eval: true });
    try {
      const mkCont = (): CodexThread => new CodexThread(idOf(1), { firstOrdinal: 50, historyEnd: 50, startSec: 5000 }).meta().started("t2").context("t2").user("t2", "again").tur("t2", "r2", main.usage(5)).complete("t2");
      const name = `rollout-2026-09-04T00-00-00-${idOf(1)}_${idOf(9)}.jsonl`;
      const sibling = path.join(store.dir, "sibling-run");
      fs.mkdirSync(sibling);
      fs.writeFileSync(path.join(sibling, name), mkCont().text());
      const files = async (): Promise<number> => {
        const o = await openSession(resolveParams({ subcommand: "extract", agent: "codex", path: store.paths[0] as string }, "extract"));
        if (o instanceof TranscriptError) throw new Error(o.detail);
        return o.discovered.files.length;
      };
      expect(await files()).toBe(1);
      fs.mkdirSync(path.join(store.root, "day2"));
      fs.writeFileSync(path.join(store.root, "day2", name), mkCont().text());
      expect(await files()).toBe(2);
    } finally {
      store.cleanup();
    }
  });
  it("counts 7 identical overlapping ordinals of two files once (AC4)", async () => {
    const main = new CodexThread(idOf(1)).meta().started("t1").context("t1").user("t1", "go");
    for (let i = 0; i < 4; i++) main.reason("t1");
    const lines = main.lines.slice();
    const tail = lines.slice(-7);
    const cont = new CodexThread(idOf(1), { firstOrdinal: lines.length - 7, historyEnd: lines.length - 7 });
    for (const l of tail) cont.add(l);
    cont.tur("t1", "r1", main.usage(10)).complete("t1");
    const r = await run([{ thread: main }, { thread: cont, day: "04" }]);
    const t = threadOf(r, idOf(1));
    expect(r.state.threads).toHaveLength(1);
    expect(t.modelCalls).toBe(1);
    expect(t.turns).toHaveLength(1);
    expect(r.state.copiedRecords).toBe(0);
  });
  it("reads a repeated ordinal once, from the earlier file, and warns once per thread with the count of differing records", async () => {
    const main = new CodexThread(idOf(1)).meta().started("t1").context("t1").user("t1", "go").reason("t1").reason("t1").reason("t1").aborted("t1");
    const n = main.lines.length;
    const cont = new CodexThread(idOf(1), { firstOrdinal: n - 7, historyEnd: n - 7, startSec: 60 }).meta().started("t2").context("t2").user("t2", "b").reason("t2").tur("t2", "r2", main.usage(7)).complete("t2");
    const r = await run([{ thread: main }, { thread: cont, day: "04" }]);
    const t = threadOf(r, idOf(1));
    expect(t.turns).toHaveLength(1);
    expect(t.turns[0]).toMatchObject({ status: "aborted", prompt: "go" });
    expect(t.tokens).toEqual([]); // the continuation usage record sits inside the overlap
    expect(r.warnings.filter((w) => w.code === "anomaly")).toEqual([expect.objectContaining({ count: 7 })]);
  });
  it("reads the same discovery result twice with the same counts and positions, also through copied file entries", async () => {
    const main = new CodexThread(idOf(1)).meta().started("t1").context("t1").user("t1", "go");
    for (let i = 0; i < 4; i++) main.reason("t1");
    const lines = main.lines.slice();
    const cont = new CodexThread(idOf(1), { firstOrdinal: lines.length - 7, historyEnd: lines.length - 7 });
    for (const l of lines.slice(-7)) cont.add(l);
    cont.tur("t1", "r1", main.usage(10)).complete("t1");
    const { opened, store, params } = await openCodex([{ thread: main }, { thread: cont, day: "04" }]);
    try {
      if (opened instanceof TranscriptError) throw new Error(opened.detail);
      const go = async (files: typeof opened.discovered.files) => {
        const w = new WarningSink();
        const o = await runEngine({ dialect: codexDialect, session: { ...opened.discovered, files }, params, warnings: w });
        const t = o.state.threads[0]!;
        return [t.modelCalls, t.turns.length, t.lastPos, t.firstPos, o.state.copiedRecords];
      };
      const first = await go(opened.discovered.files);
      expect(await go(opened.discovered.files)).toEqual(first);
      expect(await go(opened.discovered.files.map((f) => ({ ...f })))).toEqual(first);
    } finally {
      store.cleanup();
    }
  });
  it("scans the first record only, and ignores a rollout of another session", async () => {
    const main = simple(new CodexThread(idOf(1)).meta());
    const other = simple(new CodexThread(idOf(5), { sessionId: idOf(5) }).meta());
    other.lines.splice(2, 0, "{not json");
    const r = await run([{ thread: main }, { thread: other }]);
    expect(r.state.threads).toHaveLength(1);
    expect(r.warnings.filter((w) => w.code === "malformed_line")).toEqual([]);
  });
  it("links a grandchild transitively through its parent (no session id)", async () => {
    const root = simple(new CodexThread(idOf(1)).meta());
    const child = simple(new CodexThread(idOf(2), { parent: idOf(1), sessionId: idOf(1) }).meta());
    const grand = simple(new CodexThread(idOf(3), { parent: idOf(2), sessionId: idOf(3) }).meta());
    const r = await run([{ thread: root }, { thread: child }, { thread: grand }]);
    expect(r.state.threads.map((t) => t.nativeId).sort()).toEqual([idOf(1), idOf(2), idOf(3)].sort());
    expect(threadOf(r, idOf(3)).parent).toBe(idOf(2));
  });
  it("honors codex_root and rejects a missing one (AC5)", async () => {
    const main = simple(new CodexThread(idOf(1)).meta());
    const { opened, store } = await openCodex([{ thread: main }], { codex_root: "/no/such/root" });
    store.cleanup();
    expect(opened).toBeInstanceOf(TranscriptError);
    expect((opened as TranscriptError).code).toBe("path_not_found");
    expect((opened as TranscriptError).detail).toContain("codex_root");
  });
});

describe("positions (FR-TRNS-0042)", () => {
  it("gives a continuation record without ordinal position f2l1 (AC1)", async () => {
    const main = simple(new CodexThread(idOf(1), { ordinals: true }).meta());
    const cont = new CodexThread(idOf(1), { ordinals: false, startSec: 99 }).meta().started("t2").context("t2").user("t2", "x").tur("t2", "r9", main.usage(3)).complete("t2");
    const r = await run([{ thread: main }, { thread: cont, day: "04" }]);
    expect(threadOf(r, idOf(1)).turns[1]?.firstPos).toBe("f2l2");
  });
  it("gives a record without ordinal before ordinal 0 position f1l1 (AC2)", async () => {
    const t = new CodexThread(idOf(1), { ordinals: false });
    t.meta();
    const r0 = t.lines[0] as Record<string, unknown>;
    t.lines.push({ ...r0, ordinal: 0, type: "turn_context", payload: { turn_id: "a", model: "m" } });
    const r = await run([{ thread: t }]);
    expect(threadOf(r, idOf(1)).firstPos).toBe("f1l1");
  });
});

describe("thread tree and copied history (FR-TRNS-0050, 0051)", () => {
  it("attaches a guardian child without parent under main and warns once (0050.AC2)", async () => {
    const root = simple(new CodexThread(idOf(1)).meta());
    const g = simple(new CodexThread(idOf(2), { sessionId: idOf(1), source: { subagent: { other: "guardian" } } }).meta());
    const r = await run([{ thread: root }, { thread: g }]);
    const t = threadOf(r, idOf(2));
    expect(t).toMatchObject({ parent: idOf(1), unlinked: true, role: "guardian" });
    expect(r.warnings.filter((w) => w.code === "unlinked_thread")).toHaveLength(1);
  });
  it("excludes the copied history of a fork child from its turn and token totals (0051.AC2)", async () => {
    const root = new CodexThread(idOf(1)).meta().started("p1").context("p1").user("p1", "go").reason("p1").tur("p1", "rp", new CodexThread("x").usage(500)).complete("p1");
    const kid = new CodexThread(idOf(2), { parent: idOf(1), forkedFrom: idOf(1), sessionId: idOf(1), startOrdinal: 8, nickname: "kid" });
    kid.meta().meta({ id: idOf(1) }).started("p1").context("p1").user("p1", "go"); // ordinals 0-5: turn p1 is the parent's
    kid.raw("response_item", { type: "message", role: "developer", content: [{ type: "input_text", text: "<x>" }] }); // 6: no turn id
    kid.worldState({}); // 7: no turn id; own records start at 8
    expect(kid.ord).toBe(8);
    kid.raw("event_msg", { type: "thread_settings_applied" }).started("c1").context("c1").reason("c1").tur("c1", "rc", root.usage(40, 0, 4)).complete("c1");
    const r = await run([{ thread: root }, { thread: kid }]);
    const t = threadOf(r, idOf(2));
    expect(t.copied).toBe(7); // ordinals 1-7: the child's own session_meta at ordinal 0 is not a copy
    expect(t.turns).toHaveLength(1);
    expect(t.modelCalls).toBe(1);
    expect(t.tokens[0]).toMatchObject({ input: 40, output: 4 });
    expect(r.warnings.some((w) => w.code === "copied_history")).toBe(true);
  });
});

describe("codex store scan (FR-TRNS-0015)", () => {
  const simple = (t: CodexThread): CodexThread =>
    t.started("t1").context("t1").user("t1", "go").reason("t1").say("t1", "ok").tur("t1", `r-${t.id}`, t.usage(100, 20, 10)).complete("t1");
  const files = async (p: string, over: Record<string, unknown> = {}): Promise<string[]> => {
    const o = await openSession(resolveParams({ subcommand: "extract", agent: "codex", path: p, ...over } as never, "extract"));
    if (o instanceof TranscriptError) throw new Error(o.detail);
    return o.discovered.files.map((f) => f.path);
  };

  it("a relative path and a relative codex_root list each rollout once, as the absolute ones do", async () => {
    const main = simple(new CodexThread(idOf(1)).meta());
    const child = simple(new CodexThread(idOf(2), { parent: idOf(1), sessionId: idOf(1) }).meta());
    const store = writeCodexStore([{ thread: main }, { thread: child }]);
    cleanups.push(store.cleanup);
    const abs = await files(store.paths[0] as string);
    const rel = await files(path.relative(process.cwd(), store.paths[0] as string));
    const relRoot = await files(path.relative(process.cwd(), store.paths[0] as string), { codex_root: path.relative(process.cwd(), store.root) });
    expect(abs).toHaveLength(2);
    expect(new Set(rel).size).toBe(2);
    expect(rel.sort()).toEqual(abs.sort());
    expect(relRoot.sort()).toEqual(abs.sort());
  });

  it("outside a .codex store the walk stays near the rollout's folder; codex_root widens it", async () => {
    const main = simple(new CodexThread(idOf(1)).meta());
    const store = writeCodexStore([{ thread: main }], { eval: true });
    cleanups.push(store.cleanup);
    const deep = path.join(store.root, ...Array.from({ length: FALLBACK_DEPTH + 1 }, (_, i) => `d${i}`));
    fs.mkdirSync(deep, { recursive: true });
    const cont = new CodexThread(idOf(1), { firstOrdinal: 50, historyEnd: 50, startSec: 5000 }).meta().started("t2").context("t2").user("t2", "again").tur("t2", "r2", main.usage(5)).complete("t2");
    fs.writeFileSync(path.join(deep, `rollout-2026-09-04T00-00-00-${idOf(1)}_${idOf(9)}.jsonl`), cont.text());
    expect(await files(store.paths[0] as string)).toHaveLength(1);
    expect(await files(store.paths[0] as string, { codex_root: store.root })).toHaveLength(2);
  });
});
