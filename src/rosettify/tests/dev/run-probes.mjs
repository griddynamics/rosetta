#!/usr/bin/env node
/**
 * Dev runner (not a test): lookup with a probe file over a real session through the built `dist/`; prints COUNTS AND SIZES only
 * (verdict counts, result bytes, per-probe verdict and count), never session text. Read-only on the session.
 *   node tests/dev/run-probes.mjs <agent> <main-file> <probes.json> [out.json]
 * Run `npm run build` first.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [agent, file, probes, out] = process.argv.slice(2);
const dist = resolve(new URL("../../dist/commands/transcript/", import.meta.url).pathname);
const { transcriptToolDef } = await import(pathToFileURL(resolve(dist, "index.js")).href);
const t0 = Date.now();
const env = await transcriptToolDef.run({ subcommand: "lookup", agent, path: file, probes });
if (!env.ok) {
  console.log(JSON.stringify({ ok: false, error: String(env.error).slice(0, 120) }));
  process.exit(1);
}
const r = env.result;
const report = {
  agent, ok: true, ms: Date.now() - t0, bytes: Buffer.byteLength(JSON.stringify(r)), summary: r.probe_summary,
  rows: r.probes.map((p) => ({ id: p.id, verdict: p.verdict, count: p.count, threads: p.threads.length, order: p.order ? (p.order.per_thread ? "per_thread" : "refs") : undefined, reason: p.reason })),
  warnings: r.warnings.map((w) => w.code),
};
if (out) writeFileSync(out, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
