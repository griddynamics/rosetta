#!/usr/bin/env node
/**
 * Dev runner (not a test): dig and lookup over a real session through the built `dist/`; prints COUNTS AND SIZES only, no session text.
 *   node tests/dev/run-dig-lookup.mjs <agent> <main-file> [out.json]
 * Run `npm run build` first. Read-only on the session.
 * lookup check: a marker is picked from instruction-text fields (the most widely repeated 32-character prefix); the threads whose raw
 * lines hold it (independent walk of the raw JSON with the table's exclude and instruction paths) are compared with the threads lookup reports.
 */
import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [agent, file, out] = process.argv.slice(2);
const dist = resolve(new URL("../../dist/commands/transcript/", import.meta.url).pathname);
const load = (p) => import(pathToFileURL(resolve(dist, p)).href);
const { resolveParams } = await load("params.js");
const { openSession } = await load("session/files.js");
const { cmdDig } = await load("dig.js");
const { cmdLookup } = await load("lookup.js");
const { cmdExtract } = await load("extract.js");
const { aliasesFor } = await load("engine/threads.js");
const { mainThreadOf } = await load("engine/run.js");

const mk = (sub, extra) => resolveParams({ subcommand: sub, agent, path: file, ...extra }, sub);
const size = (env) => Buffer.byteLength(JSON.stringify(env.result));
const opened = await openSession(mk("extract", {}));
const { discovered, resolved } = opened;
const table = resolved.dialect.table;
const mainId = mainThreadOf(discovered);
const aliases = aliasesFor(discovered.threads.map((t) => t.nativeId).filter((x) => x !== mainId));
const aliasOf = (id) => (id === mainId ? "main" : aliases.get(id));
const report = { agent, threads: discovered.threads.length, files: discovered.files.length, dig: [], lookup: [] };

// ---- dig: default budget, whole thread, sample of threads (main, first, middle, last subagent in thread order)
const ex = await cmdExtract(mk("extract", { sections: "threads" }));
const rows = ex.result.threads;
const pick = new Set([0, 1, Math.floor(rows.length / 2), rows.length - 1].filter((i) => i >= 0 && i < rows.length));
for (const i of pick) {
  const alias = rows[i].alias;
  for (const level of ["truncated", "full"]) {
    const t0 = Date.now();
    const env = await cmdDig(mk("dig", { area: alias, level }));
    report.dig.push({ alias: alias === "main" ? "main" : `t${i}`, level, ok: env.ok, bytes: env.ok ? size(env) : 0, entries: env.ok ? env.result.entries.length : 0, next: env.ok && env.result.next !== undefined, missing: env.ok ? env.result.missing.length : 0, warnings: env.ok ? env.result.warnings.length : 0, ms: Date.now() - t0, over30k: env.ok && size(env) > 30000, budget: 32000 });
  }
}

// ---- lookup: instruction-text marker versus raw presence per thread
const excluded = new Set(table.exclude.truncated);
const ips = table.instructionPaths;
const covered = (p) => ips.some((ip) => p === ip || p.startsWith(ip + ".") || p.startsWith(ip + "[]"));
function* strings(v, path, inEx) {
  if (typeof v === "string") { yield [path, v, inEx]; return; }
  if (v === null || typeof v !== "object") return;
  if (Array.isArray(v)) { for (const x of v) yield* strings(x, path + "[]", inEx); return; }
  for (const [k, x] of Object.entries(v)) { const p = path === "" ? k : path + "." + k; yield* strings(x, p, inEx || excluded.has(p)); }
}
const fileThread = new Map();
for (const t of discovered.threads) for (const fi of t.files) fileThread.set(fi, t.nativeId);
async function scan(fn) {
  for (const f of discovered.files) {
    const owner = fileThread.get(f.index) ?? f.thread;
    const rl = createInterface({ input: createReadStream(f.path), crlfDelay: Infinity });
    for await (const line of rl) {
      let rec; try { rec = JSON.parse(line); } catch { continue; }
      fn(owner, rec);
    }
  }
}
// pass 1: marker = most widely repeated 32-char prefix of instruction-path strings (by distinct threads)
const prefixThreads = new Map();
await scan((owner, rec) => {
  for (const [p, s] of strings(rec, "", false)) {
    if (!covered(p) || s.length < 64) continue;
    const k = s.slice(0, 32);
    let set = prefixThreads.get(k); if (!set) prefixThreads.set(k, (set = new Set())); set.add(owner);
  }
});
const ranked = [...prefixThreads.entries()].sort((a, b) => b[1].size - a[1].size);
const markers = [];
if (ranked[0]) markers.push({ name: "instruction-text marker", text: ranked[0][0] });
markers.push({ name: "skill marker", text: "Base directory for this skill" });
for (const m of markers) {
  const expected = new Set(); const rawAny = new Set(); let excludedOnly = 0;
  await scan((owner, rec) => {
    for (const [p, s, inEx] of strings(rec, "", false)) {
      if (!s.toLowerCase().includes(m.text.toLowerCase())) continue;
      rawAny.add(owner);
      if (!inEx || covered(p)) expected.add(owner); else excludedOnly += 1;
    }
  });
  const t0 = Date.now();
  const env = await cmdLookup(mk("lookup", { query: m.text, max_matches: 1000000 }));
  const got = new Set(env.result.matches.map((x) => x.ref.split(":")[0]));
  const exp = new Set([...expected].map(aliasOf));
  const missingThreads = [...exp].filter((a) => !got.has(a)).length;
  const extraThreads = [...got].filter((a) => !exp.has(a)).length;
  const dflt = await cmdLookup(mk("lookup", { query: m.text }));
  report.lookup.push({ name: m.name, defaultBytes: size(dflt), defaultMatches: dflt.result.matches.length, rawThreads: rawAny.size, expectedThreads: exp.size, foundThreads: got.size, missingThreads, extraThreads, total: env.result.total, excludedOnlyHits: excludedOnly, bytes: size(env), ms: Date.now() - t0 });
}
// ---- persisted tool output (claude): entries whose result points under a tool-results folder
if (agent === "claude") {
  const hits = await cmdLookup(mk("lookup", { query: "^/[^ ]*/tool-results/[^/ ]+$", regex: true, max_matches: 1000 }));
  const refs = [...new Set(hits.result.matches.filter((x) => x.path.includes("persistedOutputPath")).map((x) => x.ref))];
  const env = refs.length > 0 ? await cmdDig(mk("dig", { area: refs, level: "full", include_tool_results: true, budget_bytes: 100000000 })) : undefined;
  const po = env?.result.entries.map((e) => e.persisted_output).filter(Boolean) ?? [];
  report.persisted = { pointers: refs.length, entries: env?.result.entries.length ?? 0, read: po.filter((x) => x.read).length, notRead: po.filter((x) => !x.read).length, unreadableWarnings: env?.result.warnings.filter((w) => w.code === "sidecar_unreadable").reduce((n, w) => n + (w.count ?? 1), 0) ?? 0, bytes: env ? size(env) : 0 };
}
const text = JSON.stringify(report, null, 1);
if (out) writeFileSync(out, text); else console.log(text);
