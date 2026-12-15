/** unknown_type reaches copied history and lookup. FR-TRNS-0037. */
import { afterEach, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { Warning } from "../../../../src/commands/transcript/types.js";
import { type ClaudeSession, Thread, textBlock, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { claudeRunner } from "./claude-helpers.js";

const run = claudeRunner();
const open: ClaudeSession[] = [];
afterEach(() => open.splice(0).forEach((s) => s.cleanup()));
const unknown = (ws: readonly Warning[]) => ws.filter((w) => w.code === "unknown_type");

describe("unknown_type counts copied records and shows in lookup (FR-TRNS-0037)", () => {
  it("counts an unlisted type in records copied between fork threads, once per warning", async () => {
    const prefix = new Thread(true, "aa11").plain("shared task").noise("zz-new-kind").tick(1);
    const first = new Thread(true, "aa11");
    first.lines.push(...prefix.lines);
    first.sec = prefix.sec;
    first.tick(5).assistant("o1", [textBlock("own one")], usage(3, 0, 0, 4));
    const second = new Thread(true, "ab22");
    second.lines.push(...prefix.lines);
    second.sec = prefix.sec;
    second.tick(60).plain("own prompt two");
    const r = await run({ main: new Thread().prompt("go"), subs: [{ agentId: "aa11", thread: first }, { agentId: "ab22", thread: second }] });
    expect(r.state.copiedRecords).toBeGreaterThan(0);
    const w = unknown(r.warnings);
    expect(w).toHaveLength(1);
    expect(w[0]?.count).toBe(2);
    expect(w[0]?.message).toContain("zz-new-kind");
  });

  it("lookup returns one unknown_type warning with count and first ref", async () => {
    const main = new Thread().prompt("go").noise("zz-new-kind").noise("zz-new-kind").assistant("m1", [textBlock("hello")], usage(1, 0, 0, 1));
    const s = writeClaudeSession({ main });
    open.push(s);
    const r = await transcriptToolDef.run({ subcommand: "lookup", agent: "claude", path: s.main, query: "hello" } as never);
    expect(r.ok, r.error ?? "").toBe(true);
    const w = unknown((r.result as { warnings: Warning[] }).warnings);
    expect(w).toHaveLength(1);
    expect(w[0]?.count).toBe(2);
    expect(w[0]?.first_ref).toBe("main:2");
  });
});
