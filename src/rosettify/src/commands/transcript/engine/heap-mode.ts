/**
 * Memory mode of the engine run (NFR-TRNS-0002). Live data of a run stays small, but with default settings peak resident
 * memory grew with the session bytes (184 MB fixture: new space 128 MB against 16 MB on the 18 MB fixture).
 * `--optimize-for-size`, set at run start, brought the extract maxRSS ratio under the 1.5 bound in measurement;
 * `--max-semi-space-size` set at run start had no measured effect.
 * Process-wide and kept after the call: a host process (the MCP server, a library caller) runs with it from the first
 * engine run on. Set once per process.
 */
import { setFlagsFromString } from "node:v8";

export const HEAP_FLAG = "--optimize-for-size";

let applied = false;

/** Sets {@link HEAP_FLAG} once per process; later calls do nothing. Returns whether this call set it. */
export function applyHeapMode(set: (flag: string) => void = setFlagsFromString): boolean {
  if (applied) return false;
  applied = true;
  set(HEAP_FLAG);
  return true;
}
