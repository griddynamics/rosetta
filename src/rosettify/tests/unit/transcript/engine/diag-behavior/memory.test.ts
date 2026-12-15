/** Heap bound over a 200k-record stream with every diagnostics collector on (NFR-TRNS-0002; bound 32 MB from SPECS). */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as v8 from "node:v8";
import * as vm from "node:vm";
import { describe, it, expect } from "vitest";
import { runEngine } from "../../../../../src/commands/transcript/engine/run.js";
import { WarningSink } from "../../../../../src/commands/transcript/engine/warnings.js";
import { FAKE_PARAMS, fakeDialect } from "../../../../fixtures/transcript/fake-dialect.js";
import type { SessionFiles } from "../../../../../src/commands/transcript/types.js";
import { diagTable } from "../diag-usage/helpers.js";

v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc") as () => void;

/** Forced collections until the live heap stops shrinking (coverage instrumentation and parallel workers leave garbage after one pass). */
async function settle(): Promise<number> {
  let last = Infinity;
  for (let i = 0; i < 12; i++) {
    gc(); gc();
    await new Promise<void>((r) => setImmediate(r));
    const now = process.memoryUsage().heapUsed;
    if (Math.abs(last - now) < 256 * 1024 && i >= 2) return now;
    last = now;
  }
  return process.memoryUsage().heapUsed;
}

const RECORDS = 200_000;
const BOUND = 32 * 1024 * 1024;

/** A prompt every 1,000 records; then call, result, usage (live and deferred), text, compaction in rotation; every record timed. */
function writeStream(file: string): void {
  const fd = fs.openSync(file, "w");
  const chunk: string[] = [];
  let n = 0;
  let sec = 0;
  const push = (o: object): void => {
    sec += 1 + (n % 97 === 0 ? 70 : 0); // some gaps over gap_seconds
    chunk.push(JSON.stringify({ ...o, ts: new Date(Date.UTC(2026, 0, 1) + sec * 1000).toISOString() }));
    n += 1;
    if (chunk.length === 5000) {
      fs.writeSync(fd, chunk.join("\n") + "\n");
      chunk.length = 0;
    }
  };
  let call = 0;
  while (n < RECORDS) {
    if (n % 1000 === 0) push({ type: "prompt", text: "p" });
    else if (n % 6 === 1) {
      call += 1;
      push({ type: "call", id: `c${call}`, tool: call % 11 === 0 ? "wait_agent" : `T${call % 5}`, kind: "read", mc: `m${call}`, x: { call: { inputKey: `in ${call % 5000}`, timeoutMs: 30000 } as never }, art: [{ kind: "file", value: `d${call % 7}/f${call % 200}.ts`, op: call % 4 === 0 ? "edit" : "read", method: "native" }, { kind: "skill", value: `s${call % 30}`, op: "read", method: "native" }] });
    } else if (n % 6 === 2) push({ type: "result", id: `c${call}`, outChars: 10 + (call % 50), ...(call % 3 === 0 ? { failed: "format", x: { result: { errorText: `err ${String.fromCharCode(97 + (call % 26), 97 + ((call / 26) | 0) % 26, 97 + ((call / 676) | 0) % 26)} at /tmp/p${call}/x` } } } : {}) });
    else if (n % 6 === 3) push({ type: "usage", key: `m${call}`, copyKey: `u${n}`, model: call % 400 === 0 ? "m2" : "m", input: 1, cache_read: 1000 - (call % 13) * 50, context: 1000 + (call % 500) * 20, deferred: call % 2 === 0 });
    else if (n % 6 === 4 && n % 12 === 4) push({ type: "fact", x: { plan: { mode: "snapshot", items: [{ text: `t${call % 40}`, status: call % 3 ? "pending" : "completed" }] }, intervention: { kind: "mid_turn_message", method: "heuristic" } } });
    else if (n % 6 === 4) push({ type: "fact", x: { assistantText: { words: 3, chars: 20, lines: 1, kind: "text" }, durations: { thinking_ms: 5 } } });
    else if (n % 6 === 5 && call % 300 === 0) push({ type: "compact", pre: 1, post: 1 });
    else push({ type: "inject", label: call % 50 === 0 ? "task-notification" : "reminder" });
  }
  if (chunk.length) fs.writeSync(fd, chunk.join("\n") + "\n");
  fs.closeSync(fd);
}

describe("memory with diagnostics A and B on (NFR-TRNS-0002)", () => {
  it("a 200k-record stream stays within the heap bound with the result kept alive", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-mem-diag-"));
    try {
      const file = path.join(dir, "main.jsonl");
      writeStream(file);
      const session: SessionFiles = {
        files: [{ index: 0, path: file, bytes: fs.statSync(file).size, thread: "main", kind: "main" }],
        threads: [{ nativeId: "main", files: [0] }], heads: [null],
      };
      const before = await settle();
      const out = await runEngine({ dialect: fakeDialect(diagTable()), session, params: FAKE_PARAMS, warnings: new WarningSink() });
      const delta = (await settle()) - before;
      const d = out.state.diag!;
      expect(out.files[0]?.lines).toBeGreaterThanOrEqual(RECORDS);
      expect(d.outputChars?.chars).toBeGreaterThan(100_000);
      expect(d.contextJumps?.total).toBeGreaterThan(1000);
      expect(d.contextJumps?.items).toHaveLength(20);
      expect(d.cache?.total).toBeGreaterThan(1000);
      expect(out.state.threads[0]?.time?.model_s).toBeGreaterThan(0);
      expect(out.state.threads[0]?.turns.length).toBe(200);
      expect(d.repetition?.repeated.total).toBeGreaterThan(100);
      expect(d.repetition?.rewritten.total).toBeGreaterThan(10);
      expect(d.signatures?.items.length).toBe(20);
      expect(d.ledger?.threads.get("main")?.created).toBeGreaterThan(10);
      expect(d.instructions?.threads.get("main")?.omitted).toBeGreaterThan(0);
      expect(d.outcome?.files.length).toBe(20);
      expect(d.interventions?.total).toBeGreaterThan(1000);
      expect(delta).toBeLessThan(BOUND);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
