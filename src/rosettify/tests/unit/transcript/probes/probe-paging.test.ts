/** Lookup probe rows are paged under the output ceiling (FR-TRNS-0100). Content is invented test data. */
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { pageProbeRows } from "../../../../src/commands/transcript/lookup.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { LookupResult, ProbeRow } from "../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";

const cleanups: Array<() => void> = [];
const bytes = (r: unknown): number => Buffer.byteLength(JSON.stringify(r));
async function lookup(input: Record<string, unknown>): Promise<LookupResult> {
  const env = (await transcriptToolDef.run({ subcommand: "lookup", agent: "claude", ...input } as never)) as unknown as { ok: boolean; result: LookupResult; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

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
