// FR-COPY-0082, FR-COPY-0091 — subagent_required_model / subagent_recommended_model → inherit
// (Antigravity + OpenCode)
// Composed into the antigravity and opencode pipelines only (via buildPipeline's
// extraAfterIndexes param) — no target/IDE branching inside this function. Neither IDE can take a
// Rosetta model token for a subagent: Antigravity has no model vocabulary, and OpenCode needs a
// provider-qualified id the user configured.
//
// Rewrites every `subagent_required_model="<any value>"` and `subagent_recommended_model="<any
// value>"` occurrence, regardless of original value, to "inherit" under the same attribute name. Scope is "generated content" (FR-COPY-0082),
// so this runs over every non-binary, non-null, non-verbatim frame the whole plugin produced —
// rules, skills, workflow-derived skills, agents, templates — mirroring the verbatim-skip
// convention already used by pluginRewriteReferences (configure/ stays untouched, as for every
// other target). Idempotent: an existing `="inherit"` value is left as `="inherit"`.

import { updatePluginFrame } from '../frames.js';
import type { FileProcessingFrame, PluginProcessingFrame } from '../types.js';
import { SUBAGENT_MODEL_RE } from './plugin-normalize-subagent-model.js';

export function pluginInheritSubagentModel(
  p: PluginProcessingFrame,
): PluginProcessingFrame {
  const { frames } = p;
  let changed = false;

  const rewrittenFrames = frames.map((frame) => {
    if (frame.isBinary || frame.target_contents === null || frame.verbatim) return frame;

    const content = frame.target_contents as string;
    const newContent = content.replace(SUBAGENT_MODEL_RE, '$1="inherit"');
    if (newContent === content) return frame;

    changed = true;
    return { ...frame, target_contents: newContent } as FileProcessingFrame;
  });

  if (!changed) return p;

  return updatePluginFrame(p, (draft) => {
    draft.frames = rewrittenFrames as typeof draft.frames;
  });
}
