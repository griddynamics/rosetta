/** extract with an area: a whole-thread item keeps the whole-thread row fields, a range leaves them out. FR-TRNS-0072. */
import { afterEach, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../src/commands/transcript/output-types.js";
import { type ClaudeSession, Thread, textBlock, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";

const open: ClaudeSession[] = [];
afterEach(() => open.splice(0).forEach((s) => s.cleanup()));

const WHOLE = ["time", "output_chars", "cache_read_share", "last_text"] as const;

async function extract(area?: string): Promise<ExtractResult> {
  if (open.length === 0) {
    const main = new Thread().prompt("go").tick(1).assistant("m1", [textBlock("final text")], usage(10, 100, 5, 20));
    open.push(writeClaudeSession({ main }));
  }
  const r = await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: open[0]!.main, ...(area ? { area } : {}) } as never);
  expect(r.ok, r.error ?? "").toBe(true);
  return r.result as ExtractResult;
}

describe("whole-thread fields under an area (FR-TRNS-0072)", () => {
  it("an area naming the whole thread keeps time, cache_read_share and last_text and adds no range warning", async () => {
    const none = (await extract()).threads![0]!;
    const r = await extract("main");
    const row = r.threads![0]!;
    for (const f of WHOLE) expect(row[f], f).toEqual(none[f]);
    expect(row.last_text).toBeDefined();
    expect(r.warnings.some((w) => w.code === "anomaly" && /area/.test(w.message))).toBe(false);
  });
  it("an area naming a range leaves them out and warns once", async () => {
    const r = await extract("main:1-2");
    const row = r.threads![0]!;
    for (const f of WHOLE) expect(row[f], f).toBeUndefined();
    expect(r.warnings.filter((w) => w.code === "anomaly" && /area/.test(w.message))).toHaveLength(1);
  });
});
