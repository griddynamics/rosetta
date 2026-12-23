// FR-VAR-0090..0092, FR-COPY-0090/0091, FR-STRUCT-0040 — rosetta-opencode output shape. Runs the
// REAL opencode PluginSpec pipeline against a self-contained temp instructions tree, writing to a
// scratch temp output dir, then imports the generated .opencode/plugins/rosetta.js and runs its
// context hook the way OpenCode does.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { buildTestSpecs } from '../../helpers/build-specs.js';
import { createPluginFrame } from '../../../src/frames.js';
import { buildVfs } from '../../../src/vfs/build-vfs.js';
import type { PluginProcessingFrame, ReleaseDescriptor } from '../../../src/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REAL_PLUGINS_ROOT = path.join(__dirname, '..', '..', '..', 'plugins');

const RELEASE: ReleaseDescriptor = { name: 'r1', deterministicHooks: false, displayName: 'R1' };

function writeFile(root: string, relPath: string, content: string): void {
  const abs = path.join(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf-8');
}

function listFilesRecursive(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const abs = path.join(dir, e.name);
    return e.isDirectory() ? listFilesRecursive(abs) : [abs];
  });
}

const BOOTSTRAP_BODY = 'Rosetta bootstrap body with "quotes", a `backtick` and ${not-a-template}.';

function buildInstructionsTree(): string {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-shape-'));
  const base = path.join(tmpDir, 'r1', 'core');

  writeFile(
    base,
    'rules/plugin-files-mode.md',
    '---\nname: plugin-files-mode\ndescription: Plugin mode\ntrigger: always_on\n---\n\n' +
      'SKILL `skills/*/SKILL.md`, AGENT/SUBAGENT `agents/*.md`, WORKFLOW/COMMAND `workflows/*.md`.\n',
  );
  writeFile(
    base,
    'rules/bootstrap-alwayson.md',
    '---\nname: bootstrap-alwayson\ndescription: Always on\n---\n\n' + BOOTSTRAP_BODY + '\n',
  );
  writeFile(
    base,
    'workflows/demo-flow.md',
    '---\nname: demo-flow\ndescription: Demo workflow\ntags: ["workflow"]\n---\n\n# Demo Flow\n\n' +
      '1. APPLY PHASE `demo-flow-step.md`\n',
  );
  writeFile(
    base,
    'workflows/demo-flow-step.md',
    '---\nname: demo-flow-step\ndescription: Demo flow step one\n---\n\n# Step One\n\nDo the step.\n',
  );
  writeFile(
    base,
    'skills/mytool/SKILL.md',
    '---\nname: mytool\ndescription: My tool skill\nmodel: claude-opus-5-6-high\nbaseSchema: docs/schemas/skill.md\n---\n\n# My Tool\n\nSkill body.\n',
  );
  writeFile(
    base,
    'agents/myagent.md',
    '---\nname: myagent\ndescription: My agent\nmode: subagent\nmodel: claude-opus-5-6-high, gpt-6.1-sol-high\n' +
      'effort: high\ncolor: purple\nreadonly: false\nbaseSchema: docs/schemas/agent.md\n---\n\n' +
      '# My Agent\n\nspawn: subagent_required_model="claude-opus-5-6, gpt-6.1-sol-high"\n',
  );
  return tmpDir;
}

describe('rosetta-opencode — generated output shape (FR-VAR-0090..0092, FR-STRUCT-0040)', () => {
  let instructionsSource: string;
  let outputDir: string;
  let result: PluginProcessingFrame;
  let targetRoot: string;

  beforeAll(() => {
    instructionsSource = buildInstructionsTree();
    outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-out-'));

    const vfs = buildVfs(instructionsSource, 'r1', 'core');
    const specs = buildTestSpecs({
      pluginsSource: REAL_PLUGINS_ROOT,
      hooksSource: path.join(outputDir, '__no-hooks-source__'),
      outputDir,
      release: RELEASE,
      dryRun: false,
    });

    const spec = specs.find((s) => s.name === 'opencode');
    if (!spec) throw new Error('opencode spec not found in buildTestSpecs() output');

    let frame: PluginProcessingFrame = createPluginFrame(spec, vfs, {
      release: 'r1',
      deterministic_hooks: RELEASE.deterministicHooks,
      bootstrap_hooks: '',
    });
    for (const processor of spec.pluginProcessors) frame = processor(frame);
    result = frame;
    targetRoot = path.join(outputDir, 'core-opencode');
  });

  afterAll(() => {
    fs.rmSync(instructionsSource, { recursive: true, force: true });
    fs.rmSync(outputDir, { recursive: true, force: true });
  });

  it('completes with no hard/soft errors', () => {
    expect(result.errors).toEqual([]);
  });

  it('puts all content under .opencode/ with plugin.json as the only root file', () => {
    expect(fs.readdirSync(targetRoot).sort()).toEqual(['.opencode', 'plugin.json']);
    for (const folder of ['rules', 'skills', 'agents', 'plugins']) {
      expect(fs.existsSync(path.join(targetRoot, '.opencode', folder)), folder).toBe(true);
    }
    expect(fs.existsSync(path.join(targetRoot, '.opencode', 'workflows'))).toBe(false);
    expect(fs.existsSync(path.join(targetRoot, '.opencode', 'commands'))).toBe(false);
  });

  it('emits no hooks.json and no .tmpl anywhere (bootstrap rides the plugin, not command hooks)', () => {
    const files = listFilesRecursive(targetRoot);
    expect(files.some((f) => f.endsWith('.tmpl'))).toBe(false);
    expect(files.some((f) => path.basename(f) === 'hooks.json')).toBe(false);
  });

  it('emits each workflow as a skill with its phase under phases/ (FR-COPY-0080)', () => {
    const skills = path.join(targetRoot, '.opencode', 'skills');
    expect(fs.existsSync(path.join(skills, 'demo-flow', 'SKILL.md'))).toBe(true);
    const phase = fs.readFileSync(path.join(skills, 'demo-flow', 'phases', 'demo-flow-step.md'), 'utf-8');
    expect(phase.startsWith('---')).toBe(false); // body-only phase (FR-VAR-0091)
    expect(phase).toContain('# Step One');
  });

  it('copies rule frontmatter as authored (FR-VAR-0091)', () => {
    const rule = fs.readFileSync(path.join(targetRoot, '.opencode', 'rules', 'plugin-files-mode.md'), 'utf-8');
    expect(rule.startsWith('---\nname: plugin-files-mode\ndescription: Plugin mode\ntrigger: always_on\n---\n')).toBe(true);
  });

  it('keeps name, description and mode on agents and drops model and the Rosetta-only fields (FR-COPY-0090)', () => {
    const agent = fs.readFileSync(path.join(targetRoot, '.opencode', 'agents', 'myagent.md'), 'utf-8');
    expect(agent.startsWith('---\nname: myagent\ndescription: My agent\nmode: subagent\n---\n')).toBe(true);
    for (const field of ['model:', 'effort:', 'color:', 'readonly:', 'baseSchema:']) {
      expect(agent.split('---')[1], field).not.toContain(field);
    }
  });

  it('reduces skill SKILL.md frontmatter to name + description (FR-COPY-0090)', () => {
    const skill = fs.readFileSync(path.join(targetRoot, '.opencode', 'skills', 'mytool', 'SKILL.md'), 'utf-8');
    expect(skill.startsWith('---\nname: mytool\ndescription: My tool skill\n---\n')).toBe(true);
  });

  it('rewrites subagent_required_model to inherit (FR-COPY-0091)', () => {
    const agent = fs.readFileSync(path.join(targetRoot, '.opencode', 'agents', 'myagent.md'), 'utf-8');
    expect(agent).toContain('subagent_required_model="inherit"');
    expect(agent).not.toContain('gpt-6.1-sol-high');
  });

  it('documents the workflow glob as the skills it became, relative to .opencode/', () => {
    const rule = fs.readFileSync(path.join(targetRoot, '.opencode', 'rules', 'plugin-files-mode.md'), 'utf-8');
    expect(rule).toContain('WORKFLOW/COMMAND `skills/*-flow/SKILL.md`');
    expect(rule).not.toContain('WORKFLOW/COMMAND `workflows/*.md`');
  });

  it('renders a plugin with no leftover placeholder and only node: imports (FR-VAR-0092)', () => {
    const source = fs.readFileSync(path.join(targetRoot, '.opencode', 'plugins', 'rosetta.js'), 'utf-8');
    expect(source).not.toContain('{{');
    const imports = [...source.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.every((s) => s.startsWith('node:'))).toBe(true);
    expect(source).not.toMatch(/\brequire\(|\bimport\(/);
  });

  it('renders a plugin that pushes every bootstrap document plus the run-time plugin path into the system prompt (FR-VAR-0092)', async () => {
    const pluginFile = path.join(targetRoot, '.opencode', 'plugins', 'rosetta.js');
    const mod = await import(pathToFileURL(pluginFile).href);
    const plugin = mod.default;
    expect(plugin.id).toBe('rosetta');
    expect(typeof plugin.setup).toBe('function');

    const hooks: Record<string, (event: { system: Array<{ type: string; text: string }> }) => void> = {};
    await plugin.setup({ session: { hook: async (name: string, fn: (typeof hooks)[string]) => { hooks[name] = fn; } } });
    expect(Object.keys(hooks)).toEqual(['context']);

    const event = { system: [{ type: 'text', text: 'existing' }] };
    hooks.context(event);
    const texts = event.system.map((s) => s.text);

    expect(texts[0]).toBe('existing');
    // Manifest order (FR-HOOK-0009): plugin-files-mode first, then bootstrap-alwayson; text verbatim.
    expect(texts[1]).toContain('WORKFLOW/COMMAND `skills/*-flow/SKILL.md`');
    expect(texts[2]).toBe(`${BOOTSTRAP_BODY}\n`); // body verbatim, trailing newline included
    expect(texts[3]).toBe(`Rosetta Plugin Path: ${path.join(targetRoot, '.opencode')}`);
    expect(texts).toHaveLength(4);
    expect(event.system.every((s) => s.type === 'text')).toBe(true);
  });
});
