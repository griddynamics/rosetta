// FR-ARCH-0049, FR-ARCH-0037 — applyFolderRewrites must equal the sequential reference algorithm
import { describe, it, expect, afterEach } from 'vitest';
import {
  applyFolderRewrites,
  buildRenamePairs,
  pluginRewriteReferences,
} from '../../../src/plugin-processors/plugin-rewrite-references.js';
import type { FileProcessingFrame, PluginProcessingFrame, PluginSpec } from '../../../src/types.js';

type Pairs = Array<[string, string]>;

// Verbatim copy of the reference algorithm (oracle).
function oracleRewritePathToken(content: string, from: string, to: string): string {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp('(?<!\\.[A-Za-z][A-Za-z0-9_-]*/)(?<![A-Za-z0-9_-])' + escaped, 'g');
  return content.replace(regex, to);
}
function oracle(content: string, pairs: Pairs): string {
  let result = content;
  for (const [from, to] of pairs) {
    if (from === to) continue;
    if (result.includes(from)) result = oracleRewritePathToken(result, from, to);
  }
  return result;
}

function expectSame(content: string, pairs: Pairs): void {
  expect(applyFolderRewrites(content, pairs)).toBe(oracle(content, pairs));
}

describe('applyFolderRewrites equivalence: hand-written hazards', () => {
  it('nested/overlapping froms: inner from inside a longer from', () => {
    const pairs: Pairs = [
      ['skills/a/SKILL.md', 'skills/a/SKILL2.md'],
      ['skills/', 'abilities/'],
    ];
    const text = 'see skills/a/SKILL.md and skills/b';
    expectSame(text, pairs);
    // Naive "scan once, replace found only" would miss the shorter pair after the longer one.
    expect(applyFolderRewrites(text, pairs)).toBe('see abilities/a/SKILL2.md and abilities/b');
  });

  it('suffix from nested in longer from', () => {
    const pairs: Pairs = [
      ['workflows/coding-flow.md', 'workflows/cf.md'],
      ['coding-flow.md', 'x.md'],
    ];
    expectSame('a workflows/coding-flow.md b coding-flow.md', pairs);
  });

  it('chain: an earlier to contains a later from', () => {
    const pairs: Pairs = [
      ['a/one.md', 'b/two.md'],
      ['b/two.md', 'c/three.md'],
    ];
    const text = 'a/one.md';
    expectSame(text, pairs);
    expect(applyFolderRewrites(text, pairs)).toBe('c/three.md');
  });

  it('edit boundary creates a later from', () => {
    const pairs: Pairs = [
      ['x/', 'a/'],
      ['a/b.md', 'z/b.md'],
    ];
    const text = 'x/b.md';
    expectSame(text, pairs);
    expect(applyFolderRewrites(text, pairs)).toBe('z/b.md');
  });

  it('present but boundary-blocked from does not skip later pairs', () => {
    const pairs: Pairs = [
      ['skills/', 'abilities/'],
      ['my-skills/x.md', 'q.md'],
      ['abilities/', 'final/'],
    ];
    const text = 'my-skills/x.md .cursor/skills/y.md skills/z';
    expectSame(text, pairs);
  });

  it('blocked first pair, later pair still applies', () => {
    const pairs: Pairs = [
      ['rules/', 'instructions/'],
      ['bar/', 'baz/'],
    ];
    expectSame('x-rules/ and .github/rules/ and bar/', pairs);
  });

  it('empty from falls back to reference result', () => {
    expectSame('abc', [['', 'x'], ['a', 'b']]);
    expectSame('abc', [['a', 'b'], ['', 'x']]);
    expectSame('', [['', 'x']]);
  });

  it('from === to, duplicates, unsorted, metacharacters, special replacement patterns', () => {
    expectSame('a.b a.b (x) $1', [['a.b', 'a.b'], ['(x)', '[y]'], ['a.b', '$&$&'], ['a.b', 'c']]);
    expectSame('x/y x/y/z', [['x/y', 'q'], ['x/', 'w/'], ['x/y/z', 'long']]);
    expectSame('', [['a', 'b']]);
    expectSame('anything', []);
  });
});

// Small deterministic PRNG (mulberry32); no Math.random.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('applyFolderRewrites equivalence: seeded corpus', () => {
  it('matches the reference on 4000 pseudo-random cases', () => {
    const rand = rng(0xc0ffee);
    const pick = <T,>(xs: T[]): T => xs[Math.floor(rand() * xs.length)];
    const segs = ['skills', 'a', 'b', 'rules', 'x.md', 'SKILL.md', 'coding-flow.md', '.cursor', '.github', 'my-a', 'a.b', '(a)'];
    const seps = ['/', '/', '/', '.', '-', ' ', '`', '"', "'", '[', ']', '(', ')', '\n'];
    const word = (max: number): string => {
      let out = '';
      const n = 1 + Math.floor(rand() * max);
      for (let i = 0; i < n; i++) {
        out += pick(segs);
        if (i < n - 1 || rand() < 0.4) out += rand() < 0.8 ? '/' : pick(seps);
      }
      return out;
    };
    const cases = 4000;
    for (let c = 0; c < cases; c++) {
      const np = Math.floor(rand() * 7);
      const pairs: Pairs = [];
      for (let i = 0; i < np; i++) {
        const from = rand() < 0.02 ? '' : word(3);
        const to = rand() < 0.1 ? from : rand() < 0.15 ? '$&' + word(2) : word(3);
        pairs.push([from, to]);
        if (rand() < 0.1) pairs.push([from, word(2)]); // duplicate from
      }
      let content = '';
      const nt = Math.floor(rand() * 14);
      for (let i = 0; i < nt; i++) content += (rand() < 0.5 ? word(3) : pick(segs)) + pick(seps);
      expect(applyFolderRewrites(content, pairs)).toBe(oracle(content, pairs));
    }
  });
});

describe('pluginRewriteReferences equals the oracle on buildRenamePairs pairs', () => {
  it('chained-rename frame set', () => {
    const mk = (sourcePath: string, target: string, content: string | null): FileProcessingFrame => ({
      sourcePath,
      target,
      isBinary: false,
      target_contents: content,
      source: [],
    });
    const body = 'see workflows/coding-flow.md, `skills/a/SKILL.md`, my-workflows/coding-flow.md,\n.cursor/skills/a/SKILL.md and rules/r.md';
    const frames = [
      mk('workflows/coding-flow.md', 'skills/coding-flow/SKILL.md', 'x'),
      mk('skills/a/SKILL.md', 'skills/a-renamed/SKILL.md', 'x'),
      mk('rules/r.md', 'instructions/r.md', 'x'),
      mk('docs/readme.md', 'docs/readme.md', body),
      mk('docs/other.md', 'docs/other.md', body + ' skills/a-renamed/SKILL.md'),
    ];
    const spec = {
      name: 't',
      baseSubfolder: '',
      specEntries: [{ source: 'rules/*', target: 'instructions' }],
    } as unknown as PluginSpec;
    const p: PluginProcessingFrame = { spec, vfs: [] as any, frames, templateContext: {}, errors: [] };
    const pairs = buildRenamePairs(frames, spec);
    expect(pairs.length).toBeGreaterThan(1);
    const out = pluginRewriteReferences(p);
    out.frames.forEach((f, i) => {
      const input = frames[i].target_contents as string;
      expect(f.target_contents).toBe(oracle(input, pairs));
    });
    expect(out.frames[3].target_contents).not.toBe(body);
  });

  it('a real chain: an earlier to creates a later, shorter from', () => {
    const mk = (sourcePath: string, target: string, content: string): FileProcessingFrame => ({
      sourcePath, target, isBinary: false, target_contents: content, source: [],
    });
    const frames = [
      mk('aaa/one.md', 'b/two.md', 'x'),
      mk('b/two.md', 'c/three.md', 'x'),
      mk('docs/r.md', 'docs/r.md', 'ref aaa/one.md'),
    ];
    const spec = { name: 't', baseSubfolder: '', specEntries: [] } as unknown as PluginSpec;
    const pairs = buildRenamePairs(frames, spec);
    expect(pairs).toEqual([['aaa/one.md', 'b/two.md'], ['b/two.md', 'c/three.md']]);
    const p: PluginProcessingFrame = { spec, vfs: [] as any, frames, templateContext: {}, errors: [] };
    const out = pluginRewriteReferences(p);
    const input = 'ref aaa/one.md';
    expect(out.frames[2].target_contents).toBe(oracle(input, pairs));
    // Only reachable through the chain: aaa/one.md -> b/two.md -> c/three.md
    expect(out.frames[2].target_contents).toBe('ref c/three.md');
  });
});

describe('pluginRewriteReferences builds matchers once per call (acceptance 5)', () => {
  const RealRegExp = RegExp;
  afterEach(() => { globalThis.RegExp = RealRegExp; });

  function countConstructions(frameCount: number): number {
    const mk = (sourcePath: string, target: string, content: string): FileProcessingFrame => ({
      sourcePath, target, isBinary: false, target_contents: content, source: [],
    });
    const frames = [mk('aaa/one.md', 'b/two.md', 'x'), mk('b/two.md', 'c/three.md', 'x')];
    for (let i = 0; i < frameCount; i++) frames.push(mk(`d/f${i}.md`, `d/f${i}.md`, 'ref aaa/one.md b/two.md'));
    const spec = { name: 't', baseSubfolder: '', specEntries: [] } as unknown as PluginSpec;
    const p: PluginProcessingFrame = { spec, vfs: [] as any, frames, templateContext: {}, errors: [] };
    let count = 0;
    globalThis.RegExp = new Proxy(RealRegExp, {
      construct(target, args, newTarget) { count++; return Reflect.construct(target, args, newTarget); },
    });
    try { pluginRewriteReferences(p); } finally { globalThis.RegExp = RealRegExp; }
    return count;
  }

  it('construction count does not grow with the number of frames', () => {
    const few = countConstructions(3);
    const many = countConstructions(60);
    expect(few).toBeGreaterThan(0);
    expect(many).toBe(few);
  });
});
