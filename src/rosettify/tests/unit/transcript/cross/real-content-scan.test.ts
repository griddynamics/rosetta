/** No real session content in fixtures or tables. NFR-TRNS-0003. */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { SYNTHETIC_ID_PATTERN } from "../../../fixtures/transcript/ids.js";

const ROOT = path.resolve(__dirname, "../../../..");
const REPO = path.resolve(ROOT, "../..");

function files(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : [p];
  });
}

const SCANNED = [
  ...files(path.join(ROOT, "tests/fixtures/transcript")),
  ...files(path.join(ROOT, "src/commands/transcript/tables")),
].filter((f) => /\.(ts|json|jsonl|md|txt)$/.test(f));

const HOME_PATH = /(\/Users\/[A-Za-z0-9._-]+|\/home\/[A-Za-z0-9._-]+|C:\\+Users)/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Oracle session ids are read at run time and never written here. */
function oracleIds(): string[] {
  const dir = path.join(REPO, "agents/TEMP/transcript/oracle-qa");
  const found = new Set<string>();
  for (const f of files(dir)) {
    if (!/\.(md|json|txt|sh|py)$/.test(f)) continue;
    for (const m of fs.readFileSync(f, "utf8").matchAll(UUID)) found.add(m[0].toLowerCase());
  }
  return [...found];
}

describe("real-content scan", () => {
  it("scans at least the shared fixtures and the tables folder", () => {
    expect(SCANNED.some((f) => f.endsWith("ids.ts"))).toBe(true);
    expect(SCANNED.some((f) => f.endsWith(path.join("tables", "claude.ts")))).toBe(true);
  });
  it("holds no home paths, no emails and no foreign UUIDs", () => {
    const problems: string[] = [];
    for (const f of SCANNED) {
      const text = fs.readFileSync(f, "utf8");
      const rel = path.relative(ROOT, f);
      if (HOME_PATH.test(text)) problems.push(`${rel}: home path`);
      if (EMAIL.test(text)) problems.push(`${rel}: email`);
      for (const m of text.matchAll(UUID)) {
        if (!SYNTHETIC_ID_PATTERN.test(m[0].toLowerCase())) problems.push(`${rel}: uuid ${m[0].slice(0, 8)}…`);
      }
    }
    expect(problems).toEqual([]);
  });
  it("holds none of the local oracle session ids (skipped when the folder is absent)", () => {
    const ids = oracleIds();
    if (ids.length === 0) return;
    const hits: string[] = [];
    for (const f of SCANNED) {
      const text = fs.readFileSync(f, "utf8").toLowerCase();
      for (const id of ids) if (text.includes(id)) hits.push(path.relative(ROOT, f));
    }
    expect(hits).toEqual([]);
  });
});
