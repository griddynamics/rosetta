/**
 * Deterministic synthetic UUIDs for transcript fixtures. NFR-TRNS-0003.
 * Pattern: 00000000-0000-4000-8000-<12 hex digits of the counter>.
 */
export function syntheticId(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new RangeError("syntheticId expects a non-negative integer");
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
}

/** Matches only ids produced by `syntheticId`. */
export const SYNTHETIC_ID_PATTERN = /^00000000-0000-4000-8000-[0-9a-f]{12}$/;

export function idSequence(prefix = 0): () => string {
  let n = prefix;
  return () => syntheticId(n++);
}
