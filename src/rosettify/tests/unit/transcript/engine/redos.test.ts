/** Regression: shell-loop detection and code-mode call scanning stay linear on adversarial input. */
import { describe, expect, it } from "vitest";
import { shellVerbOf, sleepsInLoop } from "../../../../src/commands/transcript/dialects/claude-content.js";
import { scriptCalls } from "../../../../src/commands/transcript/heuristics/code-mode.js";

const ms = (f: () => unknown): number => {
  const t = performance.now();
  f();
  return performance.now() - t;
};

describe("sleepsInLoop is linear", () => {
  const inputs: Record<string, (n: number) => string> = {
    "headers without do": (n) => "sleep ".concat("for x ".repeat(n / 6)),
    "do without done": (n) => "sleep ".concat("for x do ".repeat(n / 9)),
    "headers then do, no done": (n) => "sleep ".concat("while ".repeat(n / 12), "do ".repeat(n / 6)),
    "heredoc text": (n) => "sleep; cat <<EOF\n".concat("for i in a; do echo $i\n".repeat(n / 24)),
  };
  for (const [name, make] of Object.entries(inputs)) {
    for (const size of [50_000, 100_000]) {
      it(`${name}, ${size} chars, under 100 ms`, () => {
        const s = make(size);
        expect(ms(() => { sleepsInLoop(s); shellVerbOf(s); })).toBeLessThan(100);
      });
    }
  }
  it("keeps loop detection on normal input", () => {
    expect(sleepsInLoop("for i in 1 2; do sleep 10; done; ls")).toBe(true);
    expect(sleepsInLoop("a; while true; do\n  x\n  sleep 2\ndone")).toBe(true);
    expect(sleepsInLoop("until ok; do sleep 1; done")).toBe(true);
    expect(sleepsInLoop("for f in *; do echo hi; done; sleep 5")).toBe(false);
    expect(sleepsInLoop("for a in 1; do echo x; done; for b in 2; do sleep 1; done")).toBe(true);
    expect(sleepsInLoop("for i in 1; do sleep 1")).toBe(false);
    expect(sleepsInLoop("xfor i in 1; do sleep 1; done")).toBe(false);
  });
});

describe("scriptCalls is linear on unbalanced groups", () => {
  for (const size of [50_000, 112_000]) {
    it(`tools.x({( repeated, ${size} chars, under 100 ms`, () => {
      const s = "tools.x({(".repeat(size / 10);
      expect(ms(() => scriptCalls(s))).toBeLessThan(100);
    });
  }
  it("keeps the calls of a balanced script", () => {
    const r = scriptCalls("await tools.a({x: 1}); await tools.b({y: \"z\"}); tools.c()");
    expect(r.map((c) => c.fn)).toEqual(["a", "b", "c"]);
    expect(r[1]?.args).toEqual({ y: "z" });
  });
});
