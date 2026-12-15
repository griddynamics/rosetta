/** NFR-TRNS-0002: the allocation-free helpers behave like the regex forms they replace; stored prompts are bounded. */
import { describe, it, expect } from "vitest";
import { collapseSpace, countWords, isSpace } from "../../../../src/commands/transcript/engine/measure.js";
import { bindPromptRef, boundPrompt } from "../../../../src/commands/transcript/engine/prompt-bound.js";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";

describe("isSpace / countWords / collapseSpace", () => {
  it("isSpace matches the regex class \\s for every UTF-16 code unit", () => {
    const re = /\s/;
    for (let c = 0; c < 65536; c++) expect(isSpace(c), `code ${c}`).toBe(re.test(String.fromCharCode(c)));
  });
  it("countWords equals the match(/\\S+/g) count", () => {
    for (const s of ["", " ", "a", " a ", "a b\tc\nd", "x y z", "﻿", "one  two   three ", "é ü ß"]) {
      expect(countWords(s)).toBe((s.match(/\S+/g) ?? []).length);
    }
  });
  it("collapseSpace equals replace(/\\s+/g, ' ') and returns the same string when nothing changes", () => {
    for (const s of ["", " ", "a b", "a  b", "a\tb", " a ", "a\n\nb c", "x  y", " a", "a b c d"]) {
      expect(collapseSpace(s)).toBe(s.replace(/\s+/g, " "));
    }
    const plain = "alpha beta gamma";
    expect(collapseSpace(plain)).toBe(plain);
  });
});

describe("boundPrompt / bindPromptRef", () => {
  const params = resolveParams({ subcommand: "extract", agent: "claude", path: "x" }, "extract");
  it("a small prompt is kept, a large one becomes a descriptor with the ref bound at output", () => {
    expect(bindPromptRef(boundPrompt("hello there", claudeTable, params), "main:1")).toBe("hello there");
    const big = Array.from({ length: 5000 }, () => "word").join(" ");
    const stored = boundPrompt(big, claudeTable, params);
    expect(JSON.stringify(stored).length).toBeLessThan(300);
    const bound = bindPromptRef(stored, "main:7") as { $descriptor: { ref: string; words: number } };
    expect(bound.$descriptor.ref).toBe("main:7");
    expect(bound.$descriptor.words).toBe(5000);
  });
  it("a block list binds every descriptor ref", () => {
    const big = Array.from({ length: 5000 }, () => "w").join(" ");
    const bound = bindPromptRef(boundPrompt([{ type: "text", text: big }, { type: "text", text: big }], claudeTable, params), "s1:3");
    expect(JSON.stringify(bound).match(/"ref":"s1:3"/g)?.length).toBe(2);
  });
});
