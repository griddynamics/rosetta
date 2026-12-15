/** Deterministic thread aliases (FR-TRNS-0041). Pure. */
import { createHash } from "node:crypto";

/** Alias of the main thread. */
export const MAIN_ALIAS = "main";

const LENGTHS = [8, 16, 64] as const;

/**
 * Alias of every subagent thread: `s` + first 8 hex of the SHA-256 of the native id. Threads whose
 * 8 collide use 16; those still colliding use the full hash. Other threads keep the short form.
 */
export function aliasesFor(nativeIds: readonly string[]): Map<string, string> {
  const hashes = new Map<string, string>();
  for (const id of nativeIds) if (!hashes.has(id)) hashes.set(id, createHash("sha256").update(id).digest("hex"));
  const out = new Map<string, string>();
  let pending = [...hashes.keys()];
  for (const len of LENGTHS) {
    const groups = new Map<string, string[]>();
    for (const id of pending) {
      const prefix = (hashes.get(id) as string).slice(0, len);
      (groups.get(prefix) ?? groups.set(prefix, []).get(prefix)!).push(id);
    }
    pending = [];
    for (const [prefix, ids] of groups) {
      if (ids.length === 1 || len === 64) for (const id of ids) out.set(id, `s${prefix}`);
      else pending.push(...ids);
    }
  }
  // keep input order
  return new Map([...hashes.keys()].map((id) => [id, out.get(id) as string]));
}
