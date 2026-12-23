import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { hashedFilePath } from '../../src/runtime/file-coordination';
import { mutateNamespacedState } from '../../src/runtime/state-store';

// STATE_ROOT is computed from the home directory when state-store is imported,
// before any import of this file can be used.
const HOME = vi.hoisted(() => {
  const tmp = process.env.TMPDIR || process.env.TEMP || '/tmp';
  const home = `${tmp.replace(/[\\/]$/, '')}/state-store-test-${process.pid}-${Date.now()}`;
  vi.stubEnv('HOME', home);
  vi.stubEnv('USERPROFILE', home);
  return home;
});

const STATE_ROOT = path.join(HOME, '.rosetta', 'state');

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(HOME, { recursive: true, force: true });
});

describe('mutateNamespacedState — abandoned lock', () => {
  test.each([
    ['empty', ''],
    ['garbage', 'garbage'],
  ])('recovers an old %s lock', async (name, content) => {
    expect(os.homedir()).toBe(HOME);
    const namespace = `test:${name}`;
    const lock = hashedFilePath(STATE_ROOT, `state-lock:${namespace}`, '.lock');
    fs.mkdirSync(STATE_ROOT, { recursive: true });
    fs.writeFileSync(lock, content);
    const old = (Date.now() - 60_000) / 1000;
    fs.utimesSync(lock, old, old);

    await expect(
      mutateNamespacedState(namespace, { count: 0 }, (current) => ({ count: current.count + 1 })),
    ).resolves.toEqual({ count: 1 });
    expect(fs.existsSync(lock)).toBe(false);
  });
});
