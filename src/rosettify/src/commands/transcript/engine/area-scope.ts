/**
 * Which threads dig and lookup read for an area (AN section 3.2): the threads the area names and every thread that precedes
 * the last of them in processing order, since owners of copied history (Claude fork siblings, Codex ancestors) come first
 * (FR-TRNS-0051). No area: no restriction. Aliases are resolved from the thread list, before any read.
 */
import type { TranscriptError } from "../errors.js";
import type { AreaItem, SessionFiles } from "../types.js";
import { checkAliases } from "./area.js";
import { processingOrder } from "./order.js";
import { mainThreadOf } from "./run.js";
import { MAIN_ALIAS, aliasesFor } from "./threads.js";

export interface AreaScope {
  aliasOf: (nativeId: string) => string;
  /** Threads to read; undefined = all. */
  scope?: Set<string>;
  /** The threads the area names. */
  areaThreads: Set<string>;
}

export function areaScope(session: SessionFiles, items: readonly AreaItem[]): AreaScope | TranscriptError {
  const mainId = mainThreadOf(session);
  const aliases = aliasesFor(session.threads.map((t) => t.nativeId).filter((id) => id !== mainId));
  const aliasOf = (id: string): string => (id === mainId ? MAIN_ALIAS : (aliases.get(id) as string));
  if (items.length === 0) return { aliasOf, areaThreads: new Set() };
  const bad = checkAliases(items, new Set(session.threads.map((t) => aliasOf(t.nativeId))));
  if (bad) return bad;
  const order = processingOrder(session.threads, mainId);
  const named = new Set(items.map((i) => i.alias));
  let last = -1;
  order.forEach((t, i) => {
    if (named.has(aliasOf(t.nativeId))) last = i;
  });
  return {
    aliasOf,
    scope: new Set(order.slice(0, last + 1).map((t) => t.nativeId)),
    areaThreads: new Set(order.filter((t) => named.has(aliasOf(t.nativeId))).map((t) => t.nativeId)),
  };
}
