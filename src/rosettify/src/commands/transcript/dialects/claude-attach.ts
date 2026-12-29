/** Attachment and system records of the claude store: hooks, instructions, skill listing, compaction. FR-TRNS-0082, 0083, 0084, 0087. */
import { type Ctx, newFact } from "./claude-state.js";
import { isRec, looseChars, str, type Rec } from "./claude-content.js";
import type { EntryFacts } from "./types.js";

const exit0 = (v: unknown): boolean | undefined => (typeof v === "number" ? v === 0 : undefined);

function hookFact(c: Ctx, a: Rec, disc: Array<[string, string]>): EntryFacts {
  const event = str(a["hookEvent"]) ?? "unknown";
  const name = str(a["hookName"]);
  const ok = exit0(a["exitCode"]);
  return newFact("attachment", disc, {
    role: "hook",
    hook: {
      event, ...(name !== undefined ? { name } : {}), ...(str(a["command"]) !== undefined ? { command: str(a["command"]) as string } : {}), ...(ok !== undefined ? { ok } : {}),
      ...(typeof a["durationMs"] === "number" ? { duration_ms: a["durationMs"] } : {}),
    },
  });
}

function fileFacts(c: Ctx, a: Rec, disc: Array<[string, string]>, files: unknown[]): void {
  for (const f of files) {
    const path = isRec(f) ? str(f["path"]) : undefined;
    if (path === undefined || !isRec(f)) continue;
    c.out.push(newFact("attachment", disc, {
      role: "metadata", rule: { path }, instruction: { kind: "rule", name: path, chars: looseChars(f["content"]) },
    }));
  }
}

const hookKey = (a: Rec): string | undefined =>
  str(a["toolUseID"]) !== undefined ? `${a["toolUseID"] as string}\0${str(a["hookName"]) ?? ""}` : undefined;

export function attachmentFacts(c: Ctx): void {
  const a = isRec(c.r["attachment"]) ? c.r["attachment"] : {};
  const at = str(a["type"]) ?? "unknown";
  const disc: Array<[string, string]> = [["type", "attachment"], ["attachment.type", at]];
  switch (at) {
    case "hook_success":
    case "async_hook_response":
      if (at === "hook_success") {
        const k = hookKey(a);
        if (k !== undefined) c.p.hooks.set(k, true); // a context seen earlier belongs to this run: not a second one
      }
      c.out.push(hookFact(c, a, disc));
      return;
    case "hook_cancelled": {
      const f = hookFact(c, a, disc);
      f.hook = { ...(f.hook as NonNullable<EntryFacts["hook"]>), ok: false };
      f.block = { kind: "hook_block" };
      c.out.push(f);
      return;
    }
    case "hook_additional_context": {
      const k = hookKey(a);
      const seen = k !== undefined ? c.p.hooks.get(k) : undefined;
      if (seen === undefined) {
        // no run seen yet: it is the run itself unless a hook_success of the same run follows (decided at thread end)
        c.p.hooks.set(k ?? `pos${c.e.pos}`, { pos: c.e.pos, event: str(a["hookEvent"]) ?? "unknown", ...(str(a["hookName"]) !== undefined ? { name: a["hookName"] as string } : {}) });
      }
      c.out.push(newFact("attachment", disc, {
        role: "hook",
        instruction: { kind: "hook_context", ...(str(a["hookName"]) !== undefined ? { name: str(a["hookName"]) as string } : {}), chars: looseChars(a["content"]) },
      }));
      return;
    }
    case "instructions":
      fileFacts(c, a, disc, Array.isArray(a["files"]) ? a["files"] : []);
      if (c.out.length === 0) c.out.push(newFact("attachment", disc, { role: "metadata" }));
      return;
    case "nested_memory":
      fileFacts(c, a, disc, [a]);
      if (c.out.length === 0) c.out.push(newFact("attachment", disc, { role: "metadata" }));
      return;
    case "skill_listing":
      c.out.push(newFact("attachment", disc, {
        role: "metadata",
        skill: { state: "available", names: Array.isArray(a["names"]) ? a["names"].filter((x): x is string => typeof x === "string") : [] },
      }));
      return;
    case "queued_command":
      c.out.push(queued(c, a, disc));
      return;
    default:
      c.out.push(newFact("attachment", disc, { role: "metadata" }));
  }
}

/** A prompt typed while the agent worked: counted as injected input, never a turn start (FR-TRNS-0066); a typed prompt is a mid-turn message (heuristic). */
function queued(c: Ctx, a: Rec, disc: Array<[string, string]>): EntryFacts {
  const note = a["commandMode"] === "task-notification";
  const label = note ? "queued_notification" : "queued_command";
  const f = newFact("attachment", disc, { role: "injected", turn: { injected: c.table.injectedKinds[label] ?? label } });
  if (!note && (a["humanTurn"] === true || a["commandMode"] === "prompt")) f.intervention = { kind: "mid_turn_message", method: "heuristic" };
  return f;
}

export function systemFacts(c: Ctx): void {
  const sub = str(c.r["subtype"]) ?? "unknown";
  const disc: Array<[string, string]> = [["type", "system"], ["subtype", sub]];
  if (sub === "compact_boundary") {
    const m = isRec(c.r["compactMetadata"]) ? c.r["compactMetadata"] : {};
    const pre = typeof m["preTokens"] === "number" ? m["preTokens"] : undefined;
    const post = typeof m["postTokens"] === "number" ? m["postTokens"] : undefined;
    c.out.push(newFact("system", disc, { role: "compaction", compaction: { ...(pre !== undefined ? { pre } : {}), ...(post !== undefined ? { post } : {}) } }));
  } else if (sub === "stop_hook_summary") {
    const errors = c.r["hookErrors"];
    const prevented = c.r["preventedContinuation"] === true;
    const failed = prevented || (Array.isArray(errors) && errors.length > 0);
    c.out.push(newFact("system", disc, {
      role: "hook", hook: { event: "Stop", ok: !failed }, ...(prevented ? { block: { kind: "hook_block" as const } } : {}),
    }));
  } else c.out.push(newFact("system", disc, { role: "metadata" }));
}
