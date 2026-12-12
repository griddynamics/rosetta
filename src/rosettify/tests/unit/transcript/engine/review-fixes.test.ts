/**
 * Regression tests for review findings on `transcript`: prototype pollution in the VS Code replay, probe rows paged under the
 * output ceiling (FR-TRNS-0100), the codex store scan bounds (FR-TRNS-0015), the line cap (FR-TRNS-0037, NFR-TRNS-0002),
 * non-file subagent entries, and foreign `token_usage_record` threads (FR-TRNS-0068). Synthetic data.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { pageProbeRows } from "../../../../src/commands/transcript/lookup.js";
import { replay } from "../../../../src/commands/transcript/dialects/copilot-vscode-replay.js";
import { FALLBACK_DEPTH } from "../../../../src/commands/transcript/dialects/codex-store.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { LookupResult, ProbeRow } from "../../../../src/commands/transcript/output-types.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import { openSession } from "../../../../src/commands/transcript/session/files.js";
import { readLines } from "../../../../src/commands/transcript/session/line-reader.js";
import { readJsonl } from "../../../../src/commands/transcript/session/jsonl.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { CodexThread, idOf, writeCodexStore } from "../../../fixtures/transcript/codex.js";
import { buildSessions } from "../../../e2e/transcript-sessions.js";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { codexRunner, threadOf } from "../dialects/codex-helpers.js";

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });
const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-review-"));
  cleanups.push(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
const bytes = (r: unknown): number => Buffer.byteLength(JSON.stringify(r));

async function lookup(input: Record<string, unknown>): Promise<LookupResult> {
  const env = (await transcriptToolDef.run({ subcommand: "lookup", agent: "claude", ...input } as never)) as unknown as { ok: boolean; result: LookupResult; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}

describe("VS Code replay path keys (prototype pollution)", () => {
  it("skips a mutation whose path names __proto__, constructor or prototype, and counts it as an anomaly", async () => {
    const f = path.join(tmp(), "s.jsonl");
    const lines = [
      { kind: 0, v: { sessionId: "x", version: 3, requests: [] } },
      { kind: 1, k: ["__proto__", "polluted"], v: "yes" },
      { kind: 1, k: ["constructor", "prototype", "polluted2"], v: "yes" },
      { kind: 2, k: ["__proto__", "list"], v: [1] },
      { kind: 1, k: ["prototype"], v: 1 },
    ];
    fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    const w = new WarningSink();
    const r = await replay(f, w);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect(({} as Record<string, unknown>)["polluted2"]).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(r.state, "prototype")).toBe(false);
    const a = w.list().find((x) => x.code === "anomaly");
    expect(a?.count).toBe(4);
  });
});

describe("lookup probe rows are paged under the output ceiling (FR-TRNS-0100)", () => {
  /** A main thread and 60 subagent threads that all hold the word `needle`: a probe row would list 61 threads. */
  const manyThreads = (): string => {
    const main = new Thread().prompt("needle go").tick(1);
    const subs = Array.from({ length: 60 }, (_, i) => ({ agentId: `ag${String(i).padStart(3, "0")}`, thread: new Thread(true, `ag${i}`).plain("needle task").tick(1).assistant(`k${i}`, [textBlock("needle")], usage(1, 1, 0, 1)) }));
    const s = writeClaudeSession({ main, subs });
    cleanups.push(s.cleanup);
    return s.main;
  };
  const probesOf = (n: number): Array<Record<string, unknown>> => Array.from({ length: n }, (_, i) => ({ id: `probe-${i}-with-a-rather-long-descriptive-name`, pattern: "needle" }));

  for (const n of [30, 200]) {
    it(`${n} probes over a session with many threads stay at or under 28,000 bytes on every page, and every row is reachable`, async () => {
      const file = manyThreads();
      const probes = probesOf(n);
      const seen: string[] = [];
      let offset: number | undefined = 0;
      let pages = 0;
      while (offset !== undefined) {
        const r: LookupResult = await lookup({ path: file, probes, probes_offset: offset });
        expect(bytes(r)).toBeLessThanOrEqual(28_000);
        expect(r.probe_total).toBe(n);
        expect(r.probe_summary).toEqual({ pass: n, fail: 0, not_recorded: 0 });
        for (const row of r.probes!) {
          seen.push(row.id);
          expect(row.threads.length).toBeLessThanOrEqual(5);
          expect(row.threads_more).toBe(61 - 5);
        }
        // no self-loop: the continuation is always past this call's own offset
        if (r.probes_next_offset !== undefined) expect(r.probes_next_offset).toBeGreaterThan(offset);
        offset = r.probes_next_offset;
        pages += 1;
        expect(pages).toBeLessThan(n + 1);
      }
      expect(seen).toEqual(probes.map((x) => x["id"]));
      if (n === 200) expect(pages).toBeGreaterThan(1);
    });
  }

  it("a probes_offset past the last probe is an invalid_parameter", async () => {
    const file = manyThreads();
    await expect(lookup({ path: file, probes: probesOf(2), probes_offset: 5 })).rejects.toThrow(/probes_offset 5/);
  });

  it("probes_offset without probes is an invalid_parameter", async () => {
    const file = manyThreads();
    await expect(lookup({ path: file, query: "needle", probes_offset: 0 })).rejects.toThrow(/probes_offset needs probes/);
  });

  it("a query with no match and probes gives no next_offset, so following next_offset cannot loop", async () => {
    const file = manyThreads();
    const r = await lookup({ path: file, query: "absent-word-zzz", probes: probesOf(200) });
    expect(r.total).toBe(0);
    expect(r.next_offset).toBeUndefined();
    expect(bytes(r)).toBeLessThanOrEqual(28_000);
  });

  it("matches next to probes still page forward: next_offset is past the offset of the call", async () => {
    const t = new Thread().prompt("go").tick(1);
    for (let i = 0; i < 300; i++) t.assistant(`m${i}`, [toolUse(`r${i}`, "Bash", { command: `echo needle ${"w".repeat(80)} ${i}` })], usage(1, 1, 0, 1)).tick(1).result(`r${i}`, "needle ".repeat(40)).tick(1);
    const s = writeClaudeSession({ main: t });
    cleanups.push(s.cleanup);
    let offset = 0;
    let steps = 0;
    for (;;) {
      const r = await lookup({ path: s.main, query: "needle", max_matches: 2000, offset, probes: probesOf(200) });
      expect(bytes(r)).toBeLessThanOrEqual(28_000);
      if (r.next_offset === undefined) break;
      expect(r.next_offset).toBeGreaterThan(offset);
      offset = r.next_offset;
      steps += 1;
      expect(steps).toBeLessThan(700);
    }
  });

  it("pageProbeRows always returns at least one row and continues past it", () => {
    const rows = Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, verdict: "pass", count: 1, threads: [] }) as ProbeRow);
    expect(pageProbeRows(rows, 0, 1)).toEqual({ page: [rows[0]], next: 1 });
    expect(pageProbeRows(rows, 3, 1)).toEqual({ page: [rows[3]] });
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

describe("foreign token_usage_record (FR-TRNS-0068)", () => {
  it("a record whose thread_id is another thread is copied history: not counted as a model call of this thread", async () => {
    const t = new CodexThread(idOf(1)).meta().started("a").context("a").user("a", "x").reason("a")
      .tur("a", "r1", new CodexThread(idOf(1)).usage(100, 0, 5))
      .tur("a", "r2", new CodexThread(idOf(1)).usage(900, 0, 5), { thread_id: idOf(7) })
      .complete("a");
    const r = await codexRunner()([{ thread: t }]);
    const th = threadOf(r, idOf(1));
    expect(th.modelCalls).toBe(1);
    expect(th.tokens[0]).toMatchObject({ input: 100, output: 5 });
    expect(r.state.copiedRecords).toBeGreaterThan(0);
  });
});

describe("line cap (FR-TRNS-0037, NFR-TRNS-0002)", () => {
  const cap = 100;
  it("readLines yields a line over the cap empty with its byte length, and keeps the line numbers and offsets after it", async () => {
    const f = path.join(tmp(), "a.jsonl");
    fs.writeFileSync(f, `{"a":1}\n${"x".repeat(250)}\n{"b":2}\n${"y".repeat(150)}`);
    const out = [];
    for await (const l of readLines(f, { maxLineBytes: cap })) out.push(l);
    expect(out.map((l) => [l.line, l.offset, l.text === "" ? "" : "text", l.oversize, l.complete])).toEqual([
      [1, 0, "text", undefined, true], [2, 8, "", 250, true], [3, 259, "text", undefined, true], [4, 267, "", 150, false],
    ]);
    expect(out[3]!.last).toBe(true);
  });
  it("a line exactly at the cap is kept", async () => {
    const f = path.join(tmp(), "b.jsonl");
    fs.writeFileSync(f, "z".repeat(cap) + "\n");
    const out = [];
    for await (const l of readLines(f, { maxLineBytes: cap })) out.push(l);
    expect(out[0]!.text).toHaveLength(cap);
  });
  it("readJsonl skips an oversize line with a malformed_line warning and goes on", async () => {
    const f = path.join(tmp(), "c.jsonl");
    fs.writeFileSync(f, `{"a":1}\n${"x".repeat(250)}\n{"b":2}\n`);
    const w = new WarningSink();
    const got = [];
    for await (const e of readJsonl({ index: 0, path: f, bytes: 0, thread: "t", kind: "main" } as never, w, { maxLineBytes: cap })) got.push(e.record);
    expect(got).toEqual([{ a: 1 }, { b: 2 }]);
    const m = w.list();
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ code: "malformed_line", first_ref: "2" });
    expect(m[0]!.message).toContain("250 bytes");
  });
  it("the VS Code replay skips an oversize line as malformed", async () => {
    const f = path.join(tmp(), "d.jsonl");
    fs.writeFileSync(f, `${JSON.stringify({ kind: 0, v: { requests: [] } })}\n${"x".repeat(300)}\n`);
    const w = new WarningSink();
    const r = await replay(f, w, undefined, cap);
    expect(r.state).toBeDefined();
    expect(w.list()[0]).toMatchObject({ code: "malformed_line", first_ref: "2" });
  });
});

describe("claude subagent entries that are not regular files", () => {
  it("a dangling symlink and a folder named agent-*.jsonl are skipped with a warning, not thrown", async () => {
    const t = new Thread().prompt("go").tick(1).assistant("m1", [textBlock("hi")], usage(1, 1, 0, 1));
    const s = writeClaudeSession({ main: t, subs: [{ agentId: "ok1", thread: new Thread(true, "ok1").plain("task").tick(1).assistant("k1", [textBlock("x")], usage(1, 1, 0, 1)) }] });
    cleanups.push(s.cleanup);
    const sub = path.dirname(s.subFile("ok1"));
    fs.symlinkSync(path.join(sub, "nowhere.jsonl"), path.join(sub, "agent-dangling.jsonl"));
    fs.mkdirSync(path.join(sub, "agent-folder.jsonl"));
    const o = await openSession(resolveParams({ subcommand: "extract", agent: "claude", path: s.main } as never, "extract"));
    if (o instanceof TranscriptError) throw new Error(o.detail);
    expect(o.discovered.files.map((f) => path.basename(f.path))).toEqual([`${s.sessionId}.jsonl`, "agent-ok1.jsonl"]);
    expect(o.discovered.warnings).toContainEqual(expect.objectContaining({ code: "anomaly", count: 2, message: expect.stringContaining("not a regular file") }));
  });
});

describe("FR-TRNS-0110 subagent link", () => {
  it("session.subagent_link is the table's text for each agent, also when the session has no subagent", async () => {
    const sessions = buildSessions();
    try {
      for (const s of sessions) {
        const env = (await transcriptToolDef.run({ subcommand: "extract", agent: s.agent, path: s.path, sections: ["session"] } as never)) as unknown as { ok: boolean; result: { session: { subagent_link?: string } } };
        expect(env.ok, s.label).toBe(true);
        expect(typeof env.result.session.subagent_link, s.label).toBe("string");
        expect(env.result.session.subagent_link, s.label).not.toBe("");
      }
      const claude = sessions.find((x) => x.agent === "claude")!;
      const env = (await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: claude.path, sections: ["session"] } as never)) as unknown as { result: { session: { subagent_link?: string } } };
      expect(env.result.session.subagent_link).toBe(claudeTable.subagentLink);
    } finally {
      for (const s of sessions) s.cleanup();
    }
  });
});
