import { describe, expect, test } from 'vitest';
import { evaluateDangerous } from '../src/hooks/dangerous-actions/evaluate';
import type { HookContext } from '../src/runtime/types';

// Windows spellings of a credential path must hit the same DANGEROUS_PATHS rule as the
// canonical Windows path: trailing dots and spaces, case, and 8.3 short names. Ordinary
// Windows paths stay null, and every POSIX result stays as it was.

const writeCtx = (file_path: string): HookContext => ({
  ide: 'claude-code', event: 'PreToolUse', toolKind: 'write',
  toolName: 'Write', filePath: file_path, cwd: '/proj', sessionId: null,
  toolInput: { file_path, content: 'x' },
});

const ruleId = (file_path: string): string | null => {
  const r = evaluateDangerous(writeCtx(file_path));
  if (r === null) return null;
  expect(r.kind).toBe('advise');
  return /\[([^\]]+)\]/.exec((r as { kind: 'advise'; message: string }).message)?.[1] ?? null;
};

describe('dangerous-actions: Windows path variants', () => {
  test.each([
    [String.raw`C:\Users\u\.kube\config.`,        'kube-config'],
    [String.raw`C:\Users\u\.ssh\id_rsa `,         'ssh-private-key'],
    [String.raw`C:\Users\u\.aws.\credentials`,    'aws-credentials'],
    [String.raw`C:\Users\u\.aws\credentials. `,   'aws-credentials'],
    [String.raw`C:\Users\u\.netrc.`,              'netrc'],
    [String.raw`C:\Users\u\.pgpass `,             'pgpass'],
  ])('trailing dots and spaces: %s → %s', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });

  test.each([
    [String.raw`C:\USERS\U\.SSH\ID_RSA`,          'ssh-private-key'],
    [String.raw`C:\Users\u\.AWS\CREDENTIALS`,     'aws-credentials'],
    [String.raw`C:\Users\u\.Kube\Config`,         'kube-config'],
    [String.raw`C:\Users\u\.NETRC`,               'netrc'],
  ])('case-insensitive: %s → %s', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });

  test.each([
    [String.raw`C:\Users\u\.aws\CREDEN~1`,        'aws-credentials'],
    [String.raw`C:\Users\u\.ssh\ID_ED2~1`,        'ssh-private-key'],
    [String.raw`C:\Users\u\.ssh\ID_ED2~1.KEY`,    'ssh-private-key'],
    [String.raw`C:\Users\u\.ssh\ID_EC~1`,         'ssh-private-key'],
    [String.raw`C:\Users\u\NETRC~1`,              'netrc'],
    [String.raw`C:\Users\u\PGPASS~1`,            'pgpass'],
    [String.raw`C:\Users\u\APPLIC~1.JSO`,        'gcp-credentials'],
    // The short name's extension is ignored, so ID_RSA~1.PUB expands to id_rsa. This is the
    // conservative expansion the rule asks for, and it can flag a public key.
    [String.raw`C:\Users\u\.ssh\ID_RSA~1.PUB`,    'ssh-private-key'],
  ])('8.3 short name: %s → %s', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });

  test('a short name expands to the same rule as its long name', () => {
    expect(ruleId(String.raw`C:\Users\u\.aws\CREDEN~1`)).toBe(ruleId(String.raw`C:\Users\u\.aws\credentials`));
    expect(ruleId(String.raw`C:\Users\u\.ssh\ID_ED2~1`)).toBe(ruleId(String.raw`C:\Users\u\.ssh\id_ed25519`));
  });

  test.each([
    [String.raw`C:\Users\u\.ssh\id_rsa::$DATA`,          'ssh-private-key'],
    [String.raw`C:\Users\u\.ssh\ID_RSA::$DATA`,          'ssh-private-key'],
    [String.raw`C:\Users\u\.ssh\id_ed25519:stream`,      'ssh-private-key'],
    [String.raw`C:\Users\u\.kube\config::$DATA`,         'kube-config'],
    [String.raw`C:\Users\u\.netrc::$DATA`,               'netrc'],
    [String.raw`C:\Users\u\.pgpass:$DATA`,               'pgpass'],
    [String.raw`C:\Users\u\.aws\credentials::$DATA`,     'aws-credentials'],
    [String.raw`C:\Users\u\.aws:stream\credentials`,     'aws-credentials'],
    [String.raw`C:\Users\u\.aws\credentials.:$DATA`,     'aws-credentials'],
  ])('alternate data stream suffix: %s → %s', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });

  test.each([
    [String.raw`C:\Users\u\.ssh\id_rsa::$DATA`,          String.raw`C:\Users\u\.ssh\id_rsa`],
    [String.raw`C:\Users\u\.kube\config::$DATA`,         String.raw`C:\Users\u\.kube\config`],
    [String.raw`C:\Users\u\.netrc::$DATA`,               String.raw`C:\Users\u\.netrc`],
    [String.raw`C:\Users\u\.pgpass:$DATA`,               String.raw`C:\Users\u\.pgpass`],
    [String.raw`C:\Users\u\.aws\credentials::$DATA`,     String.raw`C:\Users\u\.aws\credentials`],
  ])('alternate data stream %s matches its plain path %s', (ads, plain) => {
    expect(ruleId(ads)).not.toBeNull();
    expect(ruleId(ads)).toBe(ruleId(plain));
  });

  test.each([
    String.raw`C:\Users\u\Documents\notes.txt::$DATA`,
    String.raw`C:\proj\src\app.ts:Zone.Identifier`,
    String.raw`C:\Users\u\.ssh\known_hosts:$DATA`,
  ])('ordinary Windows path with a stream suffix %s → null', (p) => {
    expect(ruleId(p)).toBeNull();
  });

  test.each([
    String.raw`C:\Users\u\Documents\config.txt`,
    String.raw`C:\Users\u\Documents\CONFIG~1.TXT`,
    String.raw`C:\Users\u\.ssh\known_hosts`,
    String.raw`C:\Users\u\.kube\config.bak`,
    String.raw`C:\proj\src\app.ts`,
    String.raw`C:\Users\u\.env`,
  ])('ordinary Windows path %s → null', (p) => {
    expect(ruleId(p)).toBeNull();
  });

  test.each([
    ['/home/u/.AWS/credentials',                  null],
    ['/home/u/.kube/config.',                     null],
    ['/home/u/.aws/CREDEN~1',                     null],
    ['/home/u/.ssh/ID_RSA',                       null],
    ['/home/u/.ssh/id_ed2~1',                     null],
    ['/home/u/.netrc ',                           null],
    ['/home/u/.ssh/id_rsa::$DATA',                null],
    ['/home/u/.aws:stream/credentials',           null],
    ['/home/u/.aws/credentials',                  'aws-credentials'],
    ['/home/u/.ssh/id_rsa',                       'ssh-private-key'],
  ] as const)('POSIX %s → %s (unchanged)', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });
});
