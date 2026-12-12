/** Aliases stay put when a thread appears (FR-TRNS-0041); exclude lists change per call (FR-TRNS-0031). */
import { afterAll, describe, expect, it } from "vitest";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { Thread, textBlock, thinkingBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { call } from "./helpers.js";

const cleanups: Array<() => void> = [];
afterAll(() => cleanups.forEach((c) => c()));

describe("thread aliases (FR-TRNS-0041)", () => {
  it("AC1/AC2: a subagent file added between two extracts keeps every earlier alias; each alias is s + 8 hex of the SHA-256 of the native id", async () => {
    const kid = (id: string) => new Thread(true, id).prompt("kid").tick(1).assistant(`k${id}`, [textBlock("hi")], usage(1, 1, 0, 1));
    const main = new Thread().prompt("p").tick(1).assistant("m1", [toolUse("t1", "Agent", {})], usage(1, 1, 0, 1)).tick(1).result("t1", "done");
    const s = writeClaudeSession({ main, subs: [{ agentId: "aa11", thread: kid("aa11") }] });
    cleanups.push(s.cleanup);
    const aliases = async (): Promise<Array<[string, string]>> =>
      ((await call({ subcommand: "extract", agent: "claude", path: s.main })).result?.["threads"] as Array<{ alias: string; id: string }>).map((t) => [t.id, t.alias]);
    const before = await aliases();
    const dir = path.join(path.dirname(s.main), path.basename(s.main, ".jsonl"), "subagents");
    fs.writeFileSync(path.join(dir, "agent-bb22.jsonl"), kid("bb22").text());
    const after = await aliases();
    for (const pair of before) expect(after).toContainEqual(pair);
    expect(after).toHaveLength(before.length + 1);
    for (const [id, alias] of after.filter(([id]) => id !== "main" && id.length < 10)) {
      if (alias === "main") continue;
      expect(alias, id).toBe("s" + crypto.createHash("sha256").update(id).digest("hex").slice(0, 8));
    }
  });
});

describe("exclude lists per call (FR-TRNS-0031)", () => {
  const session = () => {
    const t = new Thread().prompt("p").tick(1).assistant("m1", [thinkingBlock(), textBlock("answer")], usage(1, 1, 0, 1));
    const s = writeClaudeSession({ main: t });
    cleanups.push(s.cleanup);
    return s;
  };
  it("AC1: the signature field is left out at truncated and its omission is stated once; AC2: exclude_remove emits it for this call", async () => {
    const s = session();
    const base = { subcommand: "dig", agent: "claude", path: s.main, area: "main:2-3" };
    const def = await call(base);
    const text = JSON.stringify(def.result);
    expect(text).not.toContain('"signature"');
    const om = (def.result?.["omitted"] as Array<{ path: string; count: number }>).filter((o) => o.path.includes("signature"));
    expect(om).toHaveLength(1);
    const removed = await call({ ...base, exclude_remove: "message.content[].signature" });
    expect(JSON.stringify(removed.result)).toContain('"signature"');
    expect((removed.result?.["omitted"] as Array<{ path: string }>).some((o) => o.path.includes("signature"))).toBe(false);
    const added = await call({ ...base, exclude_add: "message.content[].text" });
    expect(JSON.stringify(added.result)).not.toContain("answer");
  });
});
