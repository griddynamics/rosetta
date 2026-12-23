import { test, describe, expect } from 'vitest';
import { hashedFilePath } from '../../src/runtime/file-coordination';
import { acquireOnce } from '../../src/runtime/throttle';
import os from 'os';
import path from 'path';
import fs from 'fs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'throttle-test-'));

describe('acquireOnce', () => {
  test('first call returns true', () =>
    expect(acquireOnce('test-key-A', TMP)).toBe(true));
  test('second call same key returns false (within TTL)', () => {
    expect(acquireOnce('test-key-B', TMP)).toBe(true);
    expect(acquireOnce('test-key-B', TMP)).toBe(false);
  });
  test('different keys are independent', () => {
    expect(acquireOnce('test-key-C', TMP)).toBe(true);
    expect(acquireOnce('test-key-D', TMP)).toBe(true);
  });
  test.each([
    ['empty', ''],
    ['garbage', 'garbage'],
  ])('recovers an old %s lock', (name, content) => {
    const key = `test-key-${name}`;
    const lock = hashedFilePath(TMP, `rosetta-hooks:${key}`, '.lock', 16);
    fs.writeFileSync(lock, content);
    const old = (Date.now() - 60_000) / 1000;
    fs.utimesSync(lock, old, old);

    expect(acquireOnce(key, TMP)).toBe(true);
    expect(acquireOnce(key, TMP)).toBe(false);
  });
});
