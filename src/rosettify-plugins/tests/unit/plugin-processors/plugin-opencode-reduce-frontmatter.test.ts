// FR-COPY-0090 — OpenCode frontmatter reduction.
import { describe, it, expect } from 'vitest';
import { pluginOpencodeReduceFrontmatter } from '../../../src/plugin-processors/plugin-opencode-reduce-frontmatter.js';
import type { FileProcessingFrame, PluginProcessingFrame } from '../../../src/types.js';

function frame(target: string, content: string | null): FileProcessingFrame {
  return { sourcePath: target, target, isBinary: false, target_contents: content, source: [] } as FileProcessingFrame;
}

function run(frames: FileProcessingFrame[]): FileProcessingFrame[] {
  const p = { frames, errors: [] } as unknown as PluginProcessingFrame;
  return pluginOpencodeReduceFrontmatter(p).frames as FileProcessingFrame[];
}

const AGENT = '---\nname: a\ndescription: d\nmode: subagent\nmodel: claude-opus-5-6-high\neffort: high\n---\n\nbody\n';

describe('pluginOpencodeReduceFrontmatter (FR-COPY-0090)', () => {
  it('keeps name, description, mode on agents under .opencode/agents/', () => {
    const [out] = run([frame('.opencode/agents/a.md', AGENT)]);
    expect(out.target_contents).toBe('---\nname: a\ndescription: d\nmode: subagent\n---\n\nbody\n');
  });

  it('keeps name, description on any SKILL.md, including workflow-derived ones', () => {
    const [out] = run([frame('.opencode/skills/x-flow/SKILL.md', '---\nname: x-flow\ndescription: d\ntags: ["workflow"]\n---\nbody')]);
    expect(out.target_contents).toBe('---\nname: x-flow\ndescription: d\n---\nbody');
  });

  it('leaves rules, phase files and other skill files untouched', () => {
    const rule = '---\nname: r\ntrigger: always_on\n---\nbody';
    const frames = [
      frame('.opencode/rules/r.md', rule),
      frame('.opencode/skills/x-flow/phases/x-flow-step.md', 'phase body'),
      frame('.opencode/skills/x/references/ref.md', rule),
    ];
    const p = { frames, errors: [] } as unknown as PluginProcessingFrame;
    expect(pluginOpencodeReduceFrontmatter(p)).toBe(p);
  });

  it('skips binary and null-content frames', () => {
    const frames = [{ ...frame('.opencode/agents/a.md', null), isBinary: true }];
    const p = { frames, errors: [] } as unknown as PluginProcessingFrame;
    expect(pluginOpencodeReduceFrontmatter(p)).toBe(p);
  });

  it('is idempotent', () => {
    const [once] = run([frame('.opencode/agents/a.md', AGENT)]);
    const [twice] = run([once]);
    expect(twice.target_contents).toBe(once.target_contents);
  });
});
