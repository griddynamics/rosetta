/**
 * File scopes of the stats (FR-TRNS-0102): read, written and deleted files counted per scope (native, format, patch,
 * shell), so a native-only count never has to be told apart from the all-method totals `all_methods`.
 */
import type { FileScopeCounts, FileScopes } from "../output-types.js";
import type { AggBucket, FileScope, ScopedFile } from "./aggregates.js";

/** Paths listed for the most read count (ties). */
const TOP_PATHS = 3;

function countsOf(items: readonly ScopedFile[], withZeros: boolean): FileScopeCounts | undefined {
  const reads = items.filter((x) => x.group === "read");
  const written = items.filter((x) => x.group === "written");
  const deleted = items.filter((x) => x.group === "deleted");
  if (!withZeros && reads.length + written.length + deleted.length === 0) return undefined;
  const out: FileScopeCounts = {
    reads: reads.reduce((n, x) => n + x.count, 0), distinct_read: reads.length,
    written: written.reduce((n, x) => n + x.count, 0), distinct_written: written.length,
    deleted: deleted.length,
  };
  if (reads.length > 0) {
    // count descending, ties in first-seen order (stable sort)
    const ranked = [...reads].sort((a, b) => b.count - a.count);
    const max = ranked[0]!.count;
    const atMax = ranked.filter((x) => x.count === max);
    out.most_read = { count: max, files_at_max: atMax.length, paths: atMax.slice(0, TOP_PATHS).map((x) => x.path) };
  }
  return out;
}

/** Scope counts of `session`; the subagent written split when `main` and `others` are given (session scope only). */
export function fileScopesOf(session: AggBucket, main?: AggBucket, others: readonly AggBucket[] = []): FileScopes {
  const by = new Map<FileScope, ScopedFile[]>();
  for (const it of session.scoped.values()) (by.get(it.scope) ?? by.set(it.scope, []).get(it.scope)!).push(it);
  const native = countsOf(by.get("native") ?? [], true)!;
  const anyWritten = new Set([...session.scoped.values()].filter((x) => x.group === "written").map((x) => x.path));
  const zero = (sc: FileScope): FileScopeCounts => countsOf(by.get(sc) ?? [], true)!;
  const shell = zero("shell");
  // shell operands per source, so a question about some verbs only (cat, head, tail; redirects with or without appends) has its own count
  if (session.shellSources.size > 0) {
    shell.by_source = Object.fromEntries([...session.shellSources].map(([k, m]) => [k, { ops: [...m.values()].reduce((n, x) => n + x, 0), distinct: m.size }]));
  }
  const out: FileScopes = { native, format: zero("format"), patch: zero("patch"), shell, distinct_written_any: anyWritten.size };
  native.cross_thread_reads = (by.get("native") ?? []).filter((x) => x.group === "read" && (x.threads?.size ?? 0) > 1).length;
  if (others.length > 0) {
    // files a thread's own write tools wrote: native and patch scopes (an apply-patch tool's input names its files)
    const writtenOf = (b: AggBucket): Set<string> => new Set([...b.scoped.values()].filter((x) => (x.scope === "native" || x.scope === "patch") && x.group === "written").map((x) => x.path));
    const sub = new Set<string>();
    for (const b of others) for (const p of writtenOf(b)) sub.add(p);
    const mainSet = main ? writtenOf(main) : new Set<string>();
    native.subagents_distinct_written = sub.size;
    native.subagents_written_also_by_main = [...sub].filter((p) => mainSet.has(p)).length;
  }
  return out;
}
