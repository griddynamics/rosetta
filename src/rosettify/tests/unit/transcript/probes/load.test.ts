/** Probe input: loading, validation, limits, errors. FR-TRNS-0097 (AC2-AC4), 0099, 0003. */
import { describe, it, expect, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { loadProbes, MAX_PROBES } from "../../../../src/commands/transcript/probes.js";
import { Thread, lookup, mainWithCalls, session } from "../engine/dig-lookup/helpers.js";

const dirs: string[] = [];
afterEach(() => { while (dirs.length > 0) fs.rmSync(dirs.pop()!, { recursive: true, force: true }); });
const tmpFile = (content: string): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-probes-"));
  dirs.push(d);
  const f = path.join(d, "probes.json");
  fs.writeFileSync(f, content);
  return f;
};
const P = (over: Record<string, unknown> = {}) => ({ id: "a", pattern: "x", ...over });
const errOf = (v: unknown): string | undefined => loadProbes(v).error?.toEnvelope().error ?? undefined;

describe("0097 loading", () => {
  it("takes a list, inline JSON, or a file path; nothing or an empty list is no probes", () => {
    expect(loadProbes([P()]).probes).toHaveLength(1);
    expect(loadProbes(`  [${JSON.stringify(P())}]`).probes).toHaveLength(1);
    expect(loadProbes(tmpFile(JSON.stringify([P(), P({ id: "b" })]))).probes).toHaveLength(2);
    expect(loadProbes(undefined)).toEqual({});
    expect(loadProbes("")).toEqual({});
    expect(loadProbes([])).toEqual({});
  });
  it("a missing file is path_not_found naming probes, without help; a directory is invalid_path", () => {
    const e = loadProbes("/no/such/probes-file.json").error!;
    expect(e.code).toBe("path_not_found");
    expect(e.detail).toContain("probes");
    expect(e.usage).toBe(false);
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-probes-"));
    dirs.push(d);
    expect(loadProbes(d).error?.code).toBe("invalid_path");
  });
  it("AC4: more than 200 probes is invalid_parameter naming probes", () => {
    const many = Array.from({ length: MAX_PROBES + 1 }, (_, i) => P({ id: `p${i}` }));
    const e = loadProbes(many).error!;
    expect(e.code).toBe("invalid_parameter");
    expect(e.detail).toContain("probes");
    expect(loadProbes(many.slice(0, MAX_PROBES)).probes).toHaveLength(MAX_PROBES);
  });
});

describe("0097 invalid_probe, one test per reason (the probe is named)", () => {
  const cases: Array<[string, unknown, string]> = [
    ["not JSON", "[not json", "probes"],
    ["file with not a list", "__file:{}", "probes"],
    ["item not an object", [5], "probe 1"],
    ["missing id", [{ pattern: "x" }], "probe 1"],
    ["missing pattern", [{ id: "q" }], "q "],
    ["empty pattern", [P({ pattern: "" })], "a "],
    ["wrong type regex", [P({ regex: "yes" })], "a regex"],
    ["wrong type tool", [P({ tool: 3 })], "a tool"],
    ["unknown role", [P({ role: "nonsense" })], "a role"],
    ["negative min", [P({ min: -1 })], "a min"],
    ["fractional max", [P({ max: 1.5 })], "a max"],
    ["min over max", [P({ min: 3, max: 2 })], "a min is greater"],
    ["both before and after", [P(), P({ id: "b", before: "a", after: "a" })], "b before and after"],
    ["bad order_scope", [P({ order_scope: "global" })], "a order_scope"],
    ["unknown field", [P({ pattren: "x" })], "a pattren"],
    ["bad area", [P({ area: "zzz" })], "a area"],
    ["bad regex", [P({ regex: true, pattern: "(" })], "a pattern is not a valid"],
    ["duplicate id", [P(), P()], "a is used"],
    ["unknown before id", [P({ before: "ghost" })], "a names ghost"],
    ["unknown after id", [P({ after: "ghost" })], "a names ghost"],
  ];
  for (const [name, input, needle] of cases) {
    it(name, () => {
      const arg = typeof input === "string" && input.startsWith("__file:") ? tmpFile(input.slice(7)) : input;
      const e = errOf(arg);
      expect(e).toContain("invalid_probe: ");
      expect(e).toContain(needle);
    });
  }
  it("AC3: an ordering cycle (A before B, B before A; also through after, and onto itself)", () => {
    expect(errOf([P({ before: "b" }), P({ id: "b", before: "a" })])).toMatch(/invalid_probe: [ab] is on an ordering cycle/);
    expect(errOf([P({ before: "b" }), P({ id: "b", after: "a" })])).toBeUndefined();
    expect(errOf([P({ before: "b" }), P({ id: "b", after: "a" }), P({ id: "c", before: "a" }), P({ id: "d", after: "c" })])).toBeUndefined();
    expect(errOf([P({ before: "b" }), P({ id: "b", before: "c" }), P({ id: "c", before: "a" })])).toContain("ordering cycle");
    expect(errOf([P({ before: "a" })])).toContain("ordering cycle");
  });
});

describe("0097 / 0099 through the command", () => {
  it("AC2: invalid_probe carries no help (its detail names the fix, FR-TRNS-0124); probes with no query is not missing_query; no probes and no query still is", async () => {
    const s = session({ main: mainWithCalls(1) });
    const bad = (await lookup({ agent: "claude", path: s.main, probes: [P({ before: "ghost" })] })) as { ok: boolean; error?: string; include_help?: boolean };
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain("invalid_probe: a names ghost");
    expect(bad.include_help).toBe(false);
    const good = await lookup({ agent: "claude", path: s.main, probes: [P({ pattern: "echo" })] });
    expect(good.ok).toBe(true);
    expect((await lookup({ agent: "claude", path: s.main })).error).toContain("missing_query");
    expect((await lookup({ agent: "claude", path: s.main, probes: [] })).error).toContain("missing_query");
  });
  it("AC4: 201 probes through the command", async () => {
    const s = session({ main: new Thread().prompt("go") });
    const many = Array.from({ length: 201 }, (_, i) => P({ id: `p${i}` }));
    const r = await lookup({ agent: "claude", path: s.main, probes: many });
    expect(r.error).toContain("invalid_parameter: probes");
  });
  it("a missing probes file is path_not_found naming probes; an unknown role filter is invalid_parameter; a bad query regex still reports invalid_regex", async () => {
    const s = session({ main: new Thread().prompt("go") });
    expect((await lookup({ agent: "claude", path: s.main, probes: "/no/such/file.json" })).error).toMatch(/^path_not_found: probes/);
    expect((await lookup({ agent: "claude", path: s.main, query: "x", role: "nonsense" })).error).toContain("invalid_parameter: role");
    expect((await lookup({ agent: "claude", path: s.main, query: "(", regex: true, probes: [P({ before: "ghost" })] })).error).toContain("invalid_regex");
  });
});
