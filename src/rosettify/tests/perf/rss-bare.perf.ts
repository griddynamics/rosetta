/**
 * Perf gate G-perf, bare loop (readLines + JSON.parse, nothing retained). NFR-TRNS-0002.AC1.
 * Assertion of record: maxRSS(184 MB) / maxRSS(18 MB) <= 1.5, each measured in a child process.
 * Supplementary (stricter, not in the requirement): heapUsed after gc() minus the idle baseline is
 * <= HEAP_BOUND_MB, and delta(184) <= 2 * delta(18) + 8 MB.
 * Negative control: a variant that retains ~10% of the parsed records MUST fail the supplementary check.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as os from "node:os";
import { createLargeSession, removeLargeSession, type LargeSession } from "../fixtures/transcript/large.js";
import { runBareChild, runIdleChild, MB, type ChildReport } from "./rss-harness.js";

const SMALL_BYTES = 18 * MB;
const LARGE_BYTES = 184 * MB;
const THREADS = 98;
/**
 * Absolute bound on post-gc heap growth over the idle baseline, in MB, for the bare loop (S0 sets it;
 * recorded in S0-handoff.md). Measured bare delta at 184 MB is about 0.5 MB; 8 MB leaves >10x margin
 * and is below the ~19 MB the 10% negative control retains. The 32 MB default in SPECS §9 stays for
 * the extract/dig/lookup runs, which hold O(turns) state.
 */
export const HEAP_BOUND_MB = 8;
const HEAP_SLACK_MB = 8;
const RSS_RATIO_MAX = 1.5;

const mb = (n: number): number => Math.round((n / MB) * 100) / 100;

interface Supplementary {
  ok: boolean;
  deltaSmallMb: number;
  deltaLargeMb: number;
  failures: string[];
}

function supplementary(idle: ChildReport, small: ChildReport, large: ChildReport): Supplementary {
  const deltaSmall = small.heapUsed - idle.heapUsed;
  const deltaLarge = large.heapUsed - idle.heapUsed;
  const failures: string[] = [];
  if (deltaLarge > HEAP_BOUND_MB * MB) failures.push(`absolute: ${mb(deltaLarge)} MB > ${HEAP_BOUND_MB} MB`);
  if (deltaLarge > 2 * deltaSmall + HEAP_SLACK_MB * MB) {
    failures.push(`growth: ${mb(deltaLarge)} MB > 2 * ${mb(deltaSmall)} + ${HEAP_SLACK_MB} MB`);
  }
  return { ok: failures.length === 0, deltaSmallMb: mb(deltaSmall), deltaLargeMb: mb(deltaLarge), failures };
}

describe("bare read + parse loop, NFR-TRNS-0002", () => {
  let small: LargeSession;
  let large: LargeSession;
  let idle: ChildReport;

  beforeAll(() => {
    small = createLargeSession({ threads: THREADS, targetBytes: SMALL_BYTES });
    large = createLargeSession({ threads: THREADS, targetBytes: LARGE_BYTES });
    idle = runIdleChild();
    // eslint-disable-next-line no-console
    console.log(
      `machine: ${os.cpus()[0]?.model}, ${os.cpus().length} cores, ${Math.round(os.totalmem() / 1024 ** 3)} GB RAM, ` +
        `${os.type()} ${os.release()}, node ${process.version}`,
    );
    console.log(
      `fixtures: small ${mb(small.bytes)} MB / ${small.lines} lines / ${small.files.length} files; ` +
        `large ${mb(large.bytes)} MB / ${large.lines} lines / ${large.files.length} files`,
    );
  });

  afterAll(() => {
    if (small) removeLargeSession(small);
    if (large) removeLargeSession(large);
  });

  it("NFR-TRNS-0002.AC1: maxRSS ratio <= 1.5 and heap check holds", () => {
    const rs = runBareChild(small.files);
    const rl = runBareChild(large.files);
    const ratio = rl.maxRSSKb / rs.maxRSSKb;
    const sup = supplementary(idle, rs, rl);
    console.log(
      `RSS idle ${mb(idle.maxRSSKb * 1024)} MB | 18 MB run ${mb(rs.maxRSSKb * 1024)} MB | 184 MB run ${mb(rl.maxRSSKb * 1024)} MB | ratio ${ratio.toFixed(3)} (max ${RSS_RATIO_MAX})`,
    );
    console.log(
      `heapUsed after gc: idle ${mb(idle.heapUsed)} MB | 18 MB ${mb(rs.heapUsed)} MB | 184 MB ${mb(rl.heapUsed)} MB | delta18 ${sup.deltaSmallMb} MB | delta184 ${sup.deltaLargeMb} MB (bound ${HEAP_BOUND_MB} MB, growth 2x+${HEAP_SLACK_MB} MB)`,
    );
    expect(rs.lines).toBe(small.lines);
    expect(rl.lines).toBe(large.lines);
    expect(rs.bad).toBe(0);
    expect(rl.bad).toBe(0);
    expect(ratio).toBeLessThanOrEqual(RSS_RATIO_MAX);
    expect(sup.failures).toEqual([]);
  });

  it("negative control: retaining ~10% of records fails the supplementary check", () => {
    const rs = runBareChild(small.files, 10);
    const rl = runBareChild(large.files, 10);
    const sup = supplementary(idle, rs, rl);
    console.log(
      `negative control: kept ${rs.kept} / ${rl.kept} records, delta18 ${sup.deltaSmallMb} MB, delta184 ${sup.deltaLargeMb} MB, ` +
        `supplementary check FAILED as required: ${sup.failures.join("; ")}`,
    );
    expect(sup.ok).toBe(false);
    expect(sup.failures.some((f) => f.startsWith("absolute"))).toBe(true);
    expect(sup.failures.some((f) => f.startsWith("growth"))).toBe(true);
  });
});
