/** A field of a metric the format does not record is absent from every extract section, never 0. FR-TRNS-0070, 0074. */
import { afterAll, describe, expect, it } from "vitest";
import { buildSessions, call, keysOf } from "./helpers.js";

/** Output keys that carry each metric (a key named here must not appear anywhere once the metric is reported not recorded). */
const FIELDS: Record<string, string[]> = {
  model_calls: ["model_calls"],
  per_call_failures: ["failed", "failed_calls"],
  tokens: ["tokens"],
  hooks: ["hooks", "hook_runs"],
};

const sessions = buildSessions();
afterAll(() => sessions.forEach((s) => s.cleanup()));

/** Keys of the whole result except the diagnostics lists, which hold their own (always listed, possibly empty) entries. */
const nonDiagnostic = (r: Record<string, unknown>): Set<string> => {
  const { diagnostics: _d, warnings: _w, ...rest } = r;
  return keysOf(rest);
};

describe("no field of a not-recorded metric, on every agent (F2)", () => {
  for (const s of sessions) {
    for (const [name, extra] of [["default", {}], ["cut to 500 bytes", { budget_bytes: 500 }]] as const) {
      it(`${s.label}, ${name}`, async () => {
        const r = await call({ subcommand: "extract", agent: s.agent, path: s.path, ...extra });
        expect(r.ok).toBe(true);
        const result = r.result as { warnings: Array<{ code: string; message: string }>; stats?: Record<string, unknown> };
        const missing = result.warnings.filter((w) => w.code === "not_recorded").map((w) => w.message.split(" ")[0] as string);
        const keys = nonDiagnostic(r.result as Record<string, unknown>);
        for (const m of missing) for (const k of FIELDS[m] ?? []) expect(keys.has(k), `${m} reported, but "${k}" is present`).toBe(false);
        if (missing.includes("per_call_failures")) expect(result.stats?.failure_runs).toBeUndefined();
      });
    }
  }
  it("at least one agent reports each checked metric not recorded (the check is not vacuous)", async () => {
    const seen = new Set<string>();
    for (const s of sessions) {
      const r = await call({ subcommand: "extract", agent: s.agent, path: s.path });
      for (const w of (r.result as { warnings: Array<{ code: string; message: string }> }).warnings) if (w.code === "not_recorded") seen.add(w.message.split(" ")[0] as string);
    }
    for (const m of Object.keys(FIELDS)) expect(seen.has(m), m).toBe(true);
  });
});
