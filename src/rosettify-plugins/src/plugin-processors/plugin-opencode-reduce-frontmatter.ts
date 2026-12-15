// FR-COPY-0090 — OpenCode frontmatter reduction (agent files + skill SKILL.md only)
// OpenCode-only PluginProcessor: composed into the opencode pipeline only, AFTER
// pluginGenerateIndexes (composition, FR-ARCH — no target/IDE branching inside this function).
//
// Why agents keep `mode` and lose `model`: OpenCode reads `mode: subagent` to list an agent in the
// subagent catalog, and it silently DROPS an agent whose `model:` is not `provider/model`. Rosetta
// agents carry candidate lists such as `claude-opus-5-5-high, gpt-6.1-sol-high`, so copying them
// as authored makes every Rosetta subagent disappear with no error (verified on OpenCode 2.5.1,
// see OC-3). Without `model` an agent runs on the session model.
//
// Skills keep `name` + `description`, the two fields the Agent Skills format requires.

import { updatePluginFrame } from '../frames.js';
import { reduceFrontmatterToKeys, parseFrontmatter } from '../serialize/frontmatter.js';
import type { FileProcessingFrame, PluginProcessingFrame } from '../types.js';

const AGENTS_DIR = '.opencode/agents/';
const AGENT_KEYS = ['name', 'description', 'mode'] as const;
const SKILL_KEYS = ['name', 'description'] as const;

/**
 * pluginOpencodeReduceFrontmatter: reduce frontmatter to
 *   - `name` + `description` + `mode` for every agent file under `.opencode/agents/`, and
 *   - `name` + `description` for every skill `SKILL.md` (workflow-derived skills included).
 * Rules, phase files and other skill-folder files are left untouched.
 * FR-COPY-0090
 */
export function pluginOpencodeReduceFrontmatter(
  p: PluginProcessingFrame,
): PluginProcessingFrame {
  const { frames } = p;
  let changed = false;

  const rewrittenFrames = frames.map((frame) => {
    if (frame.isBinary || frame.target_contents === null || frame.verbatim) return frame;

    const basename = frame.target.split('/').pop() ?? '';
    const keys = frame.target.startsWith(AGENTS_DIR)
      ? AGENT_KEYS
      : basename === 'SKILL.md'
        ? SKILL_KEYS
        : null;
    if (keys === null) return frame;

    const content = frame.target_contents as string;
    const reduced = reduceFrontmatterToKeys(content, keys);
    if (reduced === content) return frame;

    changed = true;
    const newFrontmatter = parseFrontmatter(reduced).frontmatter;
    const newSource = frame.source.length > 0
      ? [{ ...frame.source[0], frontmatter: newFrontmatter }, ...frame.source.slice(1)]
      : frame.source;

    return { ...frame, target_contents: reduced, source: newSource } as FileProcessingFrame;
  });

  if (!changed) return p;

  return updatePluginFrame(p, (draft) => {
    draft.frames = rewrittenFrames as typeof draft.frames;
  });
}
