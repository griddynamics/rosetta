import { afterEach } from "vitest";
import { cmdDig, type DigHooks } from "../../../../../src/commands/transcript/dig.js";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import { resolveParams } from "../../../../../src/commands/transcript/params.js";
import { aliasesFor } from "../../../../../src/commands/transcript/engine/threads.js";
import type { DigResult, LookupResult } from "../../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession, type ClaudeSession, type ClaudeSessionSpec } from "../../../../fixtures/transcript/claude.js";

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

export const aliasOf = (nativeId: string): string => aliasesFor([nativeId]).get(nativeId) as string;

export function session(spec: ClaudeSessionSpec): ClaudeSession {
  const s = writeClaudeSession(spec);
  cleanups.push(s.cleanup);
  return s;
}

export interface Env<T> { ok: boolean; result?: T; error?: string }

export async function dig(input: Record<string, unknown>): Promise<Env<DigResult>> {
  return (await transcriptToolDef.run({ subcommand: "dig", ...input } as never)) as never;
}

export async function lookup(input: Record<string, unknown>): Promise<Env<LookupResult>> {
  return (await transcriptToolDef.run({ subcommand: "lookup", ...input } as never)) as never;
}

/** dig with a hook between the passes (cmdDig directly). */
export async function digWithHook(input: Record<string, unknown>, hooks: DigHooks): Promise<Env<DigResult>> {
  const p = resolveParams({ subcommand: "dig", ...input } as never, "dig");
  return (await cmdDig(p, hooks)) as never;
}

/** main: prompt, then `n` model calls each with a Bash tool call and its result (3 lines per call: 1 + 2n lines). */
export function mainWithCalls(n: number, outputOf: (i: number) => string = (i) => `out ${i}`, stdout = false): Thread {
  const t = new Thread().prompt("start the job").tick(1);
  for (let i = 0; i < n; i++) {
    t.assistant(`m${i}`, [toolUse(`t${i}`, "Bash", { command: `echo ${i}` })], usage(1, 10, 0, 1)).tick(1)
      .result(`t${i}`, stdout ? "ok" : outputOf(i), stdout ? { toolUseResult: { stdout: outputOf(i) } } : {}).tick(1);
  }
  return t;
}

export { Thread, textBlock, toolUse, usage };
