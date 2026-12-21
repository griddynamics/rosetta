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

  // A short name is the first six characters of the long name, `~N`, and the first three
  // characters of its extension. A name that is already a legal 8.3 name (`id_rsa`, `config`,
  // `id_ecdsa`) gets no short name, so none is expanded.
  test.each([
    [String.raw`C:\Users\u\.aws\CREDEN~1`,        'aws-credentials'],
    [String.raw`C:\Users\u\.aws\CREDEN~2`,        'aws-credentials'],
    [String.raw`C:\Users\u\.ssh\ID_ED2~1`,        'ssh-private-key'],
    [String.raw`C:\Users\u\NETRC~1`,              'netrc'],
    [String.raw`C:\Users\u\PGPASS~1`,             'pgpass'],
    [String.raw`C:\Users\u\.config\gcloud\APPLIC~1.JSO`, 'gcp-credentials'],
  ])('8.3 short name: %s → %s', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });

  test.each([
    String.raw`C:\Users\u\.aws\CRED~1`,              // a prefix of the short name is not the short name
    String.raw`C:\Users\u\.aws\CREDEN~1.TXT`,        // credentials has no extension
    String.raw`C:\Users\u\.ssh\ID_ED2~1.KEY`,        // id_ed25519 has no extension
    String.raw`C:\Users\u\.ssh\ID_ED~1`,
    String.raw`C:\Users\u\.ssh\ID_EC~1`,
    String.raw`C:\Users\u\.ssh\ID_ECD~1`,            // id_ecdsa is a legal 8.3 name
    String.raw`C:\Users\u\.ssh\ID_RSA~1`,            // id_rsa is a legal 8.3 name
    String.raw`C:\Users\u\.ssh\ID_RSA~1.PUB`,
    String.raw`C:\Users\u\.kube\CONFIG~1`,           // config is a legal 8.3 name
    String.raw`C:\Users\u\.kube\CONFIG~1.YAM`,
    String.raw`C:\Users\u\APPLIC~1`,                  // the extension must match: .json
    String.raw`C:\Users\u\APPLIC~1.TXT`,
    String.raw`C:\Users\u\NETRC~1.TXT`,
  ])('8.3 name that is not the full short name of a credential file %s → null', (p) => {
    expect(ruleId(p)).toBeNull();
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

describe('dangerous-actions: Windows dot segments', () => {
  // Windows resolves `.` and `..` before it opens a file, so `cache\..\config` opens `config`.
  test.each([
    [String.raw`C:\Users\u\.kube\cache\..\config`,          'kube-config'],
    [String.raw`C:\Users\u\.aws\x\..\credentials`,          'aws-credentials'],
    [String.raw`C:\Users\u\.aws\x\..\CREDEN~1`,             'aws-credentials'],
    [String.raw`C:\Users\u\.kube\cache\..\config.`,         'kube-config'],
    [String.raw`C:\Users\u\.ssh\.\id_rsa`,                  'ssh-private-key'],
    [String.raw`C:\Users\u\.ssh\.\.\id_rsa`,                'ssh-private-key'],
    [String.raw`C:\Users\u\.ssh\..\.ssh\id_rsa`,            'ssh-private-key'],
    [String.raw`C:\Users\u\.aws\..\.kube\..\.netrc`,        'netrc'],
    [String.raw`C:\Users\u\Documents\..\.ssh\id_rsa`,       'ssh-private-key'],
    [String.raw`C:\..\..\Users\u\.ssh\id_rsa`,              'ssh-private-key'],
    [String.raw`C:\Users\u\.ssh\..\..\u\.netrc`,            'netrc'],
    [String.raw`C:/Users\u/.kube/cache\..\config`,          'kube-config'],
    [String.raw`C:\Users\u\.ssh\\..\.ssh\id_rsa`,           'ssh-private-key'],
  ])('dot segments resolve before matching: %s → %s', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });

  // A dot segment followed by spaces is the same reference: Windows drops the trailing spaces,
  // so `.. ` is `..` and `. ` is `.`.
  test.each([
    [String.raw`C:\Users\u\.kube\x\.. \config`,             'kube-config'],
    [String.raw`C:\Users\u\.aws\. \credentials`,            'aws-credentials'],
    [String.raw`C:\Users\u\.aws\x\.. \credentials`,         'aws-credentials'],
    [String.raw`C:\Users\u\.ssh\x\..  \id_rsa`,             'ssh-private-key'],
    [String.raw`C:\Users\u\.ssh\.\ \id_rsa`,                'ssh-private-key'],
    [String.raw`C:\Users\u\.kube\x\.. \config.`,            'kube-config'],
  ])('dot segment followed by spaces resolves before matching: %s → %s', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });

  test('a dot segment followed by spaces matches the rule of its canonical form', () => {
    expect(ruleId(String.raw`C:\Users\u\.kube\x\.. \config`)).toBe(ruleId(String.raw`C:\Users\u\.kube\config`));
    expect(ruleId(String.raw`C:\Users\u\.aws\. \credentials`)).toBe(ruleId(String.raw`C:\Users\u\.aws\credentials`));
  });

  test('a single dot followed by a space does not climb, so it stays on its own directory', () => {
    // `x\. \credentials` opens `.aws\x\credentials`, which is not the credentials file.
    expect(ruleId(String.raw`C:\Users\u\.aws\x\. \credentials`)).toBeNull();
  });

  test.each([
    String.raw`C:\Users\u\Documents\.. \notes.txt`,
    String.raw`C:\proj\src\.. \app.ts`,
  ])('dot-space segments leading to an ordinary path %s → null', (p) => {
    expect(ruleId(p)).toBeNull();
  });

  test('a dot-segment path matches the rule of its canonical form', () => {
    expect(ruleId(String.raw`C:\Users\u\.kube\cache\..\config`)).toBe(ruleId(String.raw`C:\Users\u\.kube\config`));
    expect(ruleId(String.raw`C:\Users\u\.aws\x\..\credentials`)).toBe(ruleId(String.raw`C:\Users\u\.aws\credentials`));
  });

  test.each([
    [String.raw`C:\Users\u\.kube\config`,                  'kube-config'],
    [String.raw`C:\Users\u\.aws\credentials`,              'aws-credentials'],
    [String.raw`C:\Users\u\.ssh\id_rsa`,                   'ssh-private-key'],
  ])('canonical Windows form %s is unchanged → %s', (p, id) => {
    expect(ruleId(p)).toBe(id);
  });

  test.each([
    String.raw`C:\Users\u\Documents\..\notes.txt`,
    String.raw`C:\proj\src\..\app.ts`,
    String.raw`C:\Users\u\.ssh\..\Documents\config.txt`,
    String.raw`C:\Users\u\.kube\..\..\proj\config`,
  ])('dot segments leading to an ordinary path %s → null', (p) => {
    expect(ruleId(p)).toBeNull();
  });

  test('a .. that climbs above the drive root is dropped, not popped past it', () => {
    expect(ruleId(String.raw`C:\..\Users\u\.ssh\id_rsa`)).toBe('ssh-private-key');
    expect(ruleId(String.raw`C:\..\..\..\.ssh\id_rsa`)).toBe(ruleId(String.raw`C:\.ssh\id_rsa`));
  });

  test('POSIX paths with .. segments stay as they were', () => {
    expect(ruleId('/home/u/.kube/cache/../config')).toBeNull();
    expect(ruleId('/home/u/.aws/x/../credentials')).toBeNull();
    expect(ruleId('/home/u/.aws/credentials')).toBe('aws-credentials');
  });

  test('POSIX paths with a dot segment followed by a space stay as they were', () => {
    expect(ruleId('/home/u/.kube/x/.. /config')).toBeNull();
    expect(ruleId('/home/u/.aws/x/. /credentials')).toBeNull();
  });
});
