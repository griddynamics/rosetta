/** The command reads local files only: URLs are recorded, never fetched. FR-TRNS-0080.AC3, NFR-TRNS-0001. */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, "../../../../src/commands/transcript");

const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith(".ts") ? [path.join(dir, e.name)] : []));

/** Import specifiers and dynamic imports of a source text. */
const specifiers = (src: string): string[] =>
  [...src.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)["']([^"']+)["']/g)].map((m) => m[1] as string);

const NETWORK = /^(?:node:)?(?:net|http|https|http2|tls|dgram|dns|dns\/promises|cluster|worker_threads|child_process|undici|axios|node-fetch|ws)(?:\/.*)?$/;
const NETWORK_CALLS = /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bnew\s+URL\s*\(\s*[^)]*\)\s*\.\s*(?:fetch)/;

describe("no network and no process spawning under the transcript command (FR-TRNS-0080.AC3)", () => {
  const all = files(SRC);

  it("scans every source file", () => {
    expect(all.length).toBeGreaterThan(80);
  });

  it("imports no network, subprocess or HTTP module", () => {
    const bad: string[] = [];
    for (const f of all) for (const s of specifiers(fs.readFileSync(f, "utf8"))) if (NETWORK.test(s)) bad.push(`${path.relative(SRC, f)}: ${s}`);
    expect(bad).toEqual([]);
  });

  it("calls no fetch, XMLHttpRequest or WebSocket", () => {
    const bad = all.filter((f) => NETWORK_CALLS.test(fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")));
    expect(bad.map((f) => path.relative(SRC, f))).toEqual([]);
  });

  it("the scan catches a network import and a fetch call (control)", () => {
    expect(specifiers('import http from "node:http"; const x = await import("net");').filter((s) => NETWORK.test(s))).toEqual(["node:http", "net"]);
    expect(NETWORK_CALLS.test("await fetch(url)")).toBe(true);
  });

  it("only built-in node modules and the package's own files are imported, except the SDK-free command code", () => {
    const external: string[] = [];
    for (const f of all) for (const s of specifiers(fs.readFileSync(f, "utf8"))) if (!s.startsWith(".") && !s.startsWith("node:")) external.push(`${path.relative(SRC, f)}: ${s}`);
    expect(external).toEqual([]);
  });
});
