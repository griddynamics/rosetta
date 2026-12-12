// FR-ARCH-0055, FR-ARCH-0005 — codex bootstrap assembler (case-specific)
// Writes templateContext['bootstrap_hooks'] and ['subagent_bootstrap_hooks'] (FR-VAR-0070).
// Documents are collected and size-checked once (FR-HOOK-0010); the payload is joined once per event.
// Entries have statusMessage+timeout, no once. Plugin-root is workspace-root probe.

import { updatePluginFrame } from '../frames.js';
import {
  collectBootstrapBodies,
  joinBootstrapEntries,
  buildCodexBootstrapEntry,
  buildHookPayloadJson,
} from '../bootstrap/payload.js';
import { wrapInPrintf } from '../escaping/shell.js';
import { CODEX_PLUGIN_ROOT_COMMAND } from '../spec/bootstrap-manifest.js';
import { SESSION_START_EVENT, SUBAGENT_START_EVENT } from '../spec/hook-events.js';
import type { BootstrapHookEvent } from '../spec/hook-events.js';
import type { PluginProcessingFrame } from '../types.js';

/**
 * pluginAssembleCodexBootstrap: assemble bootstrap payloads for Codex and write to templateContext.
 * Entry shape: {"type":"command","command":"printf '%s' '<json>'","statusMessage":"Loading Rosetta bootstrap","timeout":30}
 * Plugin-root: workspace-root traversal probe resolving to $workspace_root/.agents.
 * Sets templateContext['bootstrap_hooks'] and ['subagent_bootstrap_hooks'] — same entries, same order,
 * only the embedded event name differs (FR-HOOK-0010). The event is a closure-bound value, never tested.
 * FR-ARCH-0055, FR-ARCH-0005, FR-VAR-0070, FR-HOOK-0010
 */
export function pluginAssembleCodexBootstrap(
  p: PluginProcessingFrame,
): PluginProcessingFrame {
  const { bodies, folderPairs, errors } = collectBootstrapBodies(p);
  const joinFor = (event: BootstrapHookEvent): string =>
    joinBootstrapEntries(
      bodies,
      folderPairs,
      (additionalContext) =>
        buildCodexBootstrapEntry(wrapInPrintf(buildHookPayloadJson(additionalContext, event))),
      (_folderPairs) => buildCodexBootstrapEntry(CODEX_PLUGIN_ROOT_COMMAND(event)),
    );
  return updatePluginFrame(p, (draft) => {
    draft.templateContext = {
      ...draft.templateContext,
      bootstrap_hooks: joinFor(SESSION_START_EVENT),
      subagent_bootstrap_hooks: joinFor(SUBAGENT_START_EVENT),
    };
    if (errors.length > 0) {
      draft.errors = [...draft.errors, ...errors] as typeof draft.errors;
    }
  });
}
