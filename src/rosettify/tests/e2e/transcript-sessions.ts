/**
 * Synthetic sessions of every agent and store for the transcript e2e tests (NFR-TRNS-0003: invented content only).
 * Each session holds the marker `marker-alpha` in a prompt or reply and one shell call, so one lookup finds every agent.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { CliLog, cid, vsLog, vsMd, vsPaths, vsRequest, writeVsJsonl } from "../fixtures/transcript/copilot.js";
import { CodexThread, idOf, writeCodexStore } from "../fixtures/transcript/codex.js";
import { CursorThread, stamp, writeCursorSession } from "../fixtures/transcript/cursor.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../fixtures/transcript/claude.js";

export const MARKER = "marker-alpha";

export interface E2eSession {
  /** Label of the store, for test titles. */
  label: string;
  /** Value of the `agent` input. */
  agent: "claude" | "codex" | "copilot" | "cursor";
  /** Full path of the main file. */
  path: string;
  /** Folder that holds every file of the session (for read-only checks). */
  root: string;
  cleanup(): void;
}

function claude(): E2eSession {
  const t = new Thread().prompt(`start the job ${MARKER}`).tick(1)
    .assistant("m1", [textBlock("working"), toolUse("t1", "Bash", { command: "echo hello" })], usage(10, 100, 0, 5)).tick(1)
    .result("t1", "hello").tick(1)
    .assistant("m2", [textBlock("done")], usage(12, 120, 0, 3));
  const s = writeClaudeSession({ main: t });
  return { label: "claude", agent: "claude", path: s.main, root: s.dir, cleanup: s.cleanup };
}

function codex(): E2eSession {
  const A = idOf(1);
  const t = new CodexThread(A).meta().started("a").context("a").user("a", `do the work ${MARKER}`).reason("a")
    .call("a", "c1", "exec_command", { cmd: "echo hello" }).output("a", "c1", "hello").say("a", "done").complete("a");
  const s = writeCodexStore([{ thread: t }]);
  return { label: "codex", agent: "codex", path: s.paths[0] as string, root: s.dir, cleanup: s.cleanup };
}

function copilotCli(): E2eSession {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-e2e-cli-"));
  const L = new CliLog(cid(40)).start().tick().system().user(`please help ${MARKER}`).turnStart("0").tick()
    .msg("m1", { out: 5, content: "on it", tools: ["c1"] }).tick()
    .toolStart("c1", "bash", { command: "echo hello" }).tick().toolEnd("c1", { content: "hello" }).tick().turnEnd("0");
  return { label: "copilot cli", agent: "copilot", path: L.write(dir), root: dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function copilotVscode(): E2eSession {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-e2e-vs-"));
  const file = writeVsJsonl(vsPaths(dir), cid(41), vsLog(cid(41), [vsRequest({ id: "a", ts: 0, parts: [vsMd(`hello ${MARKER}`)] })]));
  return { label: "copilot vscode", agent: "copilot", path: file, root: dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function cursor(): E2eSession {
  const t = new CursorThread().prompt(`go ${MARKER}`, { stamp: stamp("Oct", 2, 2026, "11:20 AM") }).say("hello")
    .tool("Shell", { command: "echo hello" }).turnEnded("success");
  const s = writeCursorSession(t);
  return { label: "cursor", agent: "cursor", path: s.main, root: s.root, cleanup: s.cleanup };
}

/** One synthetic session per agent and store (five). The caller cleans them up. */
export function buildSessions(): E2eSession[] {
  return [claude(), codex(), copilotCli(), copilotVscode(), cursor()];
}
