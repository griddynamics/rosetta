import { describe, expect, test } from 'vitest';
import { evaluateDangerous, SHORT_NAME_LEAVES } from '../src/hooks/dangerous-actions/evaluate';
import { DANGEROUS_PATHS } from '../src/hooks/dangerous-actions/patterns';
import type { HookContext } from '../src/runtime/types';

// gh-520 through the route that ships: an MCP tool call with a path field (the registered
// matchers name shell and MCP tools only, so Write, Edit and MultiEdit never reach the hook).
// Home-relative Windows spellings (`~\`, `%USERPROFILE%\`) are folded like drive paths.

const mcpCtx = (toolName: string, toolInput: Record<string, unknown>): HookContext => ({
  ide: 'claude-code', event: 'PreToolUse', toolKind: 'mcp-call',
  toolName, filePath: '', cwd: '/proj', sessionId: null,
  toolInput,
});

const mcpRule = (path: string, field = 'path'): string | null => {
  const r = evaluateDangerous(mcpCtx('mcp__fs__write_file', { [field]: path, content: 'x' }));
  if (r === null) return null;
  expect(r.kind).toBe('advise');
  return /\[([^\]]+)\]/.exec((r as { kind: 'advise'; message: string }).message)?.[1] ?? null;
};

// The four rules named in issue #520, and the POSIX path each one is defined by.
const ISSUE_520: readonly [id: string, posix: string, windows: readonly string[]][] = [
  ['ssh-private-key', '/home/u/.ssh/id_rsa', [
    String.raw`C:\Users\u\.ssh\id_rsa`,
    String.raw`C:/Users/u/.ssh\id_rsa`,
    String.raw`\\host\share\u\.ssh\id_rsa`,
    String.raw`~\.ssh\id_rsa`,
    String.raw`%USERPROFILE%\.ssh\id_rsa`,
    String.raw`C:\Users\u\.SSH\ID_RSA`,
  ]],
  ['aws-credentials', '/home/u/.aws/credentials', [
    String.raw`C:\Users\u\.aws\credentials`,
    String.raw`C:/Users/u/.aws\credentials`,
    String.raw`\\host\share\u\.aws\credentials`,
    String.raw`~\.aws\credentials`,
    String.raw`%USERPROFILE%\.aws\credentials`,
    String.raw`C:\Users\u\.AWS\Credentials`,
  ]],
  ['kube-config', '/home/u/.kube/config', [
    String.raw`C:\Users\u\.kube\config`,
    String.raw`C:/Users/u/.kube\config`,
    String.raw`\\host\share\u\.kube\config`,
    String.raw`~\.kube\config`,
    String.raw`%USERPROFILE%\.kube\config`,
    String.raw`C:\Users\u\.KUBE\CONFIG`,
  ]],
  ['netrc', '/home/u/.netrc', [
    String.raw`C:\Users\u\.netrc`,
    String.raw`C:/Users/u\.netrc`,
    String.raw`\\host\share\u\.netrc`,
    String.raw`~\.netrc`,
    String.raw`%USERPROFILE%\.netrc`,
    String.raw`C:\Users\u\.NETRC`,
  ]],
];

describe('gh-520 via an MCP path field: all four rules', () => {
  test.each(ISSUE_520)('%s: the POSIX path and every Windows spelling raise the same notice', (id, posix, windows) => {
    expect(mcpRule(posix)).toBe(id);
    for (const win of windows) expect(mcpRule(win), win).toBe(id);
  });

  test.each(['path', 'file_path', 'filePath', 'target', 'target_path'])('path field %s', (field) => {
    expect(mcpRule(String.raw`%USERPROFILE%\.aws\credentials`, field)).toBe('aws-credentials');
    expect(mcpRule(String.raw`~\.kube\config`, field)).toBe('kube-config');
  });
});

describe('home-relative Windows paths', () => {
  test.each([
    [String.raw`~\.ssh\id_rsa`,                          'ssh-private-key'],
    [String.raw`~\.aws\credentials`,                     'aws-credentials'],
    [String.raw`~\.aws\config`,                          'aws-credentials'],
    [String.raw`~\.kube\config`,                         'kube-config'],
    [String.raw`~\.netrc`,                               'netrc'],
    [String.raw`~\.pgpass`,                              'pgpass'],
    [String.raw`%USERPROFILE%\.ssh\id_rsa`,              'ssh-private-key'],
    [String.raw`%userprofile%\.aws\credentials`,         'aws-credentials'],
    [String.raw`%UserProfile%\.Kube\Config`,             'kube-config'],
    [String.raw`%USERPROFILE%/.aws\credentials`,         'aws-credentials'],
    [String.raw`~\.aws\credentials.`,                    'aws-credentials'],
    [String.raw`~\.ssh\id_rsa::$DATA`,                   'ssh-private-key'],
    [String.raw`~\.aws\x\..\credentials`,                'aws-credentials'],
    // `..` never removes the home root, so these still end in the credential directory.
    [String.raw`~\.ssh\..\..\.aws\credentials`,          'aws-credentials'],
    [String.raw`%USERPROFILE%\..\..\.aws\credentials`,   'aws-credentials'],
    [String.raw`~\.aws\CREDEN~1`,                        'aws-credentials'],
  ])('%s → %s', (p, id) => {
    expect(mcpRule(p)).toBe(id);
  });

  test.each([
    String.raw`~\Documents\notes.txt`,
    String.raw`~\.ssh\known_hosts`,
    String.raw`~\.ssh\id_rsa.pub`,
    String.raw`~\.kube\config.bak`,
    String.raw`%USERPROFILE%\Documents\notes.txt`,
    String.raw`%USERPROFILE%\.env`,
    String.raw`%APPDATA%\.ssh\id_rsa.pub`,
  ])('ordinary home-relative path %s → null', (p) => {
    expect(mcpRule(p)).toBeNull();
  });

  // Not folded: a relative Windows path has no drive letter, UNC prefix, `~\` or
  // `%USERPROFILE%\`, and a backslash is a legal character in a POSIX file name.
  test.each([
    String.raw`.aws\credentials`,
    String.raw`.ssh\id_rsa`,
    String.raw`.kube\config`,
    String.raw`..\.aws\credentials`,
    String.raw`~/.ssh\id_rsa`,
    String.raw`%HOME%\.aws\credentials`,
    String.raw`%APPDATA%\.aws\credentials`,
    String.raw`C:.aws\credentials`,
    String.raw`C:.ssh\id_rsa`,
    String.raw`C:foo\.aws\credentials`,
    String.raw`C:.netrc`,
  ])('relative, drive-relative or other-variable path %s is not folded → null', (p) => {
    expect(mcpRule(p)).toBeNull();
  });

  test.each([
    ['~/.aws/credentials',   'aws-credentials'],
    ['~/.ssh/id_rsa',        'ssh-private-key'],
    ['~/.kube/config',       'kube-config'],
    ['~/.netrc',             'netrc'],
    ['%USERPROFILE%/.aws/credentials', 'aws-credentials'],
  ])('forward-slash %s is matched as before → %s', (p, id) => {
    expect(mcpRule(p)).toBe(id);
  });
});

// SHORT_NAME_LEAVES lists the leaf names an 8.3 short name may stand for, each tied to the
// DANGEROUS_PATHS rule that matches it. These tests fail when the list and the rules drift.
describe('SHORT_NAME_LEAVES stays in step with DANGEROUS_PATHS', () => {
  const legal83 = (n: string): boolean => /^[^.]{1,8}(\.[^.]{0,3})?$/.test(n);
  // gpg-private matches a directory and a `.key` suffix, not a literal leaf name.
  const NO_LITERAL_LEAF = new Set(['gpg-private']);
  // Literal leaf names in a rule: each `(?:a|b)` alternative, or the whole pattern, with
  // `^`/`$` and escapes removed, one-character classes expanded, and the last path segment
  // kept for an alternative that is a path.
  const literalLeaves = (re: RegExp): string[] => {
    const src = re.source.replace(/^\^/, '').replace(/\$$/, '');
    const groups = [...src.matchAll(/\(\?:([^()]*)\)/g)].map(m => m[1].split('|'));
    const alternatives = groups.length > 0 ? groups.flat() : [src];
    const leaves: string[] = [];
    for (const alternative of alternatives) {
      const cls = /\[([^\]]+)\]/.exec(alternative);
      const variants = cls ? [...cls[1]].map(c => alternative.replace(cls[0], c)) : [alternative];
      for (const variant of variants) {
        const literal = variant.replace(/\\(.)/g, '$1').split('/').pop() ?? '';
        if (literal !== '' && !/[\\^$*+?()[\]{}|]/.test(literal)) leaves.push(literal);
      }
    }
    return leaves;
  };
  // Rules with no leaf name to shorten: gpg-private matches a directory and a `.key` suffix;
  // the only leaf of kube-config is `config`, which is a legal 8.3 name and gets no short name.
  const NO_SHORT_NAME_LEAF = new Set(['gpg-private', 'kube-config']);
  // Directory that makes a leaf reachable for the rules that need one.
  const DIR_BY_RULE: Record<string, string> = {
    'aws-credentials': '/home/u/.aws/', 'kube-config': '/home/u/.kube/',
  };
  const probe = (ruleIdValue: string, name: string): string => (DIR_BY_RULE[ruleIdValue] ?? '/home/u/') + name;

  test('every leaf names a rule that exists and that matches the leaf', () => {
    expect(SHORT_NAME_LEAVES.length).toBeGreaterThan(0);
    for (const { name, ruleId } of SHORT_NAME_LEAVES) {
      const rule = DANGEROUS_PATHS.find(p => p.id === ruleId);
      expect(rule, `${name} → ${ruleId}`).toBeDefined();
      const path = probe(ruleId, name);
      const basename = path.split('/').pop() as string;
      expect(rule!.re.test(path) || rule!.re.test(basename), `${ruleId} does not match ${name}`).toBe(true);
    }
  });

  test('every rule appears in the list, or is listed here as having no leaf to shorten', () => {
    const covered = new Set(SHORT_NAME_LEAVES.map(l => l.ruleId));
    for (const p of DANGEROUS_PATHS) {
      expect(covered.has(p.id) || NO_SHORT_NAME_LEAF.has(p.id), `${p.id} has no entry in SHORT_NAME_LEAVES`).toBe(true);
    }
  });

  test('only names that are not legal 8.3 names are listed (a legal name gets no short name)', () => {
    for (const { name } of SHORT_NAME_LEAVES) expect(legal83(name), name).toBe(false);
  });

  test('every literal leaf a rule names that is not a legal 8.3 name is listed', () => {
    expect(literalLeaves(DANGEROUS_PATHS.find(p => p.id === 'ssh-private-key')!.re)).toContain('id_ed25519');
    for (const p of DANGEROUS_PATHS) {
      if (NO_LITERAL_LEAF.has(p.id)) continue;
      for (const leaf of literalLeaves(p.re)) {
        if (legal83(leaf)) continue;
        expect(
          SHORT_NAME_LEAVES.some(l => l.name === leaf && l.ruleId === p.id),
          `${p.id}: ${leaf} is missing from SHORT_NAME_LEAVES`,
        ).toBe(true);
      }
    }
  });
});
