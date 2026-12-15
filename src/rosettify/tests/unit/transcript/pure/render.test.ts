/** render. FR-TRNS-0031.AC1-AC2, 0032.AC5, 0033.AC1-AC2, 0034.AC1-AC4, 0035.AC1-AC3. */
import { describe, it, expect } from "vitest";
import { OmissionTally, descriptorOf, excludedPaths, render, truncateString, type RenderCtx, normalizePath } from "../../../../src/commands/transcript/engine/render.js";
import { emptyTable } from "../../../../src/commands/transcript/dialects/types.js";
import type { Level } from "../../../../src/commands/transcript/dialects/types.js";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { usage } from "../../../fixtures/transcript/claude.js";


const word = (i: number): string => `w${String(i).padStart(3, "0")}`;
const text = (n: number, sep = " "): string => Array.from({ length: n }, (_, i) => word(i)).join(sep);

function ctxFor(level: Level, over: Partial<RenderCtx> & { exclude?: string[]; opaque?: string[] } = {}): RenderCtx {
  const table = emptyTable();
  table.exclude[level] = over.exclude ?? [];
  table.opaquePaths = over.opaque ?? [];
  return {
    level,
    table,
    params: { large_words: 100, large_chars: 1000, truncate_words: 100, exclude_add: [], exclude_remove: [] },
    ref: "main:7",
    type: "assistant",
    omissions: new OmissionTally(),
    ...over,
  } as RenderCtx;
}

describe("exclude (FR-TRNS-0031)", () => {
  const rec = { type: "assistant", message: { content: [{ type: "thinking", signature: "sig", text: "hi" }] } };
  it("AC1: omits the field and states the path once per type, with a count", () => {
    const c = ctxFor("truncated", { exclude: ["message.content[].signature"] });
    const out = render({ ...rec, message: { content: [...rec.message.content, ...rec.message.content] } }, c);
    expect(out).toEqual({ type: "assistant", message: { content: [{ type: "thinking", text: "hi" }, { type: "thinking", text: "hi" }] } });
    expect(c.omissions.list()).toEqual([{ type: "assistant", path: "message.content[].signature", count: 2 }]);
  });
  it("AC2: exclude_remove emits the field for this call; exclude_add drops another", () => {
    const base = ctxFor("truncated", { exclude: ["message.content[].signature"] });
    const removed = render(rec, { ...base, params: { ...base.params, exclude_remove: ["message.content[].signature"] } });
    expect(JSON.stringify(removed)).toContain("sig");
    const added = render(rec, { ...base, params: { ...base.params, exclude_add: ["type"] } });
    expect(added).not.toHaveProperty("type");
    expect([...excludedPaths(base)]).toEqual(["message.content[].signature"]);
  });
  it("the exclude list is the one of the call's level", () => {
    const c = ctxFor("full");
    c.table.exclude.overview = ["type"];
    expect(render({ type: "x" }, c)).toEqual({ type: "x" });
  });
  it("a missing excluded path is not counted", () => {
    const c = ctxFor("full", { exclude: ["nope.x"] });
    render(rec, c);
    expect(c.omissions.list()).toEqual([]);
  });
});

describe("large strings per level (FR-TRNS-0034)", () => {
  const big = { out: text(1062) };
  it("AC1: truncated returns the first 100 words and states the rest", () => {
    const r = render(big, ctxFor("truncated")) as { out: { $truncated: { head: string; words_left: number; chars_left: number } } };
    const t = r.out.$truncated;
    expect(t.head).toBe(text(100));
    expect(t.words_left).toBe(962);
    expect(t.chars_left).toBe(big.out.length - t.head.length);
  });
  it("AC2: full returns all 1,062 words", () => {
    expect(render(big, ctxFor("full"))).toEqual(big);
  });
  it("AC4: overview uses only the descriptor", () => {
    const r = render(big, ctxFor("overview")) as { out: unknown };
    expect(r.out).toEqual({ $descriptor: { kind: "text", words: 1062, chars: big.out.length, lines: 1, ref: "main:7" } });
  });
  it("AC3: 40 words of 5,000 chars truncate to at most 1,000 characters", () => {
    const s = JSON.stringify({ k: "x".repeat(40).repeat(124) }); // minified, 1 token
    const spaced = Array.from({ length: 40 }, () => "y".repeat(124)).join(" ");
    for (const v of [s, spaced]) {
      const t = (render({ v }, ctxFor("truncated")) as { v: { $truncated: { head: string; chars_left: number; words_left: number } } }).v.$truncated;
      expect(t.head.length).toBeLessThanOrEqual(1000);
      expect(t.chars_left).toBe(v.length - t.head.length);
    }
  });
  it("whichever ends first: the word cap can cut before the char cap", () => {
    const t = truncateString(text(300), 10, 1000).$truncated;
    expect(t.head).toBe(text(10));
    expect(t.words_left).toBe(290);
  });
  it("a cut inside a word still accounts for that word as taken", () => {
    const t = truncateString("aaaa bbbbbbbbbb cccc", 5, 8).$truncated;
    expect(t.head).toBe("aaaa bbb");
    expect(t.words_left).toBe(1);
  });
  it("does not split a surrogate pair at the cap", () => {
    const t = truncateString("ab\u{1F600}\u{1F600}", 5, 3).$truncated;
    expect(t.head).toBe("ab");
  });
  it("small values are unchanged at every level", () => {
    for (const l of ["overview", "truncated", "full"] as Level[]) {
      expect(render({ a: "x y", n: 3, b: true, z: null, arr: [1, "q"] }, ctxFor(l))).toEqual({ a: "x y", n: 3, b: true, z: null, arr: [1, "q"] });
    }
  });
  it("custom thresholds apply", () => {
    const c = ctxFor("overview");
    c.params = { ...c.params, large_words: 2 };
    expect((render({ a: "x y z" }, c) as { a: unknown }).a).toHaveProperty("$descriptor");
  });
});

describe("large containers", () => {
  const items = Array.from({ length: 300 }, () => "aa bb cc");
  it("0033.AC2: an array of 300 items is described as json with items 300", () => {
    const r = render({ x: items }, ctxFor("overview")) as { x: { $descriptor: { kind: string; items: number } } };
    expect(r.x.$descriptor).toMatchObject({ kind: "json", items: 300 });
  });
  it("FR-TRNS-0034: truncated keeps every item in order and turns the last ones into descriptors until the array is no longer large", () => {
    const r = (render({ x: items }, ctxFor("truncated")) as { x: Array<unknown> }).x;
    expect(r).toHaveLength(300);
    expect(r.slice(0, 3)).toEqual(["aa bb cc", "aa bb cc", "aa bb cc"]);
    const kept = r.filter((x) => typeof x === "string").length;
    expect(kept).toBeLessThanOrEqual(34);
    expect(kept).toBeGreaterThan(5);
    expect(r[299]).toMatchObject({ $descriptor: { words: 3 } });
  });
  it("full leaves a large array whole", () => {
    expect(render({ x: items }, ctxFor("full"))).toEqual({ x: items });
  });
  it("a large object keeps every key at truncated; the largest values become descriptors", () => {
    const obj = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`k${i}`, "aa bb cc"]));
    const r = (render({ o: obj }, ctxFor("truncated")) as { o: Record<string, unknown> }).o;
    expect(Object.keys(r)).toEqual(Object.keys(obj));
    expect(r["k0"]).toBe("aa bb cc");
    expect(r["k79"]).toMatchObject({ $descriptor: {} });
  });
  it("a large object is a descriptor at overview, with items", () => {
    const obj = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`k${i}`, "aa bb cc"]));
    expect((render({ o: obj }, ctxFor("overview")) as { o: { $descriptor: { items: number } } }).o.$descriptor.items).toBe(80);
  });
  it("0032.AC5: a 2,000-word string becomes a descriptor, the object and the small fields stay", () => {
    const r = render({ big: text(2000), a: 1, b: "two", c: [3] }, ctxFor("overview")) as Record<string, unknown>;
    expect(Object.keys(r)).toEqual(["big", "a", "b", "c"]);
    expect(r["big"]).toHaveProperty("$descriptor");
    expect(r["a"]).toBe(1);
    expect(r["c"]).toEqual([3]);
  });
  it("0032.AC5 nested: a large child does not make its container large by itself", () => {
    const r = render({ inner: { big: text(2000), s: "x" }, other: "y" }, ctxFor("overview")) as { inner: Record<string, unknown> };
    expect(r.inner["s"]).toBe("x");
    expect(r.inner["big"]).toHaveProperty("$descriptor");
  });
  it("the record itself is never replaced, even when its children sum over the limit", () => {
    const rec = { a: text(60), b: text(60) };
    expect(render(rec, ctxFor("overview"))).toEqual(rec);
    expect(render(rec, ctxFor("truncated"))).toEqual(rec);
  });
  it("a container the rendered children keep large: its largest children become descriptors, none is dropped (truncated)", () => {
    const rec = { o: { a: text(90), b: text(95), c: text(80) } };
    const o = (render(rec, ctxFor("truncated")) as { o: Record<string, unknown> }).o;
    expect(Object.keys(o)).toEqual(["a", "b", "c"]);
    expect(o["b"]).toMatchObject({ $descriptor: { words: 95 } });
    expect(o["a"]).toMatchObject({ $descriptor: { words: 90 } });
    expect(o["c"]).toBe(text(80));
  });
  it("FR-TRNS-0034: content [large text, tool_use] keeps the tool_use whole, with its input", () => {
    const rec = { message: { content: [{ type: "text", text: text(400) }, { type: "tool_use", name: "Write", input: { path: "/a.ts", note: text(60) } }] } };
    const c = (render(rec, ctxFor("truncated")) as { message: { content: Array<Record<string, unknown>> } }).message.content;
    expect(c).toHaveLength(2);
    expect(c[1]).toEqual({ type: "tool_use", name: "Write", input: { path: "/a.ts", note: text(60) } });
  });
  it("a tool_use after a big sibling stays whole when the sibling alone is what makes the array large", () => {
    const rec = { content: [{ type: "tool_use", name: "A", input: { x: text(60) } }, { type: "tool_use", name: "B", input: { y: text(60) } }] };
    const c = (render(rec, ctxFor("truncated")) as { content: Array<Record<string, unknown>> }).content;
    expect(c).toHaveLength(2);
    expect(c.filter((x) => "$descriptor" in x)).toHaveLength(1);
  });
});

describe("opaque values (FR-TRNS-0035)", () => {
  it("AC1: a data URL is a base64 descriptor with its char count at full", () => {
    const url = `data:image/png;base64,${"A".repeat(500)}`;
    const r = render({ image_url: url }, ctxFor("full")) as { image_url: { $descriptor: Record<string, unknown> } };
    expect(r.image_url.$descriptor).toMatchObject({ kind: "base64", chars: url.length });
  });
  it("AC2: a 64-character hex hash is returned unchanged at full", () => {
    const h = "ab12".repeat(16);
    expect(render({ h }, ctxFor("full"))).toEqual({ h });
  });
  it("AC3: a listed opaque path is a descriptor whatever its content, at full too", () => {
    const c = ctxFor("full", { opaque: ["payload.encrypted_content", "payload.nested"] });
    const r = render({ payload: { encrypted_content: "short", nested: { a: 1, b: [1, 2] } } }, c) as {
      payload: { encrypted_content: { $descriptor: { kind: string; chars: number } }; nested: { $descriptor: { kind: string; items: number } } };
    };
    expect(r.payload.encrypted_content.$descriptor).toMatchObject({ kind: "text", chars: 5 });
    expect(r.payload.nested.$descriptor).toMatchObject({ kind: "json", items: 2 });
  });
  it("a binary-looking string is a descriptor at every level", () => {
    for (const l of ["overview", "truncated", "full"] as Level[]) {
      expect(render({ b: "a\u0000b" }, ctxFor(l))).toEqual({ b: expect.objectContaining({ $descriptor: expect.objectContaining({ kind: "binary" }) }) });
    }
  });
  it("opaque array items use the [] path", () => {
    const c = ctxFor("full", { opaque: ["list[].sig"] });
    const r = render({ list: [{ sig: "x" }, { sig: "y" }] }, c) as { list: Array<{ sig: unknown }> };
    expect(r.list.every((i) => "$descriptor" in (i.sig as object))).toBe(true);
  });
});

describe("diff kind (FR-TRNS-0033.AC1)", () => {
  it("describes a large diff with kind diff and its counts", () => {
    const d = "--- a/f\n+++ b/f\n" + Array.from({ length: 150 }, (_, i) => `+line ${i} here`).join("\n");
    const r = render({ patch: d }, ctxFor("overview")) as { patch: { $descriptor: Record<string, unknown> } };
    expect(r.patch.$descriptor).toMatchObject({ kind: "diff", lines: 152, chars: d.length });
    expect(descriptorOf(d, "x").$descriptor.words).toBeGreaterThan(100);
  });
});

describe("render edge cases", () => {
  it("a root string and a root path argument work", () => {
    expect(render("small", ctxFor("full"))).toBe("small");
    const r = render({ x: text(200) }, { ...ctxFor("overview"), path: "a.b" }) as { x: unknown };
    expect(r.x).toHaveProperty("$descriptor");
  });
  it("keys named __proto__ stay own keys", () => {
    const rec = JSON.parse('{"__proto__": {"a": 1}, "b": 2}') as object;
    const out = render(rec, ctxFor("full")) as Record<string, unknown>;
    expect(Object.keys(out)).toEqual(["__proto__", "b"]);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  });
  it("tallies per (type, path) and keeps types apart", () => {
    const t = new OmissionTally();
    t.add("a", "p");
    t.add("b", "p");
    t.add("a", "p");
    expect(t.list()).toEqual([{ type: "a", path: "p", count: 2 }, { type: "b", path: "p", count: 1 }]);
  });
});

describe("dig noise and exclude_add path syntax", () => {
  it("the claude truncated list drops the envelope noise keys and keeps content and usage tokens", () => {
    const t = claudeTable.exclude.truncated;
    for (const k of ["sessionId", "version", "userType", "message.stop_sequence", "message.usage.service_tier", "message.content[].caller"]) expect(t).toContain(k);
    expect(t.length).toBeGreaterThanOrEqual(40);
    for (const k of ["message.content", "message.usage", "message.model", "toolUseResult", "cwd"]) expect(t).not.toContain(k);
  });
  it("normalizePath reads `record.` prefix, a leading dot and an index in the help syntax", () => {
    expect(normalizePath("record.x")).toBe("x");
    expect(normalizePath(".a.b[3].c")).toBe("a.b[].c");
    expect(normalizePath("a.b[].c")).toBe("a.b[].c");
  });
  it("exclude_add and exclude_remove accept those spellings", () => {
    const params = { large_words: 100, large_chars: 1000, truncate_words: 100, exclude_add: ["record.x", "a[0].b"], exclude_remove: ["record.sessionId"] };
    const set = excludedPaths({ level: "truncated", table: claudeTable, params });
    expect(set.has("x")).toBe(true);
    expect(set.has("a[].b")).toBe(true);
    expect(set.has("sessionId")).toBe(false);
  });
});
