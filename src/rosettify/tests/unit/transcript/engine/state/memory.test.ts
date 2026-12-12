/** Heap bound over a 200k-record stream (NFR-TRNS-0002, AN section 3.7; bound 32 MB from SPECS). */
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

v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc") as () => void;

const RECORDS = 200_000;
const BOUND = 32 * 1024 * 1024;

/** 200k lines: a prompt every 1,000 records, then call, result, usage in rotation over few distinct files and tools. */
function writeStream(file: string): void {
  const fd = fs.openSync(file, "w");
  const chunk: string[] = [];
  let n = 0;
  const push = (o: object): void => {
    chunk.push(JSON.stringify(o));
    n += 1;
    if (chunk.length === 5000) {
      fs.writeSync(fd, chunk.join("\n") + "\n");
      chunk.length = 0;
    }
  };
  let call = 0;
  while (n < RECORDS) {
    if (n % 1000 === 0) push({ type: "prompt", text: "p", ts: `2026-01-01T00:${String(Math.floor(n / 4000) % 60).padStart(2, "0")}:00Z` });
    else if (n % 4 === 1) {
      call += 1;
      push({ type: "call", id: `c${call}`, tool: `T${call % 5}`, kind: "read", mc: `m${call}`, art: [{ kind: "file", value: `f${call % 200}.ts`, op: "read", method: "native" }] });
    } else if (n % 4 === 2) push({ type: "result", id: `c${call}`, outChars: 10 });
    else push({ type: "usage", key: `m${call}`, copyKey: `u${n}`, model: "m", input: 1, output: 1 });
  }
  if (chunk.length) fs.writeSync(fd, chunk.join("\n") + "\n");
  fs.closeSync(fd);
}

describe("memory (NFR-TRNS-0002)", () => {
  it("a 200k-record stream stays within the heap bound with the result kept alive", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-mem-"));
    try {
      const file = path.join(dir, "main.jsonl");
      writeStream(file);
      const session: SessionFiles = {
        files: [{ index: 0, path: file, bytes: fs.statSync(file).size, thread: "main", kind: "main" }],
        threads: [{ nativeId: "main", files: [0] }], heads: [null],
      };
      gc(); gc();
      const before = process.memoryUsage().heapUsed;
      const out = await runEngine({ dialect: fakeDialect(), session, params: FAKE_PARAMS, warnings: new WarningSink() });
      gc(); gc();
      const delta = process.memoryUsage().heapUsed - before;
      expect(out.files[0]?.lines).toBeGreaterThanOrEqual(RECORDS);
      expect(out.state.stats?.counts.toolCalls).toBeGreaterThan(40_000);
      expect(delta).toBeLessThan(BOUND);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
