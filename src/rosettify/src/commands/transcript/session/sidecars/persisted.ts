/**
 * Reading a persisted tool output safely (FR-TRNS-0022, NFR-TRNS-0002): the real path (symlinks resolved) must lie
 * under the session's tool-results folder, and a file over the cap is described, never held in memory.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { persistedKind } from "./claude.js";

/** Largest persisted output the command reads whole. */
export const MAX_PERSISTED_BYTES = 4 * 1024 * 1024;

export interface LargeCounts { words: number; chars: number; lines: number }

export type PersistedRead = { read: false; large?: LargeCounts } | { read: true; text: string };

/** Words, characters and lines of a file, counted over a stream so memory stays bounded. */
export async function countFile(file: string): Promise<LargeCounts> {
  const dec = new StringDecoder("utf8");
  let words = 0;
  let chars = 0;
  let lines = 0;
  let inWord = false;
  const feed = (s: string): void => {
    chars += s.length;
    for (const ch of s) {
      if (ch === "\n") lines++;
      const space = /\s/.test(ch);
      if (!space && !inWord) words++;
      inWord = !space;
    }
  };
  for await (const chunk of fs.createReadStream(file)) feed(dec.write(chunk as Buffer));
  feed(dec.end());
  return { words, chars, lines: chars > 0 ? lines + 1 : 0 };
}

/**
 * `{read:false}` for a pointer outside the folder (relative paths and symlinks that leave it count as outside).
 * Throws when the file or the folder cannot be read.
 */
export async function readPersistedUnder(dir: string, file: string): Promise<PersistedRead> {
  if (!path.isAbsolute(file)) return { read: false };
  const [realDir, realFile] = await Promise.all([fs.promises.realpath(dir), fs.promises.realpath(file)]);
  if (persistedKind(realDir, realFile) === "outside") return { read: false };
  const st = await fs.promises.stat(realFile);
  if (st.size > MAX_PERSISTED_BYTES) return { read: false, large: await countFile(realFile) };
  return { read: true, text: await fs.promises.readFile(realFile, "utf8") };
}
