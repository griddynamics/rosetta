/**
 * dig pass 2 (FR-TRNS-0091, 0022.AC2, 0030): reads the entries of the index from their recorded offsets, never past the
 * length pass 1 fixed for the file, renders each at the level and stops between entries before `budget_bytes` of the whole
 * serialized result would be exceeded. Nothing is cut at any level: a first entry that alone is over the budget is paged
 * (engine/entry-parts.ts) and `part` picks the page; `next` with `next_part` names the call that continues (FR-TRNS-0091, 0100).
 */
import { basename } from "node:path";
import type { Dialect } from "../dialects/types.js";
import type { DigEntry, DigResult, Omission } from "../output-types.js";
import { readLines, type Line } from "../session/line-reader.js";
import type { AreaItem, Params, SessionFile, Warnings } from "../types.js";
import { nextArea } from "./area.js";
import { partsOf } from "./entry-parts.js";
import type { DigIndex, IndexEntry } from "./dig-index.js";
import { OmissionTally, render } from "./render.js";

export interface EmitSpec {
  dialect: Dialect;
  params: Params;
  items: readonly AreaItem[];
  index: DigIndex;
  warnings: Warnings;
  level: "truncated" | "full";
}

function mergeOmissions(a: readonly Omission[], b: readonly Omission[]): Omission[] {
  const by = new Map<string, Omission>();
  for (const o of [...a, ...b]) {
    const id = `${o.type}\u0000${o.path}`;
    const have = by.get(id);
    if (have) have.count += o.count;
    else by.set(id, { ...o });
  }
  return [...by.values()];
}

const bytes = (v: unknown): number => Buffer.byteLength(JSON.stringify(v));

/** Reads index entries in order; one open window per file while the lines keep ascending. */
class EntryReader {
  private cur?: { file: number; gen: AsyncGenerator<Line>; line: number };
  /** Kept for the whole call: what a dialect replayed to answer `recordAt`. */
  private readonly memo = new Map<string, unknown>();

  constructor(private readonly index: DigIndex) {}

  async record(x: IndexEntry, dialect: Dialect): Promise<unknown | undefined> {
    const file = this.index.session.files.find((f) => f.index === x.file) as SessionFile;
    // a dialect that builds its entries itself (copilot-vscode replay) gives the record of a position (FR-TRNS-0042, 0091)
    if (dialect.recordAt) {
      try {
        return await dialect.recordAt(file, x.pos, this.memo);
      } catch {
        return undefined;
      }
    }
    const path = file.path;
    if (!this.cur || this.cur.file !== x.file || this.cur.line >= x.line) {
      await this.close();
      const end = this.index.ends.get(x.file) as number;
      this.cur = { file: x.file, gen: readLines(path, { start: x.offset, end, startLine: x.line }), line: x.line - 1 };
    }
    for (;;) {
      const n = await this.cur.gen.next();
      if (n.done) return undefined;
      this.cur.line = n.value.line;
      if (n.value.line < x.line) continue;
      if (n.value.line > x.line) return undefined;
      try {
        return JSON.parse(n.value.text) as unknown;
      } catch {
        return undefined;
      }
    }
  }

  async close(): Promise<void> {
    await this.cur?.gen.return(undefined);
    this.cur = undefined;
  }
}

async function persistedOf(spec: EmitSpec, x: IndexEntry, tally: OmissionTally, ref: string): Promise<DigEntry["persisted_output"] | undefined> {
  const { dialect, params, index, level } = spec;
  if (!params.include_tool_results || !x.persisted) return undefined;
  const path = x.persisted.path;
  try {
    const got = await dialect.readPersisted?.(index.session, path);
    if (got && !got.read && got.large) {
      spec.warnings.add({
        code: "anomaly", key: "persisted-output-large", count: 1, first_ref: ref,
        message: "a persisted tool output file is over the size cap; it is described, not read",
      });
      return { path, read: false, text: { $descriptor: { kind: "text", ...got.large, ref } } };
    }
    if (!got?.read) return { path, read: false };
    const ctx = { level, table: dialect.table, params, ref, type: x.type, omissions: tally, path: "persisted_output" };
    return { path, read: true, text: render(got.text, ctx) };
  } catch {
    spec.warnings.add({
      code: "sidecar_unreadable", key: "persisted-output", count: 1,
      message: "a persisted tool output file is missing or unreadable; its entries carry the pointer only",
    });
    return { path, read: false };
  }
}

export async function emitDig(spec: EmitSpec): Promise<DigResult> {
  const { dialect, params, items, index, warnings, level } = spec;
  const flat: Array<{ x: IndexEntry; group: number }> = index.groups.flatMap((g, group) => g.map((x) => ({ x, group })));
  const nextOf = (k: number): string | undefined => {
    const at = flat[k];
    return at === undefined
      ? undefined
      : nextArea(items.slice(at.group), { thread: at.x.alias, pos: at.x.pos }, index.lastPos.get(at.x.thread));
  };
  const entries: DigEntry[] = [];
  const omissions = new OmissionTally();
  let entryBytes = 0;
  let next: string | undefined;
  let nextPart: number | undefined;
  const reader = new EntryReader(index);
  const shell = (omitted: unknown, nxt: string | undefined): number =>
    bytes({ entries: [], omitted, missing: index.missing, ...(nxt !== undefined ? { next: nxt } : {}), warnings: warnings.list() });
  try {
    for (let k = 0; k < flat.length; k++) {
      const { x } = flat[k] as { x: IndexEntry };
      const record = await reader.record(x, dialect);
      if (record === undefined || typeof record !== "object" || record === null) {
        warnings.add({
          code: "anomaly", key: "dig-unreadable-line", count: 1, first_ref: `${x.alias}:${x.pos}`,
          message: "an entry located in the first pass could not be read again; it is left out",
        });
        continue;
      }
      const tally = new OmissionTally();
      const ref = `${x.alias}:${x.pos}`;
      const rendered = render(record, { level, table: dialect.table, params, ref, type: x.type, omissions: tally }) as Record<string, unknown>;
      const persisted = await persistedOf(spec, x, tally, ref);
      const de: DigEntry = {
        ref, type: x.type,
        ...(x.role !== undefined ? { role: x.role } : {}),
        ...(x.partner !== undefined ? { pair: x.partner } : {}),
        ...(x.tool !== undefined ? { tool: x.tool } : {}),
        ...(x.artifacts ? { artifacts: x.artifacts } : {}),
        ...(x.copied !== undefined ? { copied: x.copied } : {}),
        ...(x.copiedUnowned ? { copied_unowned: true as const } : {}),
        ...(x.copiedHeuristic ? { copied_heuristic: true as const } : {}),
        ...(persisted ? { persisted_output: persisted } : {}),
        // a position that is not the file line (codex ordinals, VS Code request indexes) also names file and line (FR-TRNS-0042)
        ...(x.pos !== String(x.line) ? { file_line: `${basename(index.session.files.find((f) => f.index === x.file)?.path ?? "")}:L${x.line}` } : {}),
        record: rendered,
      };
      const merged = mergeOmissions(omissions.list(), tally.list());
      const nxt = nextOf(k + 1);
      const total = shell(merged, nxt) + entryBytes + bytes(de) + entries.length;
      if (entries.length > 0 && total > params.budget_bytes) {
        next = nextOf(k);
        break;
      }
      // the first entry alone over the budget is paged, never cut: `part` picks the page, the last page moves on
      if (entries.length === 0 && (total > params.budget_bytes || params.part > 1)) {
        const paged = pagedEntry(de, persisted, rendered, params, shell(merged, nextOf(k) ?? ref) + PART_ROOM);
        if (paged) {
          const n = Math.min(params.part, paged.length);
          if (params.part > paged.length) {
            warnings.add({ code: "anomaly", key: "dig-part-beyond", count: 1, first_ref: ref, message: `part ${params.part} is past the ${paged.length} parts of this entry; the last part is shown` });
          }
          entries.push(paged[n - 1]!);
          omissions.addAll(tally.list());
          if (n < paged.length) {
            next = nextOf(k);
            nextPart = n + 1;
          } else next = nxt;
          break;
        }
      }
      entries.push(de);
      entryBytes += bytes(de);
      omissions.addAll(tally.list());
    }
  } finally {
    await reader.close();
  }
  return {
    entries, omitted: omissions.list(), missing: index.missing, ...(next !== undefined ? { next } : {}),
    ...(nextPart !== undefined ? { next_part: nextPart } : {}), warnings: warnings.list(),
  };
}

/** Bytes kept free in a part for its `part` field, `next` and `next_part`. */
const PART_ROOM = 400;

/**
 * The parts of an entry over the budget: each part keeps the entry's small fields and holds the next leaves of its
 * record (and persisted output) under `record`, keyed by path. Undefined when the entry fits in one part.
 */
function pagedEntry(de: DigEntry, persisted: DigEntry["persisted_output"] | undefined, rendered: Record<string, unknown>, params: Params, fixed: number): DigEntry[] | undefined {
  const { record: _r, persisted_output: _p, ...head } = de;
  const room = Math.max(1_000, params.budget_bytes - fixed - bytes(head) - 40);
  const parts = partsOf({ record: rendered, ...(persisted ? { persisted_output: persisted } : {}) }, room);
  if (parts.length === 1 && params.part === 1) return undefined;
  return parts.map((record, i) => ({ ...head, part: { n: i + 1, of: parts.length }, record }));
}
