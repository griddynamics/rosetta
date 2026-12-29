/** Parts of the census alone: line comparison, field inventory, context use, command heads, row fitting. FR-TRNS-0130 to 0134. */
import { describe, expect, it } from "vitest";
import { looseText, writtenText, claudeContext, codexContext, copilotCliContext, copilotVscodeContext, cursorContext } from "../../../../src/commands/transcript/dialects/context-text.js";
import { emptyTable } from "../../../../src/commands/transcript/dialects/types.js";
import { allVerbs, workVerb } from "../../../../src/commands/transcript/engine/census/census.js";
import { ContextUse, FIRST_CALL } from "../../../../src/commands/transcript/engine/census/context-use.js";
import { fitTables } from "../../../../src/commands/transcript/engine/census/fit.js";
import { Inventory } from "../../../../src/commands/transcript/engine/census/inventory.js";
import { SharedTexts, ThreadRepeats, hash53 } from "../../../../src/commands/transcript/engine/census/repeats.js";

const line = (n: number): string => `this is line number ${n} of a long enough text`;
const block = (a: number, b: number): string => Array.from({ length: b - a }, (_, i) => line(a + i)).join("\n");

describe("repeats (0133)", () => {
  it("counts only text of an earlier entry: a line repeated inside one text is its own content", () => {
    const r = new ThreadRepeats();
    expect(r.add("1", "a", `${line(1)}\n${line(1)}`).repeated).toBe(0);
    expect(r.add("2", "b", line(1)).repeated).toBe(line(1).length);
    expect(r.add("3", "b", "short\nlines").repeated).toBe(0);
  });
  it("one passage per set of lines that came first, last and equally often together; escaped line breaks compare as line breaks", () => {
    const r = new ThreadRepeats();
    r.add("1", "a", block(0, 10));
    r.add("2", "b", block(0, 10).replace(/\n/g, "\\n"));
    r.add("3", "c", block(0, 5));
    expect(r.passages("t").map((p) => [p.times, p.first, p.last, p.lastSource]).sort()).toEqual([[2, "1", "2", "b"], [3, "1", "3", "c"]]);
  });
  it("splits one very long line at sentence ends, so a one-line report is found again", () => {
    const long = Array.from({ length: 20 }, (_, i) => `Sentence number ${i} of this report ends here.`).join(" ");
    const r = new ThreadRepeats();
    r.add("1", "a", long);
    expect(r.add("2", "b", `New start of the line. ${long}`).repeated).toBeGreaterThan(800);
  });
  it("shared texts need the same whole text in two threads", () => {
    const s = new SharedTexts();
    const k = new ThreadRepeats().add("1", "a", block(0, 20)).key;
    s.add("t1", "1", "a", block(0, 20), k);
    s.add("t1", "2", "a", block(0, 20), k);
    expect(s.rows()).toEqual([]);
    s.add("t2", "1", "a", block(0, 20), k);
    expect(s.rows()).toEqual([expect.objectContaining({ threads: 2, copies: 3, thread: "t1", pos: "1" })]);
    expect(hash53("a")).not.toBe(hash53("b"));
  });
});

describe("inventory (0131)", () => {
  const inv = (records: unknown[], role = "metadata"): Inventory => {
    const i = new Inventory(emptyTable());
    records.forEach((r, n) => i.record("t", String(n), [{ type: "x", discriminators: [["type", "x"]], role: role as never }], r));
    return i;
  };
  it("gives short values with counts, and says what a field holds when it has no short list of values", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      mode: i % 2 ? "a" : "b", n: i, word: `w${i}`, at: "2026-01-01T00:00:00Z", id: "00000000-0000-4000-8000-000000000001", long: "y y".repeat(40), list: [i], none: null, deep: { a: { b: { c: 1 } } }, "/some/path": "v",
    }));
    const f = Object.fromEntries([...inv(many).fields].map(([k, v]) => [k, v.values ? [...v.values].map(([a, b]) => `${a}=${b}`).join() : v.kind]));
    expect(f).toMatchObject({ mode: "b=10,a=10", n: "number", word: "varies", at: "time", id: "id", long: "text", list: "list", none: "", "deep.a.b": "object", "*": "v=20" });
    expect(inv(many).fields.get("n")).toMatchObject({ min: 0, max: 19 });
  });
  it("lists names from strings and from objects with a name, not from call data, paths or sentences", () => {
    const rec = { tools: [{ name: "one" }, { name: "two" }], paths: ["/a/b"], text: ["a long sentence that is no name at all"], empty: [], mixed: ["x", 1] };
    expect([...inv([rec]).names.keys()]).toEqual(["x.tools"]);
    expect(inv([rec], "tool_result").names.size).toBe(0);
  });
  it("a record with no facts and a record that is no object are still counted", () => {
    const i = new Inventory(emptyTable());
    i.record("t", "1", [], "text");
    expect([...i.records.values()]).toEqual([expect.objectContaining({ type: "unknown", count: 1, listed: false })]);
  });
});

describe("context use (0132)", () => {
  it("a smaller context adds nothing; growth with no text between the calls is named as such; one call has one sample", () => {
    const u = new ContextUse();
    u.usage("a", "1", { ctx: 100, cacheRead: 0, cacheWrite: 0, out: 0 });
    expect(u.timeline(undefined)).toBe("0K");
    u.usage("b", "2", { ctx: 50, cacheRead: 0, cacheWrite: 0, out: 0 });
    u.usage("c", "3", { ctx: 80, cacheRead: 0, cacheWrite: 0, out: 10 });
    u.close();
    expect(Object.fromEntries(u.fill)).toEqual({ [FIRST_CALL]: 100, "(not seen in the log)": 30 });
    expect(Object.fromEntries(u.replay)).toEqual({ [FIRST_CALL]: 200, "(not seen in the log)": 30 });
    expect(u.jumps).toEqual([{ pos: "3", increase: 30 }]);
  });
});

describe("workVerb", () => {
  it.each([
    ["cd /a && FOO=1 npm test", "npm"], ["# note\nset -e; python3 x.py", "python3"], ["cd /a", "cd"], ["X=1", undefined], ["", undefined],
  ])("%s", (cmd, verb) => expect(workVerb(cmd)).toBe(verb));
});

describe("allVerbs", () => {
  it("every command of the line; heredoc bodies, quoted text and shell words are none", () => {
    expect(allVerbs("cd /w && cat a | grep 'x; rm y' ; ./mvnw -q test || echo \"a && b\"")).toEqual(["cat", "grep", "mvnw", "echo"]);
    expect(allVerbs("python3 - <<'E'\nimport os; os.system('ls')\nE\nnpm test")).toEqual(["python3", "npm"]);
    expect(allVerbs("for i in 1 2; do sleep 1; done; if true; then FOO=1 make; fi")).toEqual(["sleep", "make"]);
  });
});

describe("fitTables", () => {
  const t = (n: number) => ({ cols: ["a"], rows: Array.from({ length: n }, (_, i) => [`row ${i} ${"x".repeat(40)}`]) });
  it("shares the room between tables and names what is left; a lone table always moves forward", () => {
    const r = fitTables({ tables: { tools: t(50), files: t(50), errors: t(1) }, room: 1500, offset: 0 });
    expect(r.errors).toMatchObject({ total: 1, rows: [expect.anything()] });
    expect(r.errors!.more).toBeUndefined();
    expect(r.tools!.rows.length).toBeGreaterThan(r.files!.rows.length);
    expect(r.files!.more).toBe(`--sections files --offset ${r.files!.rows.length}`);
    expect(fitTables({ tables: { files: t(5) }, room: 1, offset: 2 }).files).toMatchObject({ rows: [t(5).rows[2]], more: "--sections files --offset 3" });
  });
});

describe("context texts per format", () => {
  it("written text: text blocks of each format, no thinking and no call inputs", () => {
    expect(writtenText({ message: { content: [{ type: "text", text: "a" }, { type: "tool_use", input: {} }] } })).toBe("a");
    expect(writtenText({ payload: { content: [{ type: "output_text", text: "b" }] } })).toBe("b");
    expect(writtenText({ data: { content: "c" } })).toBe("c");
    expect(writtenText({ value: "d" })).toBe("d");
    expect(writtenText(null)).toBe("");
  });
  it("claude: rendered text wins; without it only attachments that reach the model count; bookkeeping gives nothing", () => {
    const inj = [{ type: "attachment", discriminators: [], role: "injected" as const }];
    expect(claudeContext({ type: "attachment", attachment: { type: "q", prompt: "hello" } }, inj)).toEqual([{ text: "hello", source: "attachment:q" }]);
    expect(claudeContext({ type: "attachment", attachment: { type: "q", content: "hello" } }, [])).toEqual([]);
    expect(claudeContext({ type: "attachment" }, inj)).toEqual([]);
    expect(claudeContext({ type: "queue-operation", content: "hello" }, inj)).toEqual([]);
    expect(claudeContext("x", inj)).toEqual([]);
    expect(claudeContext({ type: "user", message: { content: [{ type: "tool_result", content: "r" }, { type: "text", text: "t" }] } }, [])).toEqual([{ text: "r" }, { text: "t" }]);
  });
  it("the other formats read model input only", () => {
    expect(codexContext({ type: "event_msg", payload: { type: "x" } })).toEqual([]);
    expect(codexContext({ type: "response_item", payload: { type: "message", role: "user", content: [{ text: "<tag>x</tag>" }] } })).toEqual([{ text: "<tag>x</tag>" }]);
    expect(codexContext({ type: "response_item", payload: { type: "agent_message", content: "m" } })).toEqual([{ text: "m", source: "message:agent" }]);
    expect(codexContext({ type: "response_item", payload: { type: "reasoning" } })).toEqual([]);
    expect(copilotCliContext({ type: "user.message", data: { content: "a" } })).toEqual([{ text: "a" }]);
    expect(copilotCliContext({ type: "tool.execution_complete", data: {} })).toEqual([]);
    expect(copilotCliContext({ type: "hook.end", data: {} })).toEqual([]);
    expect(copilotCliContext(1)).toEqual([]);
    expect(copilotVscodeContext(1)).toEqual([]);
    expect(copilotVscodeContext({ kind: "toolInvocationSerialized", toolCallId: "c", toolSpecificData: { terminalCommandOutput: { text: "out" } } })).toEqual([{ text: "out", callId: "c" }]);
    expect(copilotVscodeContext({ kind: "markdown", value: "x" })).toEqual([]);
    expect(cursorContext({ role: "assistant", message: { content: "x" } })).toEqual([]);
    expect(looseText([1, "a", { value: "b" }])).toBe("a\nb");
  });
});
