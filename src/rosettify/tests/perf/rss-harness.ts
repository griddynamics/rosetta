/**
 * Child-process RSS/heap harness for perf gates. NFR-TRNS-0002.
 * Children import the built `dist/` (run `npm run build` first; `pretest:perf` does).
 * Each child reports `process.resourceUsage().maxRSS` (KB) and `heapUsed` after two `gc()` calls
 * (child runs with --expose-gc).
 */
import { spawnSync } from "node:child_process";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PKG_ROOT = path.resolve(HERE, "..", "..");
export const DIST_DIR = path.join(PKG_ROOT, "dist");

export interface ChildReport {
  maxRSSKb: number;
  heapUsed: number;
  lines?: number;
  bytes?: number;
  kept?: number;
  [k: string]: unknown;
}

/**
 * Run `body` as ES-module code inside a fresh `node --expose-gc` child.
 * Available in `body`: `DIST` (file URL prefix of dist/, ends with "/"), `args` (string[]).
 * `body` may `await`, and must return `{ extra?: object, keep?: unknown[] }`; `keep` stays referenced
 * through the post-run gc so retained data is counted in `heapUsed`.
 */
export function runChild(body: string, args: string[] = []): ChildReport {
  const dist = pathToFileURL(DIST_DIR + path.sep).href;
  const source = `
const DIST = ${JSON.stringify(dist)};
const args = process.argv.slice(1);
const __r = await (async () => { ${body} })();
globalThis.gc(); globalThis.gc();
const __kept = __r && Array.isArray(__r.keep) ? __r.keep.length : 0;
process.stdout.write(JSON.stringify({
  ...(__r && __r.extra ? __r.extra : {}),
  kept: __kept,
  maxRSSKb: process.resourceUsage().maxRSS,
  heapUsed: process.memoryUsage().heapUsed,
}));
`;
  const res = spawnSync(process.execPath, ["--expose-gc", "--input-type=module", "-e", source, ...args], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (res.status !== 0) {
    throw new Error(`perf child failed (status ${res.status}): ${res.stderr.slice(0, 2000)}`);
  }
  return JSON.parse(res.stdout) as ChildReport;
}

/** Idle baseline: loads the reader module, does nothing. */
export function runIdleChild(): ChildReport {
  return runChild(`await import(DIST + "commands/transcript/session/line-reader.js"); return {};`);
}

/**
 * Bare loop: readLines + JSON.parse on every line of every file; nothing retained.
 * `retainEvery` > 0 keeps every Nth parsed record (negative control; 10 keeps ~10%).
 */
export function runBareChild(files: string[], retainEvery = 0): ChildReport {
  return runChild(
    `const { readLines } = await import(DIST + "commands/transcript/session/line-reader.js");
     const retainEvery = ${retainEvery};
     const keep = [];
     let lines = 0, bytes = 0, bad = 0;
     for (const f of args) {
       for await (const l of readLines(f)) {
         lines++; bytes += l.text.length;
         try { const rec = JSON.parse(l.text); if (retainEvery > 0 && lines % retainEvery === 0) keep.push(rec); }
         catch { bad++; }
       }
     }
     return { extra: { lines, bytes, bad }, keep };`,
    files,
  );
}

/**
 * Extract in a child with a live-heap sampler: every `every` records the child forces gc() and records heapUsed;
 * `peakHeap` is the largest sample (also after the engine and after the overview). Runs the same stages as `cmdExtract`
 * (open, engine `full`, overview) with a sink on the engine; nothing but the sampler differs.
 */
export function runSampledExtractChild(file: string, every = 2000): ChildReport {
  return runChild(
    `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { openSession } = await import(DIST + "commands/transcript/session/files.js");
     const { runEngine } = await import(DIST + "commands/transcript/engine/run.js");
     const { WarningSink } = await import(DIST + "commands/transcript/engine/warnings.js");
     const { buildOverview, effectiveTable } = await import(DIST + "commands/transcript/engine/overview.js");
     const p = resolveParams({ subcommand: "extract", agent: "claude", path: args[0] }, "extract");
     const o = await openSession(p);
     let n = 0, samples = 0, peak = 0;
     const sample = () => { globalThis.gc(); peak = Math.max(peak, process.memoryUsage().heapUsed); samples++; };
     const sink = { onEntry() { if (++n % ${every} === 0) sample(); } };
     const out = await runEngine({ dialect: o.resolved.dialect, session: o.discovered, params: p, warnings: new WarningSink(), profile: "full", sinks: [sink] });
     sample();
     const r = buildOverview({ state: out.state, files: out.files, params: p, table: effectiveTable(o.resolved.dialect.table, p), sessionId: o.resolved.sessionId, dialectId: o.resolved.dialect.id });
     sample();
     return { extra: { records: n, samples, peakHeap: peak }, keep: [r] };`,
    [file],
  );
}

export const MB = 1024 * 1024;
