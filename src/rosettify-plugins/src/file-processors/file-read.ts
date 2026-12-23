// FR-ARCH-0040 — sole content ingress; text → gray-matter split; binary → bytes

import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { parseFrontmatter } from '../serialize/frontmatter.js';
import { updateFileFrame } from '../frames.js';
import type { FileProcessingFrame, TargetContext } from '../types.js';

// Binary file extensions — treat these as binary (copy verbatim)
const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.ico', '.svg', '.pdf',
  '.zip', '.tar', '.gz', '.woff', '.woff2', '.ttf', '.eot',
  '.js', '.cjs', '.mjs', // hook bundle JS files
]);

// NFR-0013: per-run source-read cache. AsyncLocalStorage keeps two overlapping runs apart.
// Text entries hold the LF-normalized string; binary entries hold bytes that are never handed out
// (each read gets a copy). Failed reads are never stored.
interface ReadCache {
  text: Map<string, string>;
  bytes: Map<string, Buffer>;
}
const readCacheStore = new AsyncLocalStorage<ReadCache>();

/**
 * Run fn with a fresh source-read cache and return its result. The cache is discarded when fn
 * returns or throws; a nested call gets its own cache. Outside any scope fileRead reads from disk
 * on every call. NFR-0013
 */
export function withSourceReadCache<T>(fn: () => T): T {
  return readCacheStore.run({ text: new Map(), bytes: new Map() }, fn);
}

function readBytes(origin: string): Buffer {
  const cache = readCacheStore.getStore();
  if (!cache) return fs.readFileSync(origin);
  let buf = cache.bytes.get(origin);
  if (!buf) {
    buf = fs.readFileSync(origin);
    cache.bytes.set(origin, buf);
  }
  return Buffer.from(buf);
}

function readText(origin: string): string {
  const cache = readCacheStore.getStore();
  const hit = cache?.text.get(origin);
  if (hit !== undefined) return hit;
  // Ensure LF-only (NFR encoding)
  const text = fs.readFileSync(origin, 'utf-8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  cache?.text.set(origin, text);
  return text;
}

/**
 * fileRead: read content from all SourceFiles and populate target_contents and frontmatter.
 * For text files: read all sources, parse frontmatter from the first, set on frame.
 * For binary: read each source as Buffer and cache it on SourceFile._readBytes.
 * FR-ARCH-0040
 */
export function fileRead(frame: FileProcessingFrame, ctx: TargetContext): FileProcessingFrame {
  const sources = frame.source;
  if (sources.length === 0) return frame;

  const ext = path.extname(frame.sourcePath).toLowerCase();
  const isBinary = BINARY_EXTENSIONS.has(ext);

  if (isBinary) {
    // Binary file: read each source's bytes and cache them on SourceFile._readBytes, so
    // fileApplyOverrides can set target_contents from the new lead source (FR-ARCH-0024).
    // More than one source is not an error here: fileApplyOverrides may still leave one;
    // fileBundle raises the error when more than one remains (FR-ARCH-0042).
    const bytes = sources.map((src) => readBytes(src.origin));
    return updateFileFrame(frame, (draft) => {
      draft.isBinary = true;
      draft.source = draft.source.map((sf, i) => ({ ...sf, _readBytes: bytes[i] }));
      draft.target_contents = bytes[0];
    });
  }

  // Text file: read each source's content separately.
  // fileRead is the sole disk-read site (FR-ARCH-0033).
  // Store each source's raw content on SourceFile._readContent for fileBundle to consume
  // without re-reading from disk (NFR-0007, F-E fix).
  // For single-source files, set target_contents directly; fileBundle will see source.length<=1 and no-op.
  const texts = sources.map((src) => readText(src.origin));

  return updateFileFrame(frame, (draft) => {
    draft.isBinary = false;

    // Set frontmatter from parsing the first source; cache each source's content on _readContent
    const parsed = parseFrontmatter(texts[0]);
    draft.source = draft.source.map((sf, i) => {
      const withContent: typeof sf = { ...sf, _readContent: texts[i] };
      if (i === 0 && parsed.frontmatter) {
        return { ...withContent, frontmatter: parsed.frontmatter };
      }
      return withContent;
    });

    // For single source: set target_contents to its raw content.
    // For multi-source: set to first source's raw content; fileBundle will concatenate properly.
    draft.target_contents = texts[0];
  });
}
