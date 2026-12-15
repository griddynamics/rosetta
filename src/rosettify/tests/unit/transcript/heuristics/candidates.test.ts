/** Regex artifact sweep: candidates with method `regex-heuristic`, counted apart from exact artifacts. FR-TRNS-0080. Content is invented test data. */
import { describe, expect, it } from "vitest";
import { sweepRecord, sweepString, type Candidate, MAX_PER_ENTRY } from "../../../../src/commands/transcript/heuristics/candidates.js";
import type { EntryFacts } from "../../../../src/commands/transcript/dialects/types.js";
import { Thread, textBlock, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { claudeRunner } from "../dialects/claude-helpers.js";
import { aggregatesOf } from "../../../../src/commands/transcript/engine/overview-agg.js";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import type { AggregateState } from "../../../../src/commands/transcript/engine/aggregates.js";

const run = claudeRunner();
const sweep = (text: string, source: Candidate["source"] = "input"): string[] => {
  const m = new Map<string, Candidate>();
  sweepString(text, source, m);
  return [...m.values()].map((c) => `${c.kind}:${c.value}`);
};
const callFact = (kind = "shell"): EntryFacts => ({ type: "x", discriminators: [], call: { tool: { raw: "T", name: "T", kind: kind as never } } });

describe("sweepString", () => {
  it("finds absolute, home, dot-relative and drive paths", () => {
    expect(sweep("cat /usr/local/a.txt ~/notes/b.md ./c/d.ts ../e.json C:\\work\\f.py")).toEqual(
      ["file:/usr/local/a.txt", "file:~/notes/b.md", "file:./c/d.ts", "file:../e.json", "file:C:\\work\\f.py"],
    );
  });
  it("finds relative paths with a slash and an extension, and known file names", () => {
    expect(sweep("see src/app/main.ts and skills/x/SKILL.md plus package.json")).toEqual(
      ["file:src/app/main.ts", "file:skills/x/SKILL.md", "file:package.json"],
    );
  });
  it("finds URLs of http, https, file and git@ forms and keeps them out of the path list", () => {
    expect(sweep("curl https://example.test/a/b.html, file:///tmp/x.log git@example.test:org/repo.git")).toEqual(
      ["url:https://example.test/a/b.html", "url:file:///tmp/x.log", "url:git@example.test:org/repo.git"],
    );
  });
  it("leaves out unresolved shell variables, slash commands, mime types and words with a slash", () => {
    expect(sweep("$HOME/a.txt ${DIR}/b.txt /clear text/plain and/or 12/08")).toEqual([]);
  });
  it("trims trailing punctuation", () => {
    expect(sweep("open /var/log/app.log.")).toEqual(["file:/var/log/app.log"]);
  });
  it("dedupes inside one string and keeps the source apart", () => {
    const m = new Map<string, Candidate>();
    sweepString("/a/b.c /a/b.c", "input", m);
    sweepString("/a/b.c", "output", m);
    expect([...m.values()].map((c) => c.source)).toEqual(["input", "output"]);
  });
  it("caps the candidates of one entry", () => {
    const text = Array.from({ length: MAX_PER_ENTRY + 20 }, (_, i) => `/p/f${i}.txt`).join(" ");
    expect(sweep(text)).toHaveLength(MAX_PER_ENTRY);
  });
});

describe("sweepRecord", () => {
  it("returns nothing for an entry with no tool call and no tool result", () => {
    expect(sweepRecord({ text: "/a/b.txt" }, [{ type: "x", discriminators: [] }])).toEqual([]);
  });
  it("marks strings under input-like keys as input and the rest of a result entry as output", () => {
    const rec = { input: { script: "python3 - <<EOF\nopen('/tmp/w/a.txt')\nEOF" }, content: "wrote /tmp/w/b.txt" };
    const out = sweepRecord(rec, [callFact(), { type: "x", discriminators: [], result: {} }]);
    expect(out.map((c) => `${c.source}:${c.value}`)).toEqual(["input:/tmp/w/a.txt", "output:/tmp/w/b.txt"]);
  });
  it("skips strings outside input keys of a call-only entry (assistant prose)", () => {
    expect(sweepRecord({ text: "talk about /a/b.txt" }, [callFact()])).toEqual([]);
  });
  it("never sweeps record envelope strings (cwd, ids) of a result entry: only strings under result-like keys are output", () => {
    const rec = { cwd: "/work/repo", gitBranch: "feat/x.y", message: { content: [{ type: "tool_result", content: "made /work/repo/a.ts" }] }, toolUseResult: { stdout: "and /work/repo/b.ts" } };
    const out = sweepRecord(rec, [{ type: "x", discriminators: [], result: {} }]);
    expect(out.map((c) => c.value)).toEqual(["/work/repo/a.ts", "/work/repo/b.ts"]);
  });
  it("drops device files and interpreter launchers, and skips encoded binary (base64, data URIs)", () => {
    expect(sweep("cmd > /dev/null 2>&1; #!/usr/bin/env node; cat /etc/hosts")).toEqual(["file:/etc/hosts"]);
    const b64 = `${"QUJD/+".repeat(80)}==`;
    expect(sweep(b64, "output")).toEqual([]);
    expect(sweep(`data:image/png;base64,${b64}`, "output")).toEqual([]);
    expect(sweep(`short /a/b.txt ${"QUJD".repeat(10)}`, "output")).toEqual(["file:/a/b.txt"]);
  });
  it("records the query of a search tool as a query candidate", () => {
    const out = sweepRecord({ input: { query: "how to x" } }, [callFact("websearch")]);
    expect(out).toEqual([{ kind: "query", value: "how to x", source: "input" }]);
  });
});

describe("tracking caps", () => {
  it("counts candidates past the thread cap in candidatesUntracked and keeps the session list", async () => {
    const { Aggregator, MAX_THREAD_CANDIDATES } = await import("../../../../src/commands/transcript/engine/aggregates.js");
    const a = new Aggregator(3);
    const list = Array.from({ length: MAX_THREAD_CANDIDATES + 7 }, (_, i): Candidate => ({ kind: "file", value: `/p/f${i}.txt`, source: "input" }));
    a.candidates("t1", "1", list);
    const st = a.state();
    expect(st.threads.get("t1")!.candidates.size).toBe(MAX_THREAD_CANDIDATES);
    expect(st.threads.get("t1")!.candidatesUntracked).toBe(7);
    expect(st.session.candidates.size).toBe(MAX_THREAD_CANDIDATES + 7);
    expect(st.session.candidatesUntracked).toBe(0);
  });
  it("counts each distinct candidate past the cap once, however often it repeats", async () => {
    const { Aggregator, MAX_THREAD_CANDIDATES } = await import("../../../../src/commands/transcript/engine/aggregates.js");
    const a = new Aggregator(3);
    const list = Array.from({ length: MAX_THREAD_CANDIDATES + 3 }, (_, i): Candidate => ({ kind: "file", value: `/p/f${i}.txt`, source: "input" }));
    for (let e = 0; e < 5; e++) a.candidates("t1", String(e), list);
    expect(a.state().threads.get("t1")!.candidatesUntracked).toBe(3);
  });
});

describe("through the engine", () => {
  it("lists candidates apart from exact artifacts, with refs, per scope; stats and method facet show them", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("t1", "Bash", { command: "node -e \"require('fs').readFileSync('/tmp/q/a.js')\" https://example.test/x" })], usage(1, 0, 0, 1)).tick(1)
      .result("t1", "see /tmp/q/out.log", {}).tick(1)
      .assistant("m2", [textBlock("prose /tmp/q/ignored.txt")], usage(1, 0, 0, 1));
    const r = await run({ main });
    const st = r.state.aggregates as AggregateState;
    const params = resolveParams({ subcommand: "extract", agent: "claude" }, "extract");
    const agg = aggregatesOf(st.session, { alias: (id) => id, table: claudeTable, params, hooksRecorded: true });
    const vals = (agg.candidates ?? []).map((c) => `${c.source}:${c.kind}:${c.value}:${c.method}:${c.count}`);
    expect(vals).toContain("input:file:/tmp/q/a.js:regex-heuristic:1");
    expect(vals).toContain("input:url:https://example.test/x:regex-heuristic:1");
    expect(vals).toContain("output:file:/tmp/q/out.log:regex-heuristic:1");
    expect(vals.join()).not.toContain("ignored");
    expect(agg.candidates![0]!.refs!.length).toBeGreaterThan(0);
    // the exact file list holds no regex-heuristic method
    expect(agg.files.flatMap((f) => f.methods)).not.toContain("regex-heuristic");
    expect(r.state.stats?.counts.candidates).toBeGreaterThanOrEqual(3);
    expect(r.state.stats?.facets.method.get("regex-heuristic")).toBeGreaterThanOrEqual(3);
  });
});
