// FR-ARCH-0055, FR-ARCH-0005 — copilot bootstrap assembler (case-specific)
// Writes templateContext['bootstrap_hooks'] and ['subagent_bootstrap_hooks'] (FR-VAR-0070).
// Documents are collected and size-checked once (FR-HOOK-0010); the payload is joined once per event.
// Entries have bash+powershell — plain printf/Write-Output, same pattern as every other IDE.
// (No per-entry session lock — that guarded a Copilot-side bug where a single registered hook
// was invoked twice per real event; GitHub has since fixed it. See FR-HOOK-0006.)
// Plugin-root is agentPlugins-base probe; reference-rewritten for folder renames.

import { updatePluginFrame } from '../frames.js';
import {
  collectBootstrapBodies,
  joinBootstrapEntries,
  buildCopilotBootstrapEntry,
  applyFolderRewrites,
} from '../bootstrap/payload.js';
import { buildCopilotHookPayloadJson } from '../escaping/json-string.js';
import { wrapInPrintf } from '../escaping/shell.js';
import { wrapInPsWriteOutput } from '../escaping/powershell.js';
import { COPILOT_PLUGIN_ROOT_BASH, COPILOT_PLUGIN_ROOT_POWERSHELL } from '../spec/bootstrap-manifest.js';
import { SESSION_START_EVENT, SUBAGENT_START_EVENT } from '../spec/hook-events.js';
import type { BootstrapHookEvent } from '../spec/hook-events.js';
import type { PluginProcessingFrame } from '../types.js';

/**
 * pluginAssembleCopilotBootstrap: assemble bootstrap payloads for Copilot and write to templateContext.
 * Entry shape: {"type":"command","bash":"printf '%s' '<json>'","powershell":"Write-Output '<json>'"}
 * Plugin-root bash and powershell are reference-rewritten for folder renames.
 * Sets templateContext['bootstrap_hooks'] and ['subagent_bootstrap_hooks'] — same entries, same order,
 * only the nested event name differs (FR-HOOK-0010). The event is a closure-bound value, never tested.
 * FR-ARCH-0055, FR-ARCH-0005, FR-VAR-0070, FR-HOOK-0010
 */
export function pluginAssembleCopilotBootstrap(
  p: PluginProcessingFrame,
): PluginProcessingFrame {
  const { bodies, folderPairs, errors } = collectBootstrapBodies(p);
  const joinFor = (event: BootstrapHookEvent): string =>
    joinBootstrapEntries(
      bodies,
      folderPairs,
      (additionalContext) => {
        const jsonPayload = buildCopilotHookPayloadJson(additionalContext, event);
        const bash = wrapInPrintf(jsonPayload);
        const powershell = wrapInPsWriteOutput(jsonPayload);
        return buildCopilotBootstrapEntry(bash, powershell);
      },
      (pairs) => {
        // Set-aware: the probe embeds this spec's own output folder name.
        const dest = p.spec.destination;
        const bash = applyFolderRewrites(COPILOT_PLUGIN_ROOT_BASH(dest, event), pairs);
        const powershell = applyFolderRewrites(COPILOT_PLUGIN_ROOT_POWERSHELL(dest, event), pairs);
        return buildCopilotBootstrapEntry(bash, powershell);
      },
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
