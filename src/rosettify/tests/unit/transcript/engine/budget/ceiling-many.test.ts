/** Output ceiling on a session with 600 subagent threads: every section call and the whole extract stay at or under 28,000 bytes. FR-TRNS-0100. Synthetic data. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession, type ClaudeSession } from "../../../../fixtures/transcript/claude.js";

let s: ClaudeSession;
let small: ClaudeSession;
/** A main thread that spawns `n` subagents, each reading its own file. */
function many(n: number): ClaudeSession {
  const main = new Thread().prompt("go").tick(1);
  const kids: Array<{ agentId: string; thread: Thread }> = [];
  for (let j = 0; j < n; j++) {
    const id = `c${String(j).padStart(4, "0")}`;
    main.assistant(`s${j}`, [toolUse(`t${j}`, "Agent", { subagent_type: "reviewer", prompt: "check" })], usage(1, 1, 0, 1)).tick(1)
      .result(`t${j}`, "started", { toolUseResult: { agentId: id } }).tick(70);
    kids.push({ agentId: id, thread: new Thread(true, id).plain("task").tick(1).assistant(`k${j}`, [toolUse(`r${j}`, "Read", { file_path: `/w/f${j}.ts` })], usage(1, 2, 3, 4)).tick(80).result(`r${j}`, "ok").tick(1).assistant(`e${j}`, [textBlock("done")], usage(1, 2, 3, 4)) });
  }
  return writeClaudeSession({ main, subs: kids });
}
beforeAll(() => {
  s = many(600);
  small = many(150);
});
afterAll(() => {
  s.cleanup();
  small.cleanup();
});

const run = async (input: Record<string, unknown>, on: ClaudeSession = s): Promise<ExtractResult> =>
  ((await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: on.main, ...input } as never)) as unknown as { result: ExtractResult }).result;
const bytes = (r: unknown): number => Buffer.byteLength(JSON.stringify(r));

describe("600 threads under the output ceiling", () => {
  it("each section alone and the whole extract are at or under 28,000 bytes", async () => {
    for (const sections of [undefined, "threads", "diagnostics", "aggregates", "turns", "gaps", "stats,facets,warnings", "session"]) {
      const r = await run(sections ? { sections, top_n: 200 } : {});
      expect(bytes(r), String(sections)).toBeLessThanOrEqual(28_000);
    }
  }, 60_000);
});

/** The input of the call a cut entry names, on top of the options every page call keeps. */
const inputOf = (c: Record<string, unknown>, keep: Record<string, unknown>): Record<string, unknown> => {
  const { subcommand: _s, ...rest } = c;
  return { ...keep, ...rest };
};
const key = (x: Record<string, unknown>): string => JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]]));

describe("FR-TRNS-0100: page calls reach every item", () => {
  it("following every cut call from the default extract on 150 threads: each output fits, no call names itself, every thread row, file and spawn row is reached", async () => {
    const seen = new Set<string>();
    const queue: Array<Record<string, unknown>> = [{}];
    const aliases = new Set<string>();
    const files = new Set<string>();
    const spawns = new Set<string>();
    let calls = 0;
    while (queue.length > 0 && calls < 600) {
      const input = queue.shift()!;
      if (seen.has(key(input))) continue;
      seen.add(key(input));
      const r = await run(input, small);
      calls++;
      expect(bytes(r), key(input)).toBeLessThanOrEqual(28_000);
      for (const t of r.threads ?? []) aliases.add(t.alias);
      for (const f of r.aggregates?.session.files ?? []) files.add(f.path);
      for (const row of r.diagnostics?.spawn_rows ?? []) spawns.add(row.ref);
      for (const c of r.cut ?? []) {
        const next = inputOf(c.call as unknown as Record<string, unknown>, {});
        expect(key(next), `${key(input)} names itself`).not.toBe(key(input));
        queue.push(next);
      }
    }
    expect(queue.length, "the walk ends").toBe(0);
    expect(calls).toBeGreaterThan(5);
    expect([...seen].some((k) => k.includes('"offset"')), "a page call by offset was named").toBe(true);
    expect(aliases.size).toBe(151);
    expect(files.size).toBe(150);
    expect(spawns.size, "every spawn row").toBe(150);
  }, 300_000);
});

describe("FR-TRNS-0100: page mode", () => {
  it("an offset shows top_n items per list from it and names the next page until the last item", async () => {
    const got: string[] = [];
    let input: Record<string, unknown> | undefined = { sections: "aggregates", top_n: 40, offset: 0 };
    let pages = 0;
    while (input) {
      const r = await run(input, small);
      pages++;
      expect(r.aggregates!.offset).toBe(input["offset"]);
      expect(r.aggregates!.session.files.length).toBeLessThanOrEqual(40);
      got.push(...r.aggregates!.session.files.map((f) => f.path));
      const next = (r.cut ?? []).find((c) => c.call.area === undefined && c.call.offset === (input!["offset"] as number) + 40);
      input = next ? inputOf(next.call as unknown as Record<string, unknown>, {}) : undefined;
    }
    expect(pages).toBe(4);
    expect(new Set(got).size).toBe(150);
    expect(got).toHaveLength(150);
  });
});

describe("FR-TRNS-0100: one thread pages by position range", () => {
  let one: ClaudeSession;
  beforeAll(() => {
    const t = new Thread();
    for (let i = 0; i < 120; i++) t.prompt(`ask ${i}`).tick(1).assistant(`a${i}`, [textBlock(`answer ${i}`)], usage(1, 1, 0, 1)).tick(90);
    one = writeClaudeSession({ main: t });
  });
  afterAll(() => one.cleanup());

  it("turn rows and gaps of one thread over a 6,000-byte budget: the page calls (same budget) reach all 120 turns and every gap, never naming themselves", async () => {
    for (const section of ["turns", "gaps"]) {
      const keep = { budget_bytes: 6000 };
      const queue: Array<Record<string, unknown>> = [{ sections: section, area: "main", ...keep }];
      const seen = new Set<string>();
      const got = new Set<string>();
      let calls = 0;
      while (queue.length > 0 && calls < 200) {
        const input = queue.shift()!;
        if (seen.has(key(input))) continue;
        seen.add(key(input));
        const r = await run(input, one);
        calls++;
        expect(bytes(r)).toBeLessThanOrEqual(6000);
        for (const row of r.turns?.["main"] ?? []) got.add(row.refs.split("-")[0]!);
        for (const g of r.gaps?.["main"] ?? []) got.add(JSON.stringify(g));
        for (const c of r.cut ?? []) {
          const next = inputOf(c.call as unknown as Record<string, unknown>, keep);
          expect(key(next), `${key(input)} names itself`).not.toBe(key(input));
          if (c.call.subcommand === "extract") queue.push(next);
        }
      }
      expect(queue.length, section).toBe(0);
      if (section === "turns") expect(got.size).toBe(120);
      else expect(got.size).toBe(119);
    }
  }, 60_000);
});
