/** lookup on synthetic sessions and the search set. FR-TRNS-0095, 0096, 0051; dig on Codex positions (0092.AC5). */
import { describe, it, expect } from "vitest";
import type { LookupResult } from "../../../../../src/commands/transcript/output-types.js";
import { Thread, aliasOf, dig, lookup, mainWithCalls, session, textBlock, toolUse, usage } from "./helpers.js";
import { emptyTable } from "../../../../../src/commands/transcript/dialects/types.js";
import { makeSearcher, snippetOf } from "../../../../../src/commands/transcript/engine/search.js";
import { CodexThread, idOf, writeCodexStore } from "../../../../fixtures/transcript/codex.js";

const P = { large_words: 100, large_chars: 1000, truncate_words: 100, exclude_add: [] as string[], exclude_remove: [] as string[] };
const refsOf = (r: { matches: Array<{ ref: string }> } | undefined): string[] => (r?.matches ?? []).map((m) => m.ref);

describe("0095 search inside one session", () => {
  function two() {
    const kid = new Thread(true, "aa11").plain("kid task").tick(1).assistant("k1", [textBlock("the needle is here")], usage(1, 0, 0, 1));
    const main = new Thread().prompt("find the Needle please").tick(1).assistant("m1", [textBlock("none")], usage(1, 0, 0, 1));
    return session({ main, subs: [{ agentId: "aa11", thread: kid }] });
  }
  it("AC1: returns both refs, case-insensitive text", async () => {
    const s = two();
    const r = await lookup({ agent: "claude", path: s.main, query: "needle" });
    expect(r.ok).toBe(true);
    expect(refsOf(r.result).sort()).toEqual(["main:1", `${aliasOf("aa11")}:2`].sort());
    expect(r.result?.total).toBe(2);
    expect(r.result?.matches[0]).toMatchObject({ type: "user", path: "message.content" });
    expect(r.result!.matches[0]!.snippet).toContain("Needle");
  });
  it("AC2: a query that is not in this session gives zero matches", async () => {
    const s = two();
    const r = await lookup({ agent: "claude", path: s.main, query: "absent-term-xyz" });
    expect(r.result).toMatchObject({ total: 0, matches: [] });
  });
});

describe("0096 matching", () => {
  it("AC1: total counts every matching entry, matches stop at max_matches (50 by default)", async () => {
    const s = session({ main: mainWithCalls(70, (i) => `hit ${i}`) });
    const r = await lookup({ agent: "claude", path: s.main, query: "echo" });
    expect(r.result?.total).toBe(70);
    expect(r.result?.matches).toHaveLength(50);
    const few = await lookup({ agent: "claude", path: s.main, query: "echo", max_matches: 5 });
    expect(few.result?.matches).toHaveLength(5);
    expect(few.result?.total).toBe(70);
  });
  it("FR-TRNS-0100: offset skips matches and next_offset reaches every match past max_matches", async () => {
    const s = session({ main: mainWithCalls(70, (i) => `hit ${i}`) });
    const seen: string[] = [];
    let offset: number | undefined = 0;
    let calls = 0;
    while (offset !== undefined) {
      const r: LookupResult = (await lookup({ agent: "claude", path: s.main, query: "echo", max_matches: 20, offset })).result!;
      expect(r.total).toBe(70);
      seen.push(...r.matches.map((m) => m.ref), ...(r.more_refs ?? []));
      offset = r.next_offset;
      calls++;
    }
    expect(calls).toBe(4);
    expect(new Set(seen).size).toBe(70);
    const all = (await lookup({ agent: "claude", path: s.main, query: "echo", max_matches: 100 })).result!;
    expect(seen).toEqual(all.matches.map((m) => m.ref));
    expect(all.next_offset).toBeUndefined();
  });
  it("FR-TRNS-0100: offset must be a non-negative integer", async () => {
    const s = session({ main: mainWithCalls(2) });
    const bad = await lookup({ agent: "claude", path: s.main, query: "echo", offset: -1 });
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/non-negative integer/);
  });
  it("AC2: an area limits the search to its threads; kind limits to a record type", async () => {
    const kid = new Thread(true, "aa11").plain("git push now").tick(1).assistant("k1", [textBlock("git push done")], usage(1, 0, 0, 1));
    const s = session({ main: new Thread().prompt("git push").tick(1).assistant("m", [textBlock("git push")], usage(1, 0, 0, 1)), subs: [{ agentId: "aa11", thread: kid }] });
    const a = aliasOf("aa11");
    const r = await lookup({ agent: "claude", path: s.main, query: "git push", area: a });
    expect(refsOf(r.result).sort()).toEqual([`${a}:1`, `${a}:2`]);
    const k = await lookup({ agent: "claude", path: s.main, query: "git push", kind: "assistant" });
    expect(refsOf(k.result).sort()).toEqual(["main:2", `${a}:2`].sort());
    const none = await lookup({ agent: "claude", path: s.main, query: "git push", area: "main:99" });
    expect(none.result?.missing).toEqual(["main:99"]);
  });
  it("AC3: an invalid regex is invalid_regex; a valid one matches (case-sensitive)", async () => {
    const s = session({ main: mainWithCalls(2) });
    expect((await lookup({ agent: "claude", path: s.main, query: "(", regex: true })).error).toContain("invalid_regex");
    expect((await lookup({ agent: "claude", path: s.main, query: "echo [01]", regex: true })).result?.total).toBe(2);
    expect((await lookup({ agent: "claude", path: s.main, query: "ECHO [01]", regex: true })).result?.total).toBe(0);
    expect((await lookup({ agent: "claude", path: s.main, query: "a.b" })).result?.total).toBe(0);
  });
  it("a missing query is rejected", async () => {
    const s = session({ main: mainWithCalls(1) });
    expect((await lookup({ agent: "claude", path: s.main })).error).toContain("missing_query");
  });
  it("excluded fields are not searched; instruction text is, though the truncated list omits it", async () => {
    const t = new Thread().prompt("go").tick(1)
      .attach("x", { systemPrompt: ["bootstrap-marker-one"], tools: "tool-marker", content: "skill-marker-two", plain: "plain-marker" });
    const s = session({ main: t });
    const q = async (query: string) => (await lookup({ agent: "claude", path: s.main, query })).result!;
    expect((await q("bootstrap-marker-one")).matches[0]).toMatchObject({ ref: "main:2", path: "attachment.systemPrompt[]" });
    expect((await q("skill-marker-two")).total).toBe(1);
    expect((await q("plain-marker")).total).toBe(1);
    expect((await q("tool-marker")).total).toBe(0);
    const added = await lookup({ agent: "claude", path: s.main, query: "plain-marker", exclude_add: ["attachment.plain"] });
    expect(added.result?.total).toBe(0);
  });
  it("AC4: Codex base instructions text is found though excluded at truncated", async () => {
    const t = new CodexThread(idOf(1), { sessionId: idOf(1) });
    t.meta({ extra_other: "x" }).tick().started("t1").context("t1").user("t1", "hello").complete("t1");
    const store = writeCodexStore([{ thread: t }]);
    try {
      const r = await lookup({ agent: "codex", path: store.paths[0], query: "base words" });
      expect(r.error).toBeNull();
      expect(r.result?.matches[0]).toMatchObject({ type: "session_meta", path: "payload.base_instructions.text" });
      const d = await dig({ agent: "codex", path: store.paths[0], area: "main:0" });
      expect(JSON.stringify(d.result?.entries[0]?.record)).not.toContain("base words");
    } finally { store.cleanup(); }
  });
});

describe("search set (fake table)", () => {
  const table = () => {
    const t = emptyTable();
    t.exclude.truncated = ["payload.base_instructions", "payload.noise"];
    t.opaquePaths = ["payload.blob"];
    t.instructionPaths = ["payload.base_instructions.text"];
    return t;
  };
  const rec = { payload: { base_instructions: { text: "sys marker", other: "sys other" }, noise: "noise marker", blob: "blob marker", note: "kept marker" } };
  const find = (q: string) => makeSearcher(q, false, table(), P).first(rec);
  it("0096: instruction text searched under an excluded parent; sibling text under it and other excluded values are not", () => {
    expect(find("sys marker")).toMatchObject({ path: "payload.base_instructions.text" });
    expect(find("sys other")).toBeUndefined();
    expect(find("noise marker")).toBeUndefined();
    expect(find("blob marker")).toBeUndefined();
    expect(find("kept marker")).toMatchObject({ path: "payload.note" });
  });
  it("opaque strings (base64) are skipped", () => {
    const s = makeSearcher("QUJD", false, table(), P);
    expect(s.first({ x: "A".repeat(300) + "QUJD" })).toBeUndefined();
  });
  it("snippets hold at most truncate_words words around the match", () => {
    const text = Array.from({ length: 300 }, (_, i) => `w${i}`).join(" ");
    const sn = snippetOf(text, text.indexOf("w150"), 4, 9);
    expect(sn.replace(/…/g, "").trim().split(/\s+/)).toHaveLength(9);
    expect(sn).toContain("w150");
    expect(sn.startsWith("… ") && sn.endsWith(" …")).toBe(true);
    expect(snippetOf("short text here", 6, 4, 50)).toBe("short text here");
  });
});

describe("0051 copied entries match once, under the owner ref", () => {
  function forks() {
    const prefix = new Thread(true, "aa11").plain("shared marker task").tick(1);
    const first = new Thread(true, "aa11"); first.lines.push(...prefix.lines);
    const second = new Thread(true, "ab22"); second.lines.push(...prefix.lines);
    second.tick(60).plain("own two");
    return session({ main: new Thread().prompt("go"), subs: [{ agentId: "aa11", thread: first }, { agentId: "ab22", thread: second }] });
  }
  it("no area: the copy is skipped (the owner matches itself)", async () => {
    const s = forks();
    const r = await lookup({ agent: "claude", path: s.main, query: "shared marker" });
    expect(refsOf(r.result)).toEqual([`${aliasOf("aa11")}:1`]);
    expect(r.result?.total).toBe(1);
  });
  it("area on the copy's thread: reported under the owner ref", async () => {
    const s = forks();
    const r = await lookup({ agent: "claude", path: s.main, query: "shared marker", area: aliasOf("ab22") });
    expect(refsOf(r.result)).toEqual([`${aliasOf("aa11")}:1`]);
  });
  it("area on both: once", async () => {
    const s = forks();
    const r = await lookup({ agent: "claude", path: s.main, query: "shared marker", area: `${aliasOf("aa11")},${aliasOf("ab22")}` });
    expect(r.result?.total).toBe(1);
  });
});

describe("0051 Codex fork children (lookup)", () => {
  const u = (n: number) => ({ input_tokens: n, cached_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0, total_tokens: n + 1 });
  function ownerless() {
    const root = new CodexThread(idOf(1)).meta().tick().raw("world_state", { note: "ownerless-marker" }).started("p1").context("p1").user("p1", "go").complete("p1");
    const kid = new CodexThread(idOf(2), { parent: idOf(1), forkedFrom: idOf(1), sessionId: idOf(1), startOrdinal: 999 });
    kid.meta().raw("event_msg", { type: "token_count", info: { total_token_usage: { total_tokens: 9 }, last_token_usage: u(9) } }).raw("world_state", { note: "ownerless-marker" });
    kid.tick(5).started("c1").context("c1").user("c1", "own words").complete("c1");
    return writeCodexStore([{ thread: root }, { thread: kid }]);
  }
  it("a copy with no nameable owner is skipped when there is no area, so it counts once", async () => {
    const store = ownerless();
    try {
      const r = await lookup({ agent: "codex", path: store.paths[0], query: "ownerless-marker" });
      expect(r.error).toBeNull();
      expect(r.result?.total).toBe(1);
      expect(refsOf(r.result)).toEqual(["main:1"]);
      const inKid = await lookup({ agent: "codex", path: store.paths[0], query: "ownerless-marker", area: aliasOf(idOf(2)) });
      expect(inKid.result?.total).toBe(1);
    } finally { store.cleanup(); }
  });
  it("a fork child's copied turn is reported once, under the parent's ref", async () => {
    const root = new CodexThread(idOf(1)).meta().started("p1").context("p1").user("p1", "shared-prompt-words").complete("p1");
    const kid = new CodexThread(idOf(2), { parent: idOf(1), forkedFrom: idOf(1), sessionId: idOf(1), startOrdinal: 8, nickname: "kid" });
    kid.meta().meta({ id: idOf(1) }).started("p1").context("p1").user("p1", "shared-prompt-words");
    kid.raw("response_item", { type: "message", role: "developer", content: [{ type: "input_text", text: "<x>" }] });
    kid.worldState({});
    kid.raw("event_msg", { type: "thread_settings_applied" }).started("c1").context("c1").user("c1", "own words").complete("c1");
    const store = writeCodexStore([{ thread: root }, { thread: kid }]);
    try {
      const all = await lookup({ agent: "codex", path: store.paths[0], query: "shared-prompt-words" });
      const only = await lookup({ agent: "codex", path: store.paths[0], query: "shared-prompt-words", area: aliasOf(idOf(2)) });
      expect(all.result!.total).toBeGreaterThan(0);
      expect(only.result!.total).toBe(all.result!.total);
      expect(refsOf(only.result).every((r) => r.startsWith("main:"))).toBe(true);
    } finally { store.cleanup(); }
  });
});

describe("Codex positions in dig (0092.AC5)", () => {
  it("main:f1l1-3 returns the record without ordinal and ordinals 0 to 3", async () => {
    const t = new CodexThread(idOf(1), { sessionId: idOf(1) });
    t.o.ordinals = false;
    t.meta();
    t.o.ordinals = true;
    t.tick().started("t1").context("t1").user("t1", "hello there").call("t1", "c1", "exec_command", { cmd: "ls" }).output("t1", "c1", "ok").complete("t1");
    const store = writeCodexStore([{ thread: t }]);
    try {
      const r = await dig({ agent: "codex", path: store.paths[0], area: "main:f1l1-3" });
      expect(r.error).toBeNull();
      expect(r.result!.entries.map((e) => e.ref)).toEqual(["main:f1l1", "main:0", "main:1", "main:2", "main:3"]);
      const rev = await dig({ agent: "codex", path: store.paths[0], area: "main:3-f1l1" });
      expect(rev.error).toContain("invalid_area");
      const missing = await dig({ agent: "codex", path: store.paths[0], area: "main:f1l1-99" });
      expect(missing.result!.missing).toEqual(["main:99"]);
      expect(missing.result!.entries.length).toBeGreaterThan(5);
    } finally { store.cleanup(); }
  });
});
