/**
 * Claude-shaped large session generator. NFR-TRNS-0002, NFR-TRNS-0003.
 * Everything is synthetic: ids from ids.ts, text from a fixed made-up vocabulary, paths under /synthetic.
 * Shape (from the largest local session profile): 1 main file holding about 9% of the bytes plus
 * (threads - 1) subagent files; mostly few-KB lines with a tail of very large lines.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { syntheticId } from "./ids.js";

export interface LargeSessionSpec {
  threads: number;
  targetBytes: number;
  seed?: number;
}

export interface LargeSession {
  /** Temp directory holding the whole fixture; delete with `removeLargeSession`. */
  dir: string;
  sessionId: string;
  mainFile: string;
  subagentFiles: string[];
  files: string[];
  bytes: number;
  lines: number;
}

const VOCAB = [
  "alpha", "bravo", "cedar", "delta", "ember", "fjord", "garnet", "harbor", "iris", "juniper",
  "kelp", "lumen", "meadow", "nectar", "onyx", "prism", "quartz", "ripple", "sable", "tundra",
  "umber", "violet", "willow", "xenon", "yarrow", "zephyr", "build", "check", "render", "stream",
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function words(rand: () => number, targetChars: number): string {
  const out: string[] = [];
  let n = 0;
  while (n < targetChars) {
    const w = VOCAB[Math.floor(rand() * VOCAB.length)];
    out.push(w);
    n += w.length + 1;
  }
  return out.join(" ");
}

/**
 * Line payload size, about 6 KB on average (the profile averages 3-6 KB per line):
 * 96.7% 0.5-6.5 KB, 3% 30-90 KB, 0.3% 150-300 KB. The tail is capped so that the 18 MB and 184 MB
 * fixtures hold the same largest-line scale (the reader's bound is the largest single line).
 */
function textSize(rand: () => number): number {
  const r = rand();
  if (r < 0.003) return 150_000 + Math.floor(rand() * 150_000);
  if (r < 0.033) return 30_000 + Math.floor(rand() * 60_000);
  return 500 + Math.floor(rand() * 6_000);
}

export function createLargeSession(spec: LargeSessionSpec): LargeSession {
  const { threads, targetBytes } = spec;
  if (threads < 1) throw new RangeError("threads must be >= 1");
  const rand = mulberry32(spec.seed ?? 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-large-"));
  const sessionId = syntheticId(1);
  const subDir = path.join(dir, sessionId, "subagents");
  if (threads > 1) fs.mkdirSync(subDir, { recursive: true });
  const mainFile = path.join(dir, `${sessionId}.jsonl`);
  const subagentFiles: string[] = [];
  const mainBudget = threads > 1 ? Math.floor(targetBytes * 0.09) : targetBytes;
  const subBudget = threads > 1 ? Math.floor((targetBytes - mainBudget) / (threads - 1)) : 0;

  let idCounter = 1000;
  let bytes = 0;
  let lines = 0;

  const writeThread = (file: string, budget: number, agentId: string | undefined): void => {
    const fd = fs.openSync(file, "w");
    let written = 0;
    let parent: string | null = null;
    let batch: string[] = [];
    let batchBytes = 0;
    const flush = (): void => {
      if (batch.length === 0) return;
      fs.writeSync(fd, batch.join(""));
      batch = [];
      batchBytes = 0;
    };
    try {
      let i = 0;
      while (written < budget) {
        const uuid = syntheticId(idCounter++);
        const isUser = i % 3 === 0;
        const isResult = i % 3 === 2;
        const size = textSize(rand);
        if (written > 0 && written + size > budget) break;
        const text = words(rand, size);
        const record: Record<string, unknown> = {
          parentUuid: parent,
          isSidechain: agentId !== undefined,
          type: isUser || isResult ? "user" : "assistant",
          uuid,
          timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, 0) + i * 1000).toISOString(),
          sessionId,
          cwd: "/synthetic/project",
          ...(agentId !== undefined ? { agentId } : {}),
          message: isUser
            ? { role: "user", content: text }
            : isResult
              ? {
                  role: "user",
                  content: [{ type: "tool_result", tool_use_id: `toolu_${syntheticId(idCounter)}`, content: text, is_error: false }],
                }
              : {
                  role: "assistant",
                  model: "synthetic-model",
                  content: [
                    { type: "text", text: text.slice(0, 200) },
                    { type: "tool_use", id: `toolu_${syntheticId(idCounter)}`, name: "Read", input: { file_path: "/synthetic/project/a.ts", note: text } },
                  ],
                  usage: { input_tokens: 10, output_tokens: 20 },
                },
        };
        const line = JSON.stringify(record) + "\n";
        const len = Buffer.byteLength(line);
        batch.push(line);
        batchBytes += len;
        written += len;
        lines += 1;
        parent = uuid;
        i += 1;
        if (batchBytes > 4_000_000) flush();
      }
      flush();
    } finally {
      fs.closeSync(fd);
    }
    bytes += written;
  };

  writeThread(mainFile, mainBudget, undefined);
  for (let t = 1; t < threads; t++) {
    const agentId = `a${t.toString(16).padStart(6, "0")}`;
    const file = path.join(subDir, `agent-${agentId}.jsonl`);
    subagentFiles.push(file);
    writeThread(file, subBudget, agentId);
  }
  return { dir, sessionId, mainFile, subagentFiles, files: [mainFile, ...subagentFiles], bytes, lines };
}

export function removeLargeSession(s: LargeSession): void {
  fs.rmSync(s.dir, { recursive: true, force: true });
}
