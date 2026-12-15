#!/usr/bin/env node
/**
 * Dev runner (not a test): runs the transcript engine over a real session through the built `dist/`
 * and writes analyzer counts (no session text) as JSON. Usage:
 *   node tests/dev/run-engine.mjs <agent> <main-file> [out.json] [--meta] [--top-n N]
 * Run `npm run build` first. Read-only on the session.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && !(all[i - 1] ?? "").startsWith("--top") && !(all[i - 1] ?? "").startsWith("--path"));
const [agent, file, out] = args;
if (!agent || !file) {
  console.error("usage: run-engine.mjs <agent> <main-file> [out.json] [--meta] [--top-n N]");
  process.exit(2);
}
const dist = resolve(new URL("../../dist/commands/transcript/", import.meta.url).pathname);
const load = (p) => import(pathToFileURL(resolve(dist, p)).href);
const { resolveParams } = await load("params.js");
const { openSession } = await load("session/files.js");
const { runEngine } = await load("engine/run.js");
const { WarningSink } = await load("engine/warnings.js");

const topIdx = process.argv.indexOf("--top-n");
const pcIdx = process.argv.indexOf("--path-classes");
const input = { ...(pcIdx > 0 ? { path_classes: JSON.parse(process.argv[pcIdx + 1]) } : {}), subcommand: "extract", agent, path: file, include_subagent_meta: process.argv.includes("--meta"), ...(topIdx > 0 ? { top_n: Number(process.argv[topIdx + 1]) } : {}) };
const params = resolveParams(input, "extract");
const opened = await openSession(params);
if (opened.code) { console.error(opened.code, opened.detail); process.exit(1); }
const { resolved, discovered } = opened;
const warnings = new WarningSink();
for (const w of discovered.warnings) warnings.add({ ...w, key: w.message });
const t0 = process.hrtime.bigint();
const o = await runEngine({ dialect: resolved.dialect, session: discovered, params, warnings });
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
const st = o.state;
const sum = (f) => st.threads.reduce((n, t) => n + f(t), 0);
const tok = (t) => t.tokens.reduce((a, u) => ({ input: a.input + (u.input ?? 0), cache_read: a.cache_read + (u.cache_read ?? 0), cache_write: a.cache_write + (u.cache_write ?? 0), output: a.output + (u.output ?? 0) }), { input: 0, cache_read: 0, cache_write: 0, output: 0 });
const mapObj = (m) => Object.fromEntries([...m].sort());
const arr = (m) => [...m.values()].map((x) => ({ ...x, methods: x.methods ? [...x.methods] : undefined, refs: x.refs?.map((r) => `${r.thread.slice(0, 8)}:${r.pos}`) }));
const bucket = (b) => ({ files: arr(b.files), tools: arr(b.tools), skillsLoaded: arr(b.skillsLoaded), skillsAvailable: b.skillsAvailable, rules: arr(b.rules), hooks: arr(b.hooks), web: arr(b.web), mcp: arr(b.mcp), spawns: b.spawns, injected: [...b.injected], messages: { sent: b.messages.sent, received: b.messages.received, peers: [...b.messages.peers] }, toolOutputChars: b.toolOutputChars });
const result = {
  elapsed_ms: Math.round(ms), mainId: st.mainId, models: st.models, versions: st.versions, start: st.start, end: st.end, wallS: st.wallS,
  copiedRecords: st.copiedRecords,
  threads: st.threads.map((t) => ({
    id: t.nativeId, isMain: t.isMain, parent: t.parent, unlinked: t.unlinked, spawnRef: t.spawnRef, role: t.role, models: t.models, turns: t.turns.length,
    modelCalls: t.modelCalls, tokens: tok(t), peak: t.peakContext, toolCalls: t.toolCalls, failed: t.failedCalls, apiErrors: t.apiErrors, gaps: t.gaps.length,
    longestGap: t.gaps.reduce((m, g) => Math.max(m, g.s), 0), compactions: t.compactions, msgsSent: t.msgsSent, msgsReceived: t.msgsReceived,
    copied: t.copied, spanS: t.spanS, cacheReadShare: t.cacheReadShare, outputChars: t.outputChars, time: t.time, lastText: t.lastText,
    turnsDetail: t.turns.map((u) => ({ first: u.firstPos, durationS: u.durationS, status: u.status, last: u.lastPos, origin: u.origin, injected: u.injected, modelCalls: u.modelCalls, calls: u.calls.length, assistantTexts: u.assistantTexts, spawned: u.spawned.length })),
  })),
  totals: { threads: st.threads.length, modelCalls: sum((t) => t.modelCalls), toolCalls: sum((t) => t.toolCalls), failed: sum((t) => t.failedCalls.count) },
  stats: st.stats ? { counts: st.stats.counts, facets: Object.fromEntries(Object.entries(st.stats.facets).map(([k, v]) => [k, mapObj(v)])) } : undefined,
  diag: st.diag ? { notRecorded: st.diag.notRecorded, contextJumps: st.diag.contextJumps, cache: st.diag.cache, repetition: st.diag.repetition, interventions: st.diag.interventions, ledger: st.diag.ledger, outcome: st.diag.outcome, signatures: st.diag.signatures, delegation: st.diag.delegation, waitUserS: st.diag.waitUserS } : undefined,
  instructionsSummary: st.diag?.instructions ? [...st.diag.instructions.threads].map(([k, v]) => [k, v.kindCounts, v.duplicates.length]) : undefined,
  noHookContext: st.diag?.instructions?.noHookContext,
  aggregates: st.aggregates ? { session: bucket(st.aggregates.session), threads: Object.fromEntries([...st.aggregates.threads].map(([k, b]) => [k, bucket(b)])) } : undefined,
  warnings: warnings.list(),
  files: o.files.map((f) => ({ bytes: f.bytes, lines: f.lines })),
};
const text = JSON.stringify(result, (_k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v), 1);
if (out) writeFileSync(out, text);
else console.log(text);
