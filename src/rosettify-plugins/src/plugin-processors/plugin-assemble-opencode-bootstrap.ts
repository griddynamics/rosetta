// FR-VAR-0092, FR-ARCH-0055, FR-ARCH-0005 — OpenCode bootstrap assembler (case-specific)
// Writes templateContext['bootstrap_hooks'] — ONE shared key (FR-VAR-0070).
//
// OpenCode has no command hooks: its bootstrap is the generated `.opencode/plugins/rosetta.js`,
// rendered from `rosetta.js.tmpl`, which pushes these texts into the system prompt from the
// `context` session hook. Each entry is therefore a JavaScript string literal (JSON is a valid JS
// string syntax), and the payload is the comma-joined element list of one array literal.
// No plugin-root entry: the plugin computes "Rosetta Plugin Path" at run time from its own file
// location, so one package works in a project `.opencode/` and in the global config folder.

import { updatePluginFrame } from '../frames.js';
import { assembleBootstrapPayload, buildOpencodeBootstrapEntry } from '../bootstrap/payload.js';
import type { PluginProcessingFrame } from '../types.js';

export function pluginAssembleOpencodeBootstrap(
  p: PluginProcessingFrame,
): PluginProcessingFrame {
  const { payload, errors } = assembleBootstrapPayload(
    p,
    (additionalContext) => buildOpencodeBootstrapEntry(additionalContext),
    () => null,
  );

  return updatePluginFrame(p, (draft) => {
    draft.templateContext = { ...draft.templateContext, bootstrap_hooks: payload };
    if (errors.length > 0) {
      draft.errors = [...draft.errors, ...errors] as typeof draft.errors;
    }
  });
}
