/**
 * File scopes (FR-TRNS-0102): native-only, format, patch and shell counts next to the all-method totals; scoped lists in
 * aggregates; cross-thread reads over native reads only (FR-TRNS-0085); rewrites without shell create, directory tokens or
 * a result repeating its call (FR-TRNS-0078); URL hosts by source. Content is invented test data.
 */
import { describe, expect, it } from "vitest";
import { Aggregator, groupOf, scopeOf, type AggregateState } from "../../../../../src/commands/transcript/engine/aggregates.js";
import { fileScopesOf } from "../../../../../src/commands/transcript/engine/file-scopes.js";
import { aggregatesOf } from "../../../../../src/commands/transcript/engine/overview-agg.js";
import { resolveParams } from "../../../../../src/commands/transcript/params.js";
import { shellArtifacts } from "../../../../../src/commands/transcript/heuristics/shell.js";
import type { Artifact } from "../../../../../src/commands/transcript/types.js";
import type { EntryFacts } from "../../../../../src/commands/transcript/dialects/types.js";
import { VIA, art, diagTable, prompt, runDiag } from "../diag-behavior/helpers.js";

const A = (op: Artifact["op"], value: string, method: Artifact["method"] = "native", n?: number): Artifact =>
  ({ kind: "file", value, op, method, ...(n !== undefined ? { n } : {}), ...(method === "shell-heuristic" && op && VIA[op] ? { via: VIA[op] } : {}) });
const callFact = (raw: string, artifacts: Artifact[], id?: string): EntryFacts =>
  ({ type: "x", discriminators: [], call: { tool: { raw, name: raw, kind: "other" }, ...(id ? { id } : {}) }, artifacts });

describe("scopeOf and groupOf", () => {
  it("scope is the method, and a format artifact of a named native tool counts as native", () => {
    expect(scopeOf(A("read", "a"), "Read", undefined)).toBe("native");
    expect(scopeOf(A("read", "a", "shell-heuristic"), "Bash", undefined)).toBe("shell");
    expect(scopeOf(A("read", "a", "format"), "CommandExecution", ["CommandExecution"])).toBe("native");
    expect(scopeOf(A("read", "a.png", "format"), "ImageView", ["CommandExecution"])).toBe("format");
    expect(scopeOf(A("create", "a", "patch"), "apply_patch", undefined)).toBe("patch");
  });
  it("shell create (mkdir, touch, cp, mv) and directory tokens are no written file; append is", () => {
    expect(groupOf("create", "shell", "out.txt")).toBeUndefined();
    expect(groupOf("create", "native", "out.txt")).toBe("written");
    expect(groupOf("write", "shell", ".")).toBeUndefined();
    expect(groupOf("edit", "shell", "dir/")).toBeUndefined();
    expect(groupOf("append", "shell", "log.md")).toBe("written");
    expect(groupOf("delete", "native", "x")).toBe("deleted");
    expect(groupOf("list", "native", "x")).toBeUndefined();
  });
});

describe("Aggregator scoped files and fileScopesOf", () => {
  function scenario(): AggregateState {
    const a = new Aggregator(5, ["CommandExecution"]);
    // main: two native reads of a.md (one call lists it twice), a shell read, a shell write, a native write
    a.fact("main", "1", callFact("CommandExecution", [A("read", "a.md", "format", 2)]));
    a.fact("main", "2", callFact("Read", [A("read", "b.md")]));
    a.fact("main", "3", callFact("Bash", [A("read", "c.md", "shell-heuristic"), A("write", "out.txt", "shell-heuristic"), A("create", "newdir", "shell-heuristic")]));
    a.fact("main", "4", callFact("Write", [A("write", "w.md")]));
    a.fact("main", "5", callFact("ImageView", [A("read", "i.png", "format")]));
    // sub: native read of a.md (cross-thread), a native write also written by main, a patch-only write
    a.fact("sub", "1", callFact("Read", [A("read", "a.md")]));
    a.fact("sub", "2", callFact("Edit", [A("edit", "w.md")]));
    a.fact("sub", "3", callFact("apply_patch", [A("create", "p.md", "patch")]));
    return a.state();
  }
  it("counts each scope apart; reads count the multiplicity; the most read file and cross-thread reads are native", () => {
    const st = scenario();
    const fs = fileScopesOf(st.session, st.threads.get("main"), [st.threads.get("sub")!]);
    expect(fs.native).toMatchObject({ reads: 4, distinct_read: 2, written: 2, distinct_written: 1, deleted: 0, cross_thread_reads: 1 });
    expect(fs.native.most_read).toEqual({ count: 3, files_at_max: 1, paths: ["a.md"] });
    expect(fs.native.subagents_distinct_written).toBe(2);
    expect(fs.native.subagents_written_also_by_main).toBe(1);
    expect(fs.shell).toMatchObject({ reads: 1, distinct_read: 1, written: 1, distinct_written: 1 });
    expect(fs.format).toMatchObject({ reads: 1, distinct_read: 1 });
    expect(fs.patch).toMatchObject({ written: 1, distinct_written: 1 });
    expect(fs.distinct_written_any).toBe(3);
    // the all-method file items count the multiplicity too
    expect(st.session.files.get("read\0a.md")!.count).toBe(3);
  });
  it("gives every scope, zeros included (an absent field never means zero), and no subagent split without subagents", () => {
    const a = new Aggregator(5);
    a.fact("main", "1", callFact("Read", [A("read", "a.md"), A("read", "b.md")]));
    a.fact("main", "2", callFact("Read", [A("read", "b.md")]));
    const st = a.state();
    const fs = fileScopesOf(st.session);
    expect(Object.keys(fs).sort()).toEqual(["distinct_written_any", "format", "native", "patch", "shell"]);
    expect(fs.patch).toEqual({ reads: 0, distinct_read: 0, written: 0, distinct_written: 0, deleted: 0 });
    expect(fs.native.most_read).toEqual({ count: 2, files_at_max: 1, paths: ["b.md"] });
    expect(fs.native.subagents_distinct_written).toBeUndefined();
  });
  it("aggregates list files per <scope>:<group> with ops, thread counts and omitted items past the limit", () => {
    const st = scenario();
    const params = resolveParams({ subcommand: "extract", agent: "claude" }, "extract");
    const ctx = { alias: (id: string) => id, table: diagTable(), params, hooksRecorded: true };
    const agg = aggregatesOf(st.session, ctx);
    expect(Object.keys(agg.file_scopes!)).toEqual(["format:read", "native:read", "native:written", "patch:written", "shell:read", "shell:written"]);
    expect(agg.file_scopes!["native:read"]![0]).toMatchObject({ path: "a.md", count: 3, threads: 2 });
    expect(agg.file_scopes!["native:written"]![0]).toMatchObject({ path: "w.md", ops: ["write", "edit"], count: 2 });
    expect(agg.file_scopes!["native:read"]![1]).not.toHaveProperty("threads");
    const cut = aggregatesOf(st.session, ctx, { refs: false, limit: 1 });
    expect(cut.file_scopes!["native:read"]).toHaveLength(1);
    expect(cut.omitted_items).toMatchObject({ "file_scopes.native:read": 1 });
  });
});

describe("shell scope: file operands only, per source (FR-TRNS-0102)", () => {
  it("counts reads of read verbs and writes by >, tee and sed -i; wc, interpreter and fetch outputs, globs and appends stay out; by_source per verb", () => {
    const a = new Aggregator(5, []);
    const cmd = "cat a.md b.md; head -n 3 a.md; sed -n 1p c.md; wc -l d.md; cat *.md; echo x > w.txt; echo y >> l.log; echo z | tee t.md; sed -i '' s/a/b/ e.md; curl -o o.bin https://h.test; python3 -c \"open('p.json','w')\"";
    a.fact("main", "1", callFact("Bash", shellArtifacts(cmd)));
    const st = a.state();
    const sh = fileScopesOf(st.session).shell;
    // one command reads a.md once (cat and head of one path collapse)
    expect(sh).toMatchObject({ reads: 3, distinct_read: 3, written: 3, distinct_written: 3 });
    expect(sh.by_source).toEqual({
      "cat|head|tail": { ops: 2, distinct: 2 }, "sed -n": { ops: 1, distinct: 1 }, ">": { ops: 1, distinct: 1 },
      ">>|tee -a": { ops: 1, distinct: 1 }, tee: { ops: 1, distinct: 1 }, "sed -i": { ops: 1, distinct: 1 },
    });
    // the all-method file list still holds every shell source
    expect([...st.session.files.values()].map((f) => f.path)).toEqual(expect.arrayContaining(["d.md", "o.bin", "p.json", "l.log"]));
  });
});

describe("through the engine", () => {
  it("cross-thread reads count native reads only; a shell read of the same path does not make it cross-thread", async () => {
    const r = await runDiag([
      { id: "main", records: [prompt(), { type: "call", id: "r1", tool: "Read", art: [art("read", "/x/a.md")] }, { type: "call", id: "r2", tool: "Read", art: [art("read", "/x/b.md")] }] },
      { id: "s1", parent: "main", records: [prompt(), { type: "call", id: "r3", tool: "Read", art: [art("read", "/x/a.md")] }, { type: "call", id: "b1", tool: "Bash", art: [art("read", "/x/b.md", "shell-heuristic")] }] },
    ] as never);
    const cross = r.state.diag!.delegation!.crossThreadReads;
    expect(cross.items.map((x) => [x.path, x.threads.length, x.reads])).toEqual([["/x/a.md", 2, 2]]);
    expect(r.state.stats!.counts.fileScopes!.native.cross_thread_reads).toBe(1);
  });
  it("rewrites: a result naming a file its call wrote counts once at the call ref; shell create and directory tokens do not count", async () => {
    const recs = [
      prompt(),
      { type: "call", id: "b1", tool: "Bash", art: [art("edit", "f.py", "shell-heuristic")] },
      { type: "result", id: "b1", art: [art("edit", "f.py", "format"), art("edit", "g.py", "format")] },
      { type: "call", id: "b2", tool: "Bash", art: [art("write", "f.py", "shell-heuristic"), art("create", "d", "shell-heuristic"), art("write", ".", "shell-heuristic")] },
      { type: "call", id: "b3", tool: "Bash", art: [art("create", "d", "shell-heuristic"), art("write", ".", "shell-heuristic")] },
      { type: "call", id: "b4", tool: "Bash", art: [] },
      { type: "result", id: "b4", art: [art("edit", "g.py", "format")] },
    ];
    const r = await runDiag(recs as never);
    const rw = r.state.diag!.repetition!.rewritten.items;
    expect(rw.map((x) => [x.path, x.count])).toEqual([["f.py", 2], ["g.py", 2]]);
    // the first ref of g.py is the call b1 (line 2), not its result (line 3); b4 result is at the call b4 (line 6)
    expect(rw.find((x) => x.path === "g.py")!.refs.map((x) => x.pos)).toEqual(["2", "6"]);
  });
  it("facets split URL hosts by source, a host once per call: fetch tools and shell commands", async () => {
    const url = (v: string, method: string) => ({ kind: "url", value: v, method }) as never;
    const r = await runDiag([prompt(),
      { type: "call", id: "w1", tool: "WebFetch", art: [url("https://a.test/x", "native")] },
      { type: "call", id: "s1", tool: "Bash", art: [url("https://b.test/y", "shell-heuristic"), url("https://b.test/z", "shell-heuristic")] }] as never);
    const f = r.state.stats!.facets;
    expect([...f.fetch_host]).toEqual([["a.test", 1]]);
    expect([...f.shell_host]).toEqual([["b.test", 1]]);
    expect([...f.web_host].sort()).toEqual([["a.test", 1], ["b.test", 2]]);
  });
});

describe("facet folds", () => {
  it("shell_host folds beyond 20 values even with a larger top_n; fetch_host keeps top_n", async () => {
    const { shapeFacets } = await import("../../../../../src/commands/transcript/engine/overview-stats.js");
    const { StatsCollector } = await import("../../../../../src/commands/transcript/engine/stats.js");
    const { newBucket } = await import("../../../../../src/commands/transcript/engine/aggregates.js");
    const sc = new StatsCollector();
    const urls = (method: string) => Array.from({ length: 30 }, (_, i) => ({ kind: "url", value: `https://h${i}.test/x`, method }) as Artifact);
    sc.fact("main", { type: "x", discriminators: [], artifacts: [...urls("shell-heuristic"), ...urls("native")] });
    const f = shapeFacets(sc.build(newBucket()), diagTable(), 200, (x) => x);
    expect(f.shell_host).toHaveLength(21);
    expect(f.shell_host!.at(-1)).toMatchObject({ value: "other", count: 10, distinct: 10 });
    expect(f.fetch_host).toHaveLength(30);
  });
});

describe("shell heuristic", () => {
  it("ignores positional and special parameters as file names ($1, $@, $(cmd))", () => {
    const files = shellArtifacts("curl -o $1.html https://h.test/a; cat $@; echo x > $(mktemp); cat ok.txt").filter((a) => a.kind === "file").map((a) => a.value);
    expect(files).toEqual(["ok.txt"]);
  });
});
