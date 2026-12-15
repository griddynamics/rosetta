/**
 * Dedupe collector for warnings (FR-TRNS-0037, 0064, 0070). Pure.
 * One warning per (code, key). A repeat keeps the first message and first ref and, when either
 * side carries a count, adds the counts (a side without count is 1); threads are merged.
 */
import type { Warning, WarningInput, Warnings } from "../types.js";

export class WarningSink implements Warnings {
  private readonly byId = new Map<string, Warning>();

  add(w: WarningInput): void {
    const { key, ...warning } = w;
    const id = `${w.code}\u0000${key ?? w.message}`;
    const have = this.byId.get(id);
    if (!have) {
      this.byId.set(id, { ...warning, ...(warning.threads ? { threads: [...warning.threads] } : {}) });
      return;
    }
    if (have.count !== undefined || warning.count !== undefined) {
      have.count = (have.count ?? 1) + (warning.count ?? 1);
    }
    if (warning.threads) {
      const merged = new Set(have.threads ?? []);
      for (const t of warning.threads) merged.add(t);
      have.threads = [...merged];
    }
  }

  list(): Warning[] {
    return groupNotRecorded([...this.byId.values()].map((w) => ({ ...w, ...(w.threads ? { threads: [...w.threads] } : {}) })));
  }
}

const NOT_RECORDED = /^(\S+) is not recorded: ([\s\S]*)$/;

/**
 * `not_recorded` warnings with one reason and the same threads become one warning naming every metric, in first-seen
 * order (`a, b are not recorded: <reason>`): each metric is still named, the reason is given once (FR-TRNS-0120).
 */
export function groupNotRecorded(list: Warning[]): Warning[] {
  const groups = new Map<string, { at: number; names: string[]; reason: string; w: Warning }>();
  const out: Array<Warning | undefined> = [];
  for (const w of list) {
    const m = w.code === "not_recorded" && w.first_ref === undefined && w.count === undefined ? NOT_RECORDED.exec(w.message) : null;
    if (!m) { out.push(w); continue; }
    const key = `${m[2]}\0${w.all_threads === true ? "*" : (w.threads ?? []).join(",")}`;
    const g = groups.get(key);
    if (g) { g.names.push(m[1] as string); continue; }
    groups.set(key, { at: out.length, names: [m[1] as string], reason: m[2] as string, w });
    out.push(undefined);
  }
  for (const g of groups.values()) {
    out[g.at] = g.names.length === 1 ? g.w : { ...g.w, message: `${g.names.join(", ")} are not recorded: ${g.reason}` };
  }
  return out as Warning[];
}
