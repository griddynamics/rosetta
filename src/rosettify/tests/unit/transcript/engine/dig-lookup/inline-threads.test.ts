/** dig over a store whose threads share one file (Copilot CLI shape), built on the fake dialect. FR-TRNS-0092.AC6, 0030.AC1. */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Dialect, RawEntry } from "../../../../../src/commands/transcript/dialects/types.js";
import { emitDig } from "../../../../../src/commands/transcript/engine/dig-emit.js";
import { buildIndex } from "../../../../../src/commands/transcript/engine/dig-index.js";
import { parseArea } from "../../../../../src/commands/transcript/engine/area.js";
import { WarningSink } from "../../../../../src/commands/transcript/engine/warnings.js";
import { readJsonl } from "../../../../../src/commands/transcript/session/jsonl.js";
import type { AreaItem, SessionFiles } from "../../../../../src/commands/transcript/types.js";
import { FAKE_PARAMS, fakeDialect } from "../../../../fixtures/transcript/fake-dialect.js";
import { aliasOf } from "./helpers.js";

/** The fake dialect, with the owner of each record taken from its `th` field (what an inline store's `read` does). */
function inlineDialect(): Dialect {
  const base = fakeDialect();
  return {
    ...base,
    read: (f, w) => (async function* () {
      for await (const e of readJsonl(f, w)) {
        const th = (e.record as { th?: string }).th;
        yield (th !== undefined ? { ...e, thread: th } : e) as RawEntry;
      }
    })(),
  };
}

describe("0092.AC6 a range returns only entries of its own alias", () => {
  it("main:2-6 skips the subagent records on lines 3-5; the subagent alias returns exactly those", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-inline-"));
    try {
      const file = path.join(dir, "events.jsonl");
      const recs = [
        { type: "prompt", text: "go" }, { type: "prompt", text: "main two" },
        { type: "prompt", text: "sub one", th: "sub" }, { type: "prompt", text: "sub two", th: "sub" }, { type: "prompt", text: "sub three", th: "sub" },
        { type: "prompt", text: "main six" }, { type: "prompt", text: "main seven" },
      ];
      fs.writeFileSync(file, recs.map((r) => JSON.stringify(r)).join("\n") + "\n");
      const session: SessionFiles = {
        files: [{ index: 0, path: file, bytes: fs.statSync(file).size, thread: "main-id", kind: "main" }],
        threads: [{ nativeId: "main-id", files: [0] }, { nativeId: "sub", parent: "main-id", files: [0], start: "2026-01-01T00:00:00Z" }],
        heads: [null],
      };
      const run = async (area: string) => {
        const items = parseArea(area) as AreaItem[];
        const warnings = new WarningSink();
        const index = await buildIndex({ dialect: inlineDialect(), session, params: FAKE_PARAMS, items, warnings, cap: 1000 });
        if ("code" in index) throw new Error(index.detail);
        return emitDig({ dialect: inlineDialect(), params: { ...FAKE_PARAMS, budget_bytes: 100000 }, items, index, warnings, level: "truncated" });
      };
      const sub = aliasOf("sub");
      expect((await run("main:2-6")).entries.map((e) => e.ref)).toEqual(["main:2", "main:6"]);
      expect((await run(sub)).entries.map((e) => e.ref)).toEqual([`${sub}:3`, `${sub}:4`, `${sub}:5`]);
      expect((await run(`main:2-6,${sub}:4`)).entries.map((e) => e.ref)).toEqual(["main:2", "main:6", `${sub}:4`]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
