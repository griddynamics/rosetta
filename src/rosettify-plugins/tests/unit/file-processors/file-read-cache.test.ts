// NFR-0013 — fileRead source-read cache scope (withSourceReadCache)
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileRead, withSourceReadCache } from '../../../src/file-processors/file-read.js';
import type { FileProcessingFrame, TargetContext, PluginSpec, Vfs } from '../../../src/types.js';

function makeCtx(): TargetContext {
  return {
    spec: { name: 'core-claude', modelVocabulary: { kind: 'claude', map: {} } } as unknown as PluginSpec,
    vfs: [] as unknown as Vfs,
    release: { name: 'r3', deterministicHooks: false, displayName: 'R3' },
    repoRoot: '',
  };
}

function makeFrame(origin: string, sourcePath: string): FileProcessingFrame {
  return {
    sourcePath,
    target: sourcePath,
    isBinary: false,
    target_contents: null,
    source: [{ origin, order: '0', conditions: new Set() }],
  };
}

let dir: string;
let spy: ReturnType<typeof vi.spyOn>;

function readsOf(origin: string): number {
  return spy.mock.calls.filter((c) => c[0] === origin).length;
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fileread-cache-'));
  spy = vi.spyOn(fs, 'readFileSync');
});

afterEach(() => {
  spy.mockRestore();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('withSourceReadCache', () => {
  it('reads a text origin once per scope and returns equal content', () => {
    const f = path.join(dir, 'a.md');
    fs.writeFileSync(f, 'one\r\ntwo\rthree\n');
    const results = withSourceReadCache(() => [1, 2, 3].map(() => fileRead(makeFrame(f, 'a.md'), makeCtx())));
    expect(readsOf(f)).toBe(1);
    for (const r of results) expect(r.target_contents).toBe('one\ntwo\nthree\n');
  });

  it('reads a binary origin once per scope and returns equal content', () => {
    const f = path.join(dir, 'a.png');
    fs.writeFileSync(f, Buffer.from([1, 2, 3, 4]));
    const results = withSourceReadCache(() => [1, 2].map(() => fileRead(makeFrame(f, 'a.png'), makeCtx())));
    expect(readsOf(f)).toBe(1);
    for (const r of results) expect(Buffer.from(r.target_contents as Buffer).equals(Buffer.from([1, 2, 3, 4]))).toBe(true);
  });

  it('reads from disk on every call outside a scope', () => {
    const f = path.join(dir, 'a.md');
    fs.writeFileSync(f, 'x');
    fileRead(makeFrame(f, 'a.md'), makeCtx());
    fileRead(makeFrame(f, 'a.md'), makeCtx());
    expect(readsOf(f)).toBe(2);
  });

  it('reads a rewritten file fresh in the next scope', () => {
    const f = path.join(dir, 'a.md');
    fs.writeFileSync(f, 'old');
    const first = withSourceReadCache(() => fileRead(makeFrame(f, 'a.md'), makeCtx()));
    fs.writeFileSync(f, 'new');
    const second = withSourceReadCache(() => fileRead(makeFrame(f, 'a.md'), makeCtx()));
    expect(first.target_contents).toBe('old');
    expect(second.target_contents).toBe('new');
  });

  it('hands out independent buffers: mutation does not leak into later reads', () => {
    const f = path.join(dir, 'a.png');
    fs.writeFileSync(f, Buffer.from([9, 9, 9]));
    withSourceReadCache(() => {
      const r1 = fileRead(makeFrame(f, 'a.png'), makeCtx());
      (r1.target_contents as Buffer).fill(0);
      r1.source[0]._readBytes!.fill(0);
      const r2 = fileRead(makeFrame(f, 'a.png'), makeCtx());
      expect(Array.from(r2.target_contents as Buffer)).toEqual([9, 9, 9]);
      expect(Array.from(r2.source[0]._readBytes!)).toEqual([9, 9, 9]);
      expect(r2.target_contents).not.toBe(r1.target_contents);
    });
  });

  it('does not cache a failed read: it throws, then succeeds once the file exists', () => {
    const f = path.join(dir, 'late.md');
    withSourceReadCache(() => {
      expect(() => fileRead(makeFrame(f, 'late.md'), makeCtx())).toThrow();
      fs.writeFileSync(f, 'now here');
      expect(fileRead(makeFrame(f, 'late.md'), makeCtx()).target_contents).toBe('now here');
    });
  });

  it('gives a nested scope its own cache and restores the outer one afterwards', () => {
    const f = path.join(dir, 'a.md');
    fs.writeFileSync(f, 'x');
    withSourceReadCache(() => {
      fileRead(makeFrame(f, 'a.md'), makeCtx());
      expect(readsOf(f)).toBe(1);
      withSourceReadCache(() => fileRead(makeFrame(f, 'a.md'), makeCtx()));
      expect(readsOf(f)).toBe(2);
      fileRead(makeFrame(f, 'a.md'), makeCtx());
      expect(readsOf(f)).toBe(2);
    });
  });

  it('returns fn result and discards the cache when fn throws', () => {
    const f = path.join(dir, 'a.md');
    fs.writeFileSync(f, 'x');
    expect(withSourceReadCache(() => 42)).toBe(42);
    expect(() => withSourceReadCache(() => {
      fileRead(makeFrame(f, 'a.md'), makeCtx());
      throw new Error('boom');
    })).toThrow('boom');
    fileRead(makeFrame(f, 'a.md'), makeCtx());
    fileRead(makeFrame(f, 'a.md'), makeCtx());
    expect(readsOf(f)).toBe(3);
  });
});
