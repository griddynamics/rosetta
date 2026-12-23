import { spawnSync } from 'child_process';
import { buildSync } from 'esbuild';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { releaseLockFile, tryAcquireTimedLock } from '../../src/runtime/file-coordination';

const STALE_MS = 5_000;
const AGE_MS = 60_000;
const OPTS = { staleAfterMs: STALE_MS };

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'file-coordination-test-'));
let dir: string;
let lock: string;
let guard: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(ROOT, 'case-'));
  lock = path.join(dir, 'a.lock');
  guard = `${lock}.reclaim`;
});

afterEach(() => vi.restoreAllMocks());

afterAll(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const setAge = (file: string, ageMs: number): void => {
  const seconds = (Date.now() - ageMs) / 1000;
  fs.utimesSync(file, seconds, seconds);
};

const seed = (file: string, content: string, mtimeAgeMs: number): void => {
  fs.writeFileSync(file, content);
  setAge(file, mtimeAgeMs);
};

const stamp = (ageMs: number): string => String(Date.now() - ageMs);

const read = (file: string): string => fs.readFileSync(file, 'utf-8');

describe('tryAcquireTimedLock — dating and staleness', () => {
  test('no lock → acquired', () => {
    expect(tryAcquireTimedLock(lock, OPTS)).toBe(true);
  });

  // The mtime of a lock with a usable timestamp points the other way, to show
  // that the content dates it.
  test.each([
    ['old timestamp', () => stamp(AGE_MS), 0, true],
    ['new timestamp', () => stamp(0), AGE_MS, false],
    ['new timestamp with a newline', () => `${stamp(0)}\n`, AGE_MS, false],
    ['timestamp 60 s in the future', () => stamp(-AGE_MS), 0, true],
    ['new timestamp followed by junk, old mtime', () => `${stamp(0)}junk`, AGE_MS, true],
    ['empty, old mtime', () => '', AGE_MS, true],
    ['empty, new mtime', () => '', 0, false],
    ['whitespace, old mtime', () => ' \n\t', AGE_MS, true],
    ['whitespace, new mtime', () => ' \n\t', 0, false],
    ['garbage, old mtime', () => 'garbage', AGE_MS, true],
    ['garbage, new mtime', () => 'garbage', 0, false],
    ['123garbage, old mtime', () => '123garbage', AGE_MS, true],
    ['123garbage, new mtime', () => '123garbage', 0, false],
    ['1e3, old mtime', () => '1e3', AGE_MS, true],
    ['1e3, new mtime', () => '1e3', 0, false],
    ['-5, old mtime', () => '-5', AGE_MS, true],
    ['-5, new mtime', () => '-5', 0, false],
    ['12345, old mtime', () => '12345', AGE_MS, true],
    ['12345, new mtime', () => '12345', 0, false],
  ])('%s', (_name, content, mtimeAgeMs, acquired) => {
    const seeded = content();
    seed(lock, seeded, mtimeAgeMs);

    expect(tryAcquireTimedLock(lock, OPTS)).toBe(acquired);
    if (!acquired) expect(read(lock)).toBe(seeded);
    expect(tryAcquireTimedLock(lock, OPTS)).toBe(false);
  });
});

describe('tryAcquireTimedLock — reclaiming', () => {
  test('a competitor that reclaims after the stale check keeps its lock', () => {
    seed(lock, stamp(AGE_MS), AGE_MS);
    const competitor = stamp(1);
    const realOpen = fs.openSync;
    let replaced = false;
    vi.spyOn(fs, 'openSync').mockImplementation((file, flags, mode) => {
      if (String(file) === guard && !replaced) {
        replaced = true;
        fs.unlinkSync(lock);
        fs.writeFileSync(lock, competitor);
      }
      return realOpen(file, flags, mode);
    });

    expect(tryAcquireTimedLock(lock, OPTS)).toBe(false);
    expect(read(lock)).toBe(competitor);
    expect(fs.existsSync(guard)).toBe(false);
  });

  test('a caller with a clock 60 s behind does not take a live lock', () => {
    const live = stamp(0);
    seed(lock, live, 0);

    expect(tryAcquireTimedLock(lock, OPTS, Date.now() - AGE_MS)).toBe(false);
    expect(read(lock)).toBe(live);
  });

  test('while another process is reclaiming, the lock is left alone', () => {
    const old = stamp(AGE_MS);
    seed(lock, old, AGE_MS);
    seed(guard, stamp(0), 0);

    expect(tryAcquireTimedLock(lock, OPTS)).toBe(false);
    expect(read(lock)).toBe(old);
  });

  test.each([
    ['old timestamp lock, dead reclaimer with a timestamp', () => stamp(AGE_MS), () => stamp(AGE_MS)],
    ['old timestamp lock, dead reclaimer with an empty marker', () => stamp(AGE_MS), () => ''],
    ['old empty lock, dead reclaimer with a timestamp', () => '', () => stamp(AGE_MS)],
    ['old empty lock, dead reclaimer with an empty marker', () => '', () => ''],
  ])('%s → acquired', (_name, content, marker) => {
    seed(lock, content(), AGE_MS);
    seed(guard, marker(), AGE_MS);

    expect(tryAcquireTimedLock(lock, OPTS)).toBe(true);
    expect(fs.readdirSync(dir)).toEqual(['a.lock']);
  });
});

describe('tryAcquireTimedLock — interrupted work', () => {
  // The child kills itself before its n-th file operation on the lock.
  const CHILD = `
    const fs = require('fs');
    const [bundle, lock, killAt] = process.argv.slice(2);
    let calls = 0;
    for (const name of ['openSync', 'writeSync', 'closeSync', 'unlinkSync']) {
      const real = fs[name];
      fs[name] = (...args) => {
        if (++calls === Number(killAt)) process.kill(process.pid, 'SIGKILL');
        return real(...args);
      };
    }
    require(bundle).tryAcquireTimedLock(lock, { staleAfterMs: ${STALE_MS} });
  `;

  test.each([
    ['no lock', false],
    ['an old lock', true],
  ])('a process killed at any step, starting with %s, leaves a recoverable state', (_name, withOldLock) => {
    const bundle = path.join(dir, 'bundle.cjs');
    const child = path.join(dir, 'child.cjs');
    buildSync({
      entryPoints: [path.resolve(__dirname, '../../src/runtime/file-coordination.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: bundle,
      logLevel: 'silent',
    });
    fs.writeFileSync(child, CHILD);

    let kills = 0;
    for (let killAt = 1; killAt <= 30; killAt++) {
      const work = fs.mkdtempSync(path.join(dir, 'kill-'));
      const target = path.join(work, 'a.lock');
      const old = stamp(AGE_MS);
      if (withOldLock) seed(target, old, AGE_MS);

      const run = spawnSync(process.execPath, [child, bundle, target, String(killAt)], {
        env: { ...process.env, ROSETTA_DEBUG: '0' },
        encoding: 'utf-8',
      });
      if (run.status === 0) break;
      expect(run.stderr).toBe('');
      kills++;

      if (fs.existsSync(target) && read(target) !== old) {
        expect(tryAcquireTimedLock(target, OPTS), `new lock, kill ${killAt}`).toBe(false);
      }
      if (fs.existsSync(target)) {
        for (const name of fs.readdirSync(work)) {
          const file = path.join(work, name);
          if (/^\d{13}$/.test(read(file))) fs.writeFileSync(file, stamp(AGE_MS));
          setAge(file, AGE_MS);
        }
      }
      expect(tryAcquireTimedLock(target, OPTS), `recovery, kill ${killAt}`).toBe(true);
    }
    expect(kills).toBeGreaterThanOrEqual(3);
  }, 30_000);

  test.each([
    ['the write fails', (): number => {
      throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
    }],
    ['the write is short', null],
  ])('%s → the caller owns the lock and the descriptor is closed', (_name, failure) => {
    const realWrite = fs.writeSync as (fd: number, data: string) => number;
    const openSpy = vi.spyOn(fs, 'openSync');
    const closeSpy = vi.spyOn(fs, 'closeSync');
    vi.spyOn(fs, 'writeSync').mockImplementation(
      failure ?? ((fd: number, data: unknown) => realWrite(fd, String(data).slice(0, 5))),
    );

    expect(tryAcquireTimedLock(lock, OPTS)).toBe(true);
    expect(closeSpy).toHaveBeenCalledWith(openSpy.mock.results[0].value);
    vi.restoreAllMocks();

    expect(tryAcquireTimedLock(lock, OPTS)).toBe(false);
    setAge(lock, AGE_MS);
    expect(tryAcquireTimedLock(lock, OPTS)).toBe(true);
  });
});

describe('tryAcquireTimedLock / releaseLockFile — what is left behind', () => {
  test.each([
    ['a free path', false],
    ['a stale lock', true],
  ])('acquiring %s leaves only the lock, holding the time', (_name, stale) => {
    if (stale) seed(lock, stamp(AGE_MS), AGE_MS);
    const now = Date.now();

    expect(tryAcquireTimedLock(lock, OPTS, now)).toBe(true);
    expect(fs.readdirSync(dir)).toEqual(['a.lock']);
    expect(read(lock)).toMatch(/^\d{13}$/);
    expect(Number(read(lock))).toBeGreaterThanOrEqual(now);

    releaseLockFile(lock);
    expect(fs.existsSync(lock)).toBe(false);
    expect(() => releaseLockFile(lock)).not.toThrow();
  });
});
