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
    return [...this.byId.values()].map((w) => ({ ...w, ...(w.threads ? { threads: [...w.threads] } : {}) }));
  }
}
