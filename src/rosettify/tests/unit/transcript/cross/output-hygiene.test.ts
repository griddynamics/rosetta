/** What the command writes itself: no cost keys, no internal ids, session content as recorded. FR-TRNS-0038, 0067. */
import { afterAll, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { transcriptHelpContent } from "../../../../src/commands/transcript/help-content.js";
import * as errors from "../../../../src/commands/transcript/errors.js";
import { transcriptSchemasDict } from "../../../../src/commands/transcript/schemas.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { CliLog, cid } from "../../../fixtures/transcript/copilot.js";
import { MARKER, allSubcommands, buildSessions, call, keysOf, type Out } from "./helpers.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, "../../../../src/commands/transcript");

const cleanups: Array<() => void> = [];
afterAll(() => cleanups.forEach((c) => c()));

describe("no cost keys (FR-TRNS-0067.AC1)", () => {
  const COST = /cost|price|usd|dollar|spend/i;
  /** Keys the command names; the `record` of a dig entry is the session's own content. */
  const commandKeys = (v: unknown, out: string[] = []): string[] => {
    if (Array.isArray(v)) v.forEach((x) => commandKeys(x, out));
    else if (v !== null && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        out.push(k);
        if (k !== "record") commandKeys(x, out);
      }
    }
    return out;
  };

  it("extract, dig and lookup name no cost, price, usd or dollar key on any of five stores", async () => {
    const sessions = buildSessions();
    cleanups.push(() => sessions.forEach((s) => s.cleanup()));
    for (const s of sessions) {
      const out = await allSubcommands(s);
      for (const [name, r] of Object.entries(out)) {
        expect(r.ok, `${s.label} ${name}`).toBe(true);
        expect(commandKeys(r.result).filter((k) => COST.test(k)), `${s.label} ${name}`).toEqual([]);
      }
    }
  });

  it("the output schemas declare no cost key either", () => {
    expect([...keysOf(transcriptSchemasDict)].filter((k) => COST.test(k))).toEqual([]);
  });
});

describe("session content as recorded (FR-TRNS-0038.AC1)", () => {
  it("a tool result holding a requirement id, a ticket key and a home path comes back unchanged at dig full and in a lookup snippet", async () => {
    const text = "see FR-ARCH-0016 and CTORNDGAIN-1333 in /srv/data/a.ts";
    const t = new Thread().prompt("p").tick(1).assistant("m1", [toolUse("t1", "Bash", { command: "cat notes" })], usage(1, 1, 0, 1)).tick(1).result("t1", text);
    const s = writeClaudeSession({ main: t });
    cleanups.push(s.cleanup);
    const dig = await call({ subcommand: "dig", agent: "claude", path: s.main, area: "main:3", level: "full" });
    expect(JSON.stringify(dig.result)).toContain(text);
    const lk = await call({ subcommand: "lookup", agent: "claude", path: s.main, query: "CTORNDGAIN-1333" });
    expect(JSON.stringify(lk.result)).toContain("CTORNDGAIN-1333");
  });
});

// --- leakage over what the command authors (FR-TRNS-0038.AC2) ------------------------------------------------

const REQ_ID = /\b(?:FR|NFR|INT|DATA)-[A-Z0-9]+-\d{4}\b/g;
const TICKET = /CTORNDGAIN-\d+/g;
const INTERNAL = /(?:\bsrc\/|commands\/transcript|\bT\/|rosettify\/src\b|\.ts\b)/g;
const leaks = (text: string): string[] => [...(text.match(REQ_ID) ?? []), ...(text.match(TICKET) ?? []), ...(text.match(INTERNAL) ?? [])];

describe("leakage over help, schemas, errors and warnings (FR-TRNS-0038.AC2)", () => {
  it("the help content holds no requirement id, ticket id, internal path or module name", () => {
    expect(leaks(JSON.stringify(transcriptHelpContent))).toEqual([]);
  });

  it("every schema description is clean", () => {
    const descriptions: string[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") {
        for (const [k, x] of Object.entries(v)) {
          if (k === "description" && typeof x === "string") descriptions.push(x);
          else walk(x);
        }
      }
    };
    walk(transcriptSchemasDict);
    walk(transcriptHelpContent.inputs); // the parameter descriptions live once, in the help inputs list
    expect(descriptions.length).toBeGreaterThan(0);
    expect(leaks(descriptions.join("\n"))).toEqual([]);
  });

  it("every authored error and warning text, built with sample values, is clean", () => {
    const texts: string[] = [];
    const sample = (f: unknown): void => {
      const fn = f as (...a: string[]) => unknown;
      for (const args of [[], ["a"], ["a", "b"], ["a", "b", "c"]]) {
        try {
          const r = fn(...args);
          if (typeof r === "string") texts.push(r);
          else if (r && typeof r === "object") texts.push(JSON.stringify(r instanceof errors.TranscriptError ? { code: r.code, detail: r.detail } : r));
          return;
        } catch { /* try more arguments */ }
      }
    };
    for (const [name, v] of Object.entries(errors)) {
      if (typeof v === "string") texts.push(v);
      else if (typeof v === "function" && name !== "TranscriptError") sample(v);
    }
    expect(texts.length).toBeGreaterThan(15);
    expect(leaks(texts.join("\n"))).toEqual([]);
  });

  it("warnings and errors of real runs are clean, and carry the caller's own values only", async () => {
    const texts: string[] = [];
    const take = (r: Out): void => {
      for (const w of ((r.result?.["warnings"] as Array<{ message: string }> | undefined) ?? [])) texts.push(w.message);
      if (r.error) texts.push(r.error);
    };
    // a malformed line, an unknown record type, copied history is not needed: these two cover the usual warnings
    const t = new Thread().prompt("p").tick(1).add("{not json").add(JSON.stringify({ type: "zz-new-kind", sessionId: "s" }));
    const s = writeClaudeSession({ main: t });
    cleanups.push(s.cleanup);
    take(await call({ subcommand: "extract", agent: "claude", path: s.main }));
    const sessions = buildSessions();
    cleanups.push(() => sessions.forEach((x) => x.cleanup()));
    for (const x of sessions) take(await call({ subcommand: "extract", agent: x.agent, path: x.path }));
    take(await call({ subcommand: "extract", agent: "gemini", path: s.main }));
    take(await call({ subcommand: "dig", agent: "claude", path: s.main, area: "main:9-1" }));
    take(await call({ subcommand: "lookup", agent: "claude", path: s.main }));
    take(await call({ subcommand: "lookup", agent: "claude", path: s.main, query: "(", regex: true }));
    take(await call({ subcommand: "lookup", agent: "claude", path: s.main, probes: [{ id: "a" }] }));
    take(await call({ subcommand: "extract", agent: "codex", path: s.main }));
    const cli = new CliLog(cid(60)).start().user("x").write(path.dirname(s.main));
    take(await call({ subcommand: "extract", agent: "claude", path: cli }));
    expect(texts.length).toBeGreaterThan(8);
    expect(texts.some((m) => m.includes("zz-new-kind"))).toBe(true);
    expect(leaks(texts.join("\n").replaceAll(s.main, "").replaceAll(cli, ""))).toEqual([]);
    void MARKER; void textBlock;
  });
});

// --- static scan: no requirement or ticket id in any string the code can emit ------------------------------

/** Source with comments removed; string and template literals are kept. */
function stripComments(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const c = src[i] as string;
    const n = src[i + 1];
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++; i += 2; continue; }
    if (c === '"' || c === "'" || c === "`") {
      const q = c;
      out += c; i++;
      while (i < src.length && src[i] !== q) {
        if (src[i] === "\\") { out += src[i]; i++; }
        out += src[i]; i++;
        if (q !== "`" && src[i] === "\n") break;
      }
      out += q; i++;
      continue;
    }
    out += c; i++;
  }
  return out;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sourceFiles(path.join(dir, e.name)) : e.name.endsWith(".ts") ? [path.join(dir, e.name)] : []));
}

describe("no requirement or ticket id in code, only in comments (FR-TRNS-0038.AC2)", () => {
  it("the scan sees an id in a string and ignores one in a line or block comment (control)", () => {
    const code = stripComments('const a = "FR-TRNS-0001"; // FR-TRNS-0002\n/* NFR-TRNS-0003 */ const b = `CTORNDGAIN-1 ${a}`;');
    expect([...(code.match(REQ_ID) ?? []), ...(code.match(TICKET) ?? [])]).toEqual(["FR-TRNS-0001", "CTORNDGAIN-1"]);
  });
  it("no string literal under the transcript command holds a requirement or ticket id", () => {
    const files = sourceFiles(SRC);
    expect(files.length).toBeGreaterThan(80);
    const bad: string[] = [];
    for (const f of files) {
      const code = stripComments(fs.readFileSync(f, "utf8"));
      for (const m of [...(code.match(REQ_ID) ?? []), ...(code.match(TICKET) ?? [])]) bad.push(`${path.relative(SRC, f)}: ${m}`);
    }
    expect(bad).toEqual([]);
  });
});
