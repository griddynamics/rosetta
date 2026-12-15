/** measure, detectKind. FR-TRNS-0032.AC1-AC5 (thresholds), 0033 (kind), 0035 (opaque rule). */
import { describe, it, expect } from "vitest";
import { countLines, countWords, detectKind, isLarge, isOpaqueString, measure } from "../../../../src/commands/transcript/engine/measure.js";

describe("measure", () => {
  it("counts words, chars and lines of a string", () => {
    expect(measure("a b\nc d\n")).toEqual({ words: 4, chars: 8, lines: 2 });
    expect(measure("")).toEqual({ words: 0, chars: 0, lines: 0 });
    expect(countWords("  x   y ")).toBe(2);
    expect(countLines("one")).toBe(1);
  });
  it("measures a container over its dense JSON, words over the strings it holds", () => {
    const m = measure({ a: "x y", b: ["z", 5, null], c: { d: "p\nq" } });
    expect(m.words).toBe(5);
    expect(m.chars).toBe(JSON.stringify({ a: "x y", b: ["z", 5, null], c: { d: "p\nq" } }).length);
    expect(m.items).toBe(3);
    expect(m.lines).toBe(1 + 1 + 2);
    expect(measure([1, 2]).items).toBe(2);
  });
  it("measures primitives as one word", () => {
    expect(measure(12345)).toEqual({ words: 1, chars: 5, lines: 1 });
    expect(measure(null).chars).toBe(4);
  });
  it("a string holding JSON is measured as one string", () => {
    expect(measure('{"a": "b c"}')).toEqual({ words: 3, chars: 12, lines: 1 });
  });
});

describe("isLarge thresholds", () => {
  const large = (s: string): boolean => isLarge(measure(s), 100, 1000);
  it("FR-TRNS-0032.AC1: 101 words and 600 chars is large", () => {
    const s = Array.from({ length: 101 }, (_, i) => (i < 99 ? "wwwww" : "w")).join(" ");
    expect(measure(s).words).toBe(101);
    expect(measure(s).chars).toBeLessThanOrEqual(600);
    expect(large(s)).toBe(true);
  });
  it("FR-TRNS-0032.AC2: 40 words and 1001 chars is large", () => {
    const s = Array.from({ length: 40 }, () => "x".repeat(24)).join(" ") + "yy";
    expect(s.length).toBe(40 * 24 + 39 + 2);
    expect(measure(s).words).toBe(40);
    expect(large(s)).toBe(true);
  });
  it("FR-TRNS-0032.AC3: 100 words and 1000 chars is not large", () => {
    const s = Array.from({ length: 100 }, () => "x".repeat(9)).join(" ");
    expect(s.length).toBe(999);
    expect(large(s + "x")).toBe(false);
    expect(measure(s + "x").chars).toBe(1000);
  });
  it("FR-TRNS-0032.AC4: an array of 300 strings of 3 words is large", () => {
    const arr = Array.from({ length: 300 }, () => "aa bb cc");
    expect(isLarge(measure(arr), 100, 1000)).toBe(true);
  });
});

describe("detectKind (FR-TRNS-0033, 0035)", () => {
  it("diff by header lines", () => {
    expect(detectKind("--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b")).toBe("diff");
    expect(detectKind("hello\n*** Begin Patch\n*** End Patch")).toBe("diff");
    expect(detectKind("diff --git a b")).toBe("diff");
  });
  it("json for containers and for strings that parse; only {/[-led strings are parsed", () => {
    expect(detectKind([1])).toBe("json");
    expect(detectKind({})).toBe("json");
    expect(detectKind('  {"a":1}')).toBe("json");
    expect(detectKind("[1,2")).toBe("text");
    expect(detectKind("123")).toBe("text");
    expect(detectKind("{not json}")).toBe("text");
  });
  it("base64: data URL, or 256+ chars of the alphabet without whitespace", () => {
    expect(detectKind("data:image/png;base64,AAAA")).toBe("base64");
    expect(detectKind("A".repeat(256))).toBe("base64");
    expect(detectKind("A".repeat(255))).toBe("text");
    expect(detectKind(`${"A".repeat(300)} B`)).toBe("text");
    expect(detectKind("ab".repeat(32))).toBe("text");
    expect(isOpaqueString("a/b".repeat(100))).toBe(true);
  });
  it("binary: C0 control other than tab, newline, carriage return", () => {
    expect(detectKind("a\u0000b")).toBe("binary");
    expect(detectKind("a\u001bb")).toBe("binary");
    expect(detectKind("a\tb\r\nc")).toBe("text");
  });
  it("non-strings that are not containers are text", () => {
    expect(detectKind(5)).toBe("text");
  });
});
