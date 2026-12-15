/** Position grammar and comparison. FR-TRNS-0042 (forms), 0092.AC4-AC5 (ordering). */
import { describe, it, expect } from "vitest";
import { comparePhys, comparePos, isPosition, isReversedRange, parsePos } from "../../../../src/commands/transcript/engine/positions.js";

describe("parsePos", () => {
  it("FR-TRNS-0042: parses integer, f<k>l<n> and <i>.<j>", () => {
    expect(parsePos("57")).toEqual({ form: "int", n: 57 });
    expect(parsePos("0")).toEqual({ form: "int", n: 0 });
    expect(parsePos("f2l1")).toEqual({ form: "file-line", k: 2, n: 1 });
    expect(parsePos("2.5")).toEqual({ form: "part", i: 2, j: 5 });
  });
  it("rejects anything else, including the reserved characters", () => {
    for (const bad of ["", "-1", "1:2", "1,2", "a b", "f1", "l1", "1.", ".1", "1.2.3", "F1L1", "1 2", "x"]) {
      expect(isPosition(bad), bad).toBe(false);
    }
    expect(isPosition("f1l1")).toBe(true);
  });
});

describe("comparePhys", () => {
  it("orders by file, line, part", () => {
    expect(comparePhys([0, 5, -1], [0, 5, -1])).toBe(0);
    expect(comparePhys([0, 9, 0], [1, 1, 0])).toBe(-1);
    expect(comparePhys([1, 2, 0], [1, 1, 9])).toBe(1);
    expect(comparePhys([1, 1, -1], [1, 1, 0])).toBe(-1);
  });
});

describe("comparePos", () => {
  it("compares integers numerically", () => {
    expect(comparePos("9", "10")).toBe(-1);
    expect(comparePos("10", "10")).toBe(0);
    expect(comparePos("11", "10")).toBe(1);
  });
  it("compares f<k>l<n> by file then line", () => {
    expect(comparePos("f1l9", "f2l1")).toBe(-1);
    expect(comparePos("f2l3", "f2l1")).toBe(1);
  });
  it("compares <i>.<j> and bare indexes: a bare index orders before its parts", () => {
    expect(comparePos("2.5", "2.10")).toBe(-1);
    expect(comparePos("3", "3.0")).toBe(-1);
    expect(comparePos("4", "3.9")).toBe(1);
  });
  it("is null across families or for non-positions", () => {
    expect(comparePos("f1l1", "3")).toBeNull();
    expect(comparePos("3", "f1l1")).toBeNull();
    expect(comparePos("x", "3")).toBeNull();
  });
});

describe("isReversedRange", () => {
  it("FR-TRNS-0092.AC4: 40-10 is reversed", () => {
    expect(isReversedRange("40", "10")).toBe(true);
    expect(isReversedRange("10", "40")).toBe(false);
    expect(isReversedRange("10", "10")).toBe(false);
  });
  it("FR-TRNS-0092.AC5: f1l1-3 cannot be ordered here", () => {
    expect(isReversedRange("f1l1", "3")).toBeNull();
  });
  it("a bare end includes the parts of that request", () => {
    expect(isReversedRange("2.5", "2")).toBe(false);
    expect(isReversedRange("3.1", "2")).toBe(true);
    expect(isReversedRange("2.5", "2.1")).toBe(true);
  });
  it("is null for non-positions", () => {
    expect(isReversedRange("a", "1")).toBeNull();
  });
});
