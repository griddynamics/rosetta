/** dig marks a heuristic copy decision. FR-TRNS-0051. */
import { afterEach, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { DigResult, ExtractResult } from "../../../../src/commands/transcript/output-types.js";
import { CodexThread, type CodexStore, idOf, writeCodexStore } from "../../../fixtures/transcript/codex.js";

const A = idOf(1);
const stores: CodexStore[] = [];
afterEach(() => stores.splice(0).forEach((s) => s.cleanup()));
const u = (input: number, cached = 0, output = 0) => new CodexThread("x").usage(input, cached, output);

describe("copy method in dig (FR-TRNS-0051)", () => {
  it("a copy found by the creation-time burst heuristic is marked copied_unowned and copied_heuristic; own records carry neither", async () => {
    const root = new CodexThread(A).meta().started("p1").context("p1").user("p1", "go").reason("p1").tur("p1", "rp", u(500)).complete("p1");
    const kid = new CodexThread(idOf(2), { parent: A, forkedFrom: A, sessionId: A, startOrdinal: 999 });
    kid.meta().raw("event_msg", { type: "token_count", info: { total_token_usage: { total_tokens: 9 }, last_token_usage: u(9) } }).worldState({});
    kid.tick(5).started("c1").context("c1").reason("c1").tur("c1", "rc", u(40)).complete("c1");
    const store = writeCodexStore([{ thread: root }, { thread: kid }]);
    stores.push(store);
    const ex = (await transcriptToolDef.run({ subcommand: "extract", agent: "codex", path: store.paths[0], sections: ["threads"] } as never)).result as ExtractResult;
    const alias = ex.threads!.find((t) => t.id === idOf(2))!.alias;
    const r = await transcriptToolDef.run({ subcommand: "dig", agent: "codex", path: store.paths[0], area: alias } as never);
    expect(r.ok, r.error ?? "").toBe(true);
    const entries = (r.result as DigResult).entries;
    const copies = entries.filter((e) => e.copied_unowned);
    expect(copies.length).toBeGreaterThan(0);
    expect(copies.every((e) => e.copied_heuristic === true)).toBe(true);
    expect(entries.filter((e) => !e.copied_unowned).every((e) => e.copied_heuristic === undefined)).toBe(true);
  });
});
