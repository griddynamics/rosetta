// FR-HOOK-0010, FR-HOOK-0005, FR-HOOK-0007, FR-VAR-0070, NFR-0004 — the subagent-start bootstrap
// payload (subagent_bootstrap_hooks) assembled next to the session-start payload.
// Covers SPECS §7 T3-T7. Entries are decoded (shell-unquote, then JSON.parse) and asserted on the
// parsed hookSpecificOutput.hookEventName, never on substrings of the embedded body.
//
// Scenario (T3): three bootstrap documents are assembled for one target. Expected: the two payloads
// hold the same entries in the same order; only the embedded event name differs; the plugin-root
// entry is last and appears once.
//
//   test -> assembler: pluginAssemble<Ide>Bootstrap(frame with 3 docs)
//   assembler -> payload.ts: collectBootstrapBodies (once), joinBootstrapEntries (x2: session, subagent)
//   assembler -> test: templateContext.{bootstrap_hooks, subagent_bootstrap_hooks}
//   test: parseEntries -> decodeEntry -> compare event names, bodies, order
import { describe, it, expect } from 'vitest';
import { pluginAssembleClaudeBootstrap } from '../../../src/plugin-processors/plugin-assemble-claude-bootstrap.js';
import { pluginAssembleCodexBootstrap } from '../../../src/plugin-processors/plugin-assemble-codex-bootstrap.js';
import { pluginAssembleCopilotBootstrap } from '../../../src/plugin-processors/plugin-assemble-copilot-bootstrap.js';
import { pluginAssembleCursorBootstrap } from '../../../src/plugin-processors/plugin-assemble-cursor-bootstrap.js';
import { pluginAssembleAntigravityBootstrap } from '../../../src/plugin-processors/plugin-assemble-antigravity-bootstrap.js';
import { pluginAssembleOpencodeBootstrap } from '../../../src/plugin-processors/plugin-assemble-opencode-bootstrap.js';
import type { FileProcessingFrame, PluginProcessingFrame, PluginSpec } from '../../../src/types.js';
import { BOOTSTRAP_MANIFEST_ORDER } from '../../../src/spec/bootstrap-manifest.js';
import {
  parseEntries,
  decodeEntry,
  decodePsDocPayload,
  type BootstrapHookEntry,
} from '../../helpers/decode-bootstrap-entry.js';

function makeDocFrame(basename: string, body: string): FileProcessingFrame {
  return {
    sourcePath: `rules/${basename}.md`,
    target: `rules/${basename}.md`,
    isBinary: false,
    target_contents: `---\nname: ${basename}\n---\n${body}`,
    source: [],
  };
}

function makePluginFrame(frames: FileProcessingFrame[]): PluginProcessingFrame {
  return {
    spec: {
      name: 'core',
      set: 'core',
      destination: 'core-x',
      includeBootstrapRules: true,
      includeIndexEntries: false,
      bootstrapManifest: [...BOOTSTRAP_MANIFEST_ORDER],
      specEntries: [],
      baseSubfolder: '',
    } as unknown as PluginSpec,
    vfs: [] as any,
    frames,
    templateContext: {},
    errors: [],
  };
}

// Bodies with a single quote and a double quote: exercises '\'' (shell) and \" (JSON) decoding.
const THREE_DOCS = (): FileProcessingFrame[] => [
  makeDocFrame('plugin-files-mode', `\n# Lead "quoted" it's\n`),
  makeDocFrame('bootstrap-core-policy', '\n# Policy\n'),
  makeDocFrame('bootstrap-guardrails', '\n# Guardrails\n'),
];

const hookEvent = (e: BootstrapHookEntry) => decodeEntry(e).hookSpecificOutput?.hookEventName;

const HOOK_ASSEMBLERS = [
  ['claude', pluginAssembleClaudeBootstrap, 'CLAUDE_PLUGIN_ROOT'],
  ['codex', pluginAssembleCodexBootstrap, '.agents'],
  ['copilot', pluginAssembleCopilotBootstrap, 'agentPlugins'],
] as const;

describe.each(HOOK_ASSEMBLERS)('%s — subagent payload mirrors session payload (T3, FR-HOOK-0010)', (_ide, assemble, rootMarker) => {
  const ctx = () => assemble(makePluginFrame(THREE_DOCS())).templateContext;
  const session = () => parseEntries(ctx()['bootstrap_hooks'] as string);
  const subagent = () => parseEntries(ctx()['subagent_bootstrap_hooks'] as string);

  it('FR-HOOK-0010 AC1/AC2: every session entry names SessionStart, every subagent entry (root included) names SubagentStart', () => {
    expect(session().map(hookEvent)).toEqual(['SessionStart', 'SessionStart', 'SessionStart', 'SessionStart']);
    expect(subagent().map(hookEvent)).toEqual(['SubagentStart', 'SubagentStart', 'SubagentStart', 'SubagentStart']);
  });

  it('FR-HOOK-0010 AC3: same entry count and order; bodies equal entry by entry', () => {
    const s = session();
    const a = subagent();
    expect(a.length).toBe(s.length);
    expect(a.length).toBe(4); // 3 documents + plugin-root
    const bodies = (entries: BootstrapHookEntry[]) => entries.map((e) => decodeEntry(e).hookSpecificOutput?.additionalContext);
    expect(bodies(a)).toEqual(bodies(s));
    expect(bodies(a).slice(0, 3)).toEqual([`# Lead "quoted" it's\n`, '# Policy\n', '# Guardrails\n']);
  });

  it('FR-HOOK-0007 AC1/AC2: plugin-root entry occurs once and is last in the subagent payload', () => {
    const a = subagent();
    const raw = (e: BootstrapHookEntry) => (e.bash ?? e.command) as string;
    expect(raw(a.at(-1)!)).toContain(rootMarker);
    expect(a.slice(0, -1).some((e) => raw(e).includes(rootMarker))).toBe(false);
    expect(decodeEntry(a.at(-1)!).hookSpecificOutput?.additionalContext).toContain('Rosetta Plugin Path:');
  });

  it('size-check runs once per document, not once per payload (NFR-0004 / FR-HOOK-0010 AC6)', () => {
    const r = assemble(makePluginFrame([makeDocFrame('plugin-files-mode', '\n' + 'A'.repeat(11000))]));
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].kind).toBe('soft');
  });
});

// T4 — FR-HOOK-0005 AC3 / decision 10: Claude subagent entries keep "once": true.
describe('claude — subagent entries carry once:true (T4, FR-HOOK-0005)', () => {
  it('every subagent entry, plugin-root included, has once === true', () => {
    const c = pluginAssembleClaudeBootstrap(makePluginFrame(THREE_DOCS())).templateContext;
    const entries = parseEntries(c['subagent_bootstrap_hooks'] as string);
    expect(entries).toHaveLength(4);
    expect(entries.every((e) => e.once === true)).toBe(true);
  });
});

// T5 — FR-HOOK-0005 AC6: Copilot top-level additionalContext equals the nested one, per entry,
// in the bash payload and in the PowerShell payload (document entries).
describe('copilot — merged additionalContext in every subagent entry (T5, FR-HOOK-0005)', () => {
  const entries = () =>
    parseEntries(pluginAssembleCopilotBootstrap(makePluginFrame(THREE_DOCS())).templateContext['subagent_bootstrap_hooks'] as string);

  it('bash: top-level and nested body are equal in every entry', () => {
    for (const e of entries()) {
      const p = decodeEntry(e);
      expect(typeof p.additionalContext).toBe('string');
      expect(p.additionalContext).toBe(p.hookSpecificOutput?.additionalContext);
    }
  });

  it('powershell (document entries): decoded payload names SubagentStart with equal bodies', () => {
    for (const e of entries().slice(0, 3)) {
      const p = decodePsDocPayload(e.powershell as string);
      expect(p.hookSpecificOutput?.hookEventName).toBe('SubagentStart');
      expect(p.additionalContext).toBe(p.hookSpecificOutput?.additionalContext);
    }
  });

  it('powershell root entry names SubagentStart', () => {
    const root = entries().at(-1)!;
    expect(root.powershell).toContain('"hookEventName":"SubagentStart"');
    expect(root.powershell).not.toContain('SessionStart');
  });
});

// T6 — FR-HOOK-0010 AC4: shapes with no event name get the identical payload.
describe.each([
  ['cursor', pluginAssembleCursorBootstrap],
  ['antigravity', pluginAssembleAntigravityBootstrap],
  ['opencode', pluginAssembleOpencodeBootstrap],
] as const)('%s — subagent_bootstrap_hooks equals bootstrap_hooks (T6, FR-HOOK-0010)', (_ide, assemble) => {
  it('same string, non-empty', () => {
    const c = assemble(makePluginFrame(THREE_DOCS())).templateContext;
    expect(c['bootstrap_hooks']).not.toBe('');
    expect(c['subagent_bootstrap_hooks']).toBe(c['bootstrap_hooks']);
  });
});

// T7 — NFR-0004 for the remaining assemblers: one oversize document yields exactly one error.
describe.each([
  ['cursor', pluginAssembleCursorBootstrap],
  ['antigravity', pluginAssembleAntigravityBootstrap],
  ['opencode', pluginAssembleOpencodeBootstrap],
] as const)('%s — NFR-0004 one soft error for an 11000-char body (T7)', (_ide, assemble) => {
  it('errors has length 1', () => {
    const r = assemble(makePluginFrame([makeDocFrame('plugin-files-mode', '\n' + 'A'.repeat(11000))]));
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].kind).toBe('soft');
  });
});
