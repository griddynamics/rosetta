/**
 * transcript command E2E tests: spawn the built rosettify binary on synthetic sessions of every agent and store.
 * FR-TRNS-0001 (surface), 0003 (inputs and help), 0020 (agent and path), 0038 (data, not instructions), 0043 (area),
 * 0067 (no cost), 0080, 0097 (probes), 0099 (error codes), NFR-TRNS-0001, NFR-TRNS-0002 (flush of a large output).
 *
 * Requires: npm run build must have been run first.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { CliLog, cid } from "../fixtures/transcript/copilot.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../fixtures/transcript/claude.js";
import { type E2eSession, MARKER, buildSessions } from "./transcript-sessions.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(__dirname, "../../dist/bin/rosettify.js");

interface Run { status: number | null; stdout: string; stderr: string; json: Record<string, unknown> | null }

function cli(args: string[], maxBuffer = 64 * 1024 * 1024): Run {
  const r = spawnSync(process.execPath, [BIN, "transcript", ...args], { encoding: "utf8", timeout: 60_000, maxBuffer });
  let json: Record<string, unknown> | null = null;
  try { json = JSON.parse(r.stdout) as Record<string, unknown>; } catch { /* not JSON */ }
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "", json };
}

let sessions: E2eSession[] = [];
const tmpRoots: string[] = [];
const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-e2e-transcript-"));
  tmpRoots.push(d);
  return d;
};

beforeAll(() => {
  if (!fs.existsSync(BIN)) throw new Error(`Binary not found: ${BIN}. Run 'npm run build' first.`);
  sessions = buildSessions();
});
afterAll(() => {
  for (const s of sessions) s.cleanup();
  for (const d of tmpRoots) fs.rmSync(d, { recursive: true, force: true });
});

describe("every subcommand on every agent and store (FR-TRNS-0001.AC1, FR-TRNS-0020.AC1)", () => {
  it("extract, dig and lookup exit 0 and print one JSON document with the section keys, on five stores", () => {
    expect(sessions).toHaveLength(5);
    for (const s of sessions) {
      const ex = cli(["extract", s.agent, s.path]);
      expect(ex.status, `${s.label} extract`).toBe(0);
      expect(ex.stderr, s.label).toBe("");
      expect(Object.keys(ex.json ?? {}), s.label).toEqual(expect.arrayContaining(["session", "stats", "threads", "turns", "warnings"]));
      expect((ex.json?.["session"] as { agent: string }).agent).toBe(s.agent);

      const st = cli(["stats", s.agent, s.path]);
      expect(st.status, `${s.label} stats`).toBe(0);
      expect(Object.keys(st.json ?? {}), s.label).toEqual(expect.arrayContaining(["session", "totals", "threads", "records", "next"]));
      const text = cli(["stats", s.agent, s.path, "--format", "text", "--sections", "records"]);
      expect(text.status, `${s.label} stats text`).toBe(0);
      expect(text.stdout, s.label).toMatch(/^## records \(/);

      const dg = cli(["dig", s.agent, s.path, "main"]);
      expect(dg.status, `${s.label} dig`).toBe(0);
      expect((dg.json?.["entries"] as unknown[]).length, `${s.label} dig entries`).toBeGreaterThan(0);

      const lk = cli(["lookup", s.agent, s.path, MARKER]);
      expect(lk.status, `${s.label} lookup`).toBe(0);
      expect(lk.json?.["total"], `${s.label} lookup total`).toBeGreaterThanOrEqual(1);
    }
  }, 60_000); // spawns many CLI processes: bounded per test, not by the 5 s default

  it("a ref copied from extract works as the dig area (FR-TRNS-0043)", () => {
    for (const s of sessions) {
      const ex = cli(["extract", s.agent, s.path]);
      const first = (ex.json?.["threads"] as Array<{ refs: string }>)[0]!.refs;
      const dg = cli(["dig", s.agent, s.path, first]);
      expect(dg.status, s.label).toBe(0);
      expect((dg.json?.["entries"] as unknown[]).length, s.label).toBeGreaterThan(0);
    }
  }, 60_000); // spawns CLI processes: bounded per test

  it("no output carries a cost or price key (FR-TRNS-0067.AC1)", () => {
    for (const s of sessions) {
      const out = cli(["extract", s.agent, s.path]).stdout;
      expect(/"[A-Za-z_]*(cost|price|usd|dollar)[A-Za-z_]*"\s*:/i.test(out), s.label).toBe(false);
    }
  }, 60_000); // spawns CLI processes: bounded per test
});

describe("help (FR-TRNS-0003.AC3, FR-TRNS-0001.AC1)", () => {
  it("F7: `transcript` as a value of another command does not print transcript help", () => {
    const r = spawnSync(process.execPath, [BIN, "specs", "query", "transcript", "--help"], { encoding: "utf8", timeout: 60_000 });
    expect((JSON.parse(r.stdout) as { name?: string }).name).not.toBe("transcript");
  });
  it("transcript --help and a bare transcript print the same help, listing every input", () => {
    const h = cli(["--help"]);
    const bare = cli([]);
    expect(h.status).toBe(0);
    expect(bare.status).toBe(0);
    // FR-HELP-0002 (amended): the default help has no schemas and names the topic that serves them
    expect(bare.json).toEqual(h.json);
    expect(h.json).not.toHaveProperty("schemas");
    expect(JSON.stringify(h.json).length).toBeLessThan(15_000);
    expect(JSON.stringify(h.json?.["topics"])).toContain("--topic schemas");
    const t = cli(["--help", "--topic", "schemas"]);
    expect(Object.keys(t.json?.["schemas"] as object).length).toBeGreaterThan(5);
    expect(t.json?.["topic"]).toBe("schemas");
    expect(h.json?.["name"]).toBe("transcript");
    const inputs = (h.json?.["inputs"] as Array<{ name: string; default: string; description: string }>).map((i) => i.name);
    for (const f of ["agent", "path", "area", "query", "level", "budget_bytes", "probes", "regex", "tool", "role", "include_sqlite", "sections"]) {
      expect(inputs, f).toContain(f);
    }
    for (const i of h.json?.["inputs"] as Array<{ default: string; description: string }>) {
      expect(i.default.length).toBeGreaterThan(0);
      expect(i.description.length).toBeGreaterThan(0);
    }
  }, 60_000); // spawns CLI processes: bounded per test
});

describe("help examples run as written (FR-TRNS-0003.AC3)", () => {
  it("each CLI example, with the placeholder paths replaced, exits 0 and prints one JSON document; each MCP example names real inputs", () => {
    const help = cli(["--help"]).json as { subcommands: Array<{ name: string; examples: Record<string, unknown> }>; inputs: Array<{ name: string }> };
    const s = sessions[0]!;
    const probes = path.join(tmp(), "probes.json");
    fs.writeFileSync(probes, JSON.stringify([{ id: "p", pattern: MARKER }]));
    const tokens = (line: string): string[] => [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? (m[3] as string));
    const names = new Set(help.inputs.map((i) => i.name));
    let ran = 0;
    // the probe and path-class examples live in their help topics
    const topic = (t: string, k: string): Record<string, unknown> => (cli(["--help", "--topic", t]).json as Record<string, Record<string, unknown>>)[k]!;
    const fromTopics = [
      { name: "lookup", examples: { probes_cli: topic("probes", "examples")["cli"], probes_mcp: topic("probes", "examples")["mcp"] } },
      { name: "extract", examples: { path_classes_cli: topic("path-classes", "path_classes_example")["cli"], path_classes_mcp: topic("path-classes", "path_classes_example")["mcp"] } },
    ];
    for (const sub of [...help.subcommands, ...fromTopics]) {
      for (const [key, ex] of Object.entries(sub.examples)) {
        if (key.endsWith("cli")) {
          const args = tokens(ex as string).slice(1).map((t) => (t === "/path/to/session.jsonl" ? s.path : t === "/path/to/probes.json" ? probes : t));
          const r = cli(args);
          expect(r.status, `${sub.name} ${key}: ${ex as string}`).toBe(0);
          expect(r.json, `${sub.name} ${key}`).not.toBeNull();
          ran += 1;
        } else {
          for (const f of Object.keys(ex as object)) expect(names.has(f) || f === "subcommand", `${sub.name} ${key}: ${f}`).toBe(true);
        }
      }
    }
    expect(ran).toBeGreaterThanOrEqual(7);
  }, 60_000); // spawns many CLI processes: bounded per test, not by the 5 s default
  it("the notes warn that a regular expression can take very long (ReDoS caution)", () => {
    const notes = (cli(["--help"]).json as { notes: string[] }).notes.join("\n");
    expect(notes).toMatch(/nested repetition/);
  });
});

describe("every error code, with help only for usage errors (FR-TRNS-0099)", () => {
  const claude = (): E2eSession => sessions[0]!;
  let subFile = "";
  let renamed = "";
  let dirPath = "";
  beforeAll(() => {
    const kid = new Thread(true, "aa11").prompt("kid task");
    const sub = writeClaudeSession({ main: new Thread().prompt("p").tick(1).assistant("m1", [textBlock("x"), toolUse("t1", "Agent", {})], usage(1, 1, 0, 1)), subs: [{ agentId: "aa11", thread: kid }] });
    subFile = sub.subFile("aa11");
    tmpRoots.push(sub.dir);
    const d = tmp();
    renamed = new CliLog(cid(50)).start().user("x").write(d);
    const other = path.join(d, "other.jsonl");
    fs.renameSync(renamed, other);
    renamed = other;
    dirPath = d;
  });

  const cases: Array<{ name: string; args: () => string[]; code: string; help: boolean; detail?: string }> = [
    { name: "unsupported_agent", args: () => ["extract", "gemini", claude().path], code: "unsupported_agent", help: true, detail: "valid: claude, codex, copilot, cursor" },
    { name: "invalid_parameter", args: () => ["extract", "claude", claude().path, "--top-n", "0"], code: "invalid_parameter", help: true, detail: "top_n" },
    { name: "path_not_found", args: () => ["extract", "claude", path.join(os.tmpdir(), "no-such-session.jsonl")], code: "path_not_found", help: false },
    { name: "invalid_path", args: () => ["extract", "claude", dirPath], code: "invalid_path", help: false },
    { name: "agent_mismatch", args: () => ["extract", "codex", claude().path], code: "agent_mismatch", help: false, detail: "looks like" },
    { name: "unsupported_store", args: () => ["extract", "copilot", renamed], code: "unsupported_store", help: false },
    { name: "not_main_file", args: () => ["extract", "claude", subFile], code: "not_main_file", help: false, detail: "main file" },
    { name: "invalid_area", args: () => ["dig", "claude", claude().path, "main:40-10"], code: "invalid_area", help: true },
    { name: "invalid_level", args: () => ["dig", "claude", claude().path, "main", "--level", "summary"], code: "invalid_level", help: true },
    { name: "missing_query", args: () => ["lookup", "claude", claude().path], code: "missing_query", help: true },
    { name: "invalid_regex", args: () => ["lookup", "claude", claude().path, "(", "--regex"], code: "invalid_regex", help: false },
    { name: "invalid_probe", args: () => ["lookup", "claude", claude().path, "--probes", '[{"id":"a"}]'], code: "invalid_probe", help: false },
  ];

  it.each(cases)("$name: error code in the message, one JSON document, non-zero exit", (c) => {
    const r = cli(c.args());
    expect(r.status, c.name).not.toBe(0);
    expect(r.json, c.name).not.toBeNull();
    const error = r.json?.["error"] as string;
    expect(error.startsWith(`${c.code}:`), `${c.name}: ${error}`).toBe(true);
    if (c.detail) expect(error).toContain(c.detail);
    expect(r.json && "help" in r.json, `${c.name} help`).toBe(c.help);
    expect(r.json?.["result"]).toBeUndefined();
  });

  it("an unknown subcommand and a missing required field are usage errors with help", () => {
    const unknown = cli(["summary", "claude", claude().path]);
    expect((unknown.json?.["error"] as string).startsWith("unknown_command:")).toBe(true);
    expect(unknown.json && "help" in unknown.json).toBe(true);
    const noArea = cli(["dig", "claude", claude().path]);
    expect(noArea.json?.["error"]).toContain("area");
    expect(noArea.json && "help" in noArea.json).toBe(true);
  });
});

describe("area before the query (FR-TRNS-0003)", () => {
  it("--area given before a multi-word query keeps the query whole and gives the same matches", () => {
    const s = sessions[0]!;
    const before = cli(["lookup", s.agent, s.path, "--area", "main", `start the job ${MARKER}`]);
    const after = cli(["lookup", s.agent, s.path, `start the job ${MARKER}`, "--area", "main"]);
    expect(before.status).toBe(0);
    expect(before.json?.["total"]).toBe(1);
    expect(before.json).toEqual(after.json);
  });
});

describe("probes from a file and inline (FR-TRNS-0097)", () => {
  const probes = [
    { id: "marker-seen", pattern: MARKER, min: 1 },
    { id: "never-seen", pattern: "zzz-not-present-zzz", min: 1 },
    { id: "shell-role", pattern: "echo", role: "tool_call" },
  ];

  it("a probe file and the same list inline give identical rows and summary; verdicts follow the data", () => {
    const s = sessions[0]!;
    const file = path.join(tmp(), "probes.json");
    fs.writeFileSync(file, JSON.stringify(probes));
    const fromFile = cli(["lookup", s.agent, s.path, "--probes", file]);
    const inline = cli(["lookup", s.agent, s.path, "--probes", JSON.stringify(probes)]);
    expect(fromFile.status).toBe(0);
    expect(fromFile.json?.["probes"]).toEqual(inline.json?.["probes"]);
    expect(fromFile.json?.["probe_summary"]).toEqual(inline.json?.["probe_summary"]);
    const rows = fromFile.json?.["probes"] as Array<{ id: string; verdict: string }>;
    expect(rows.find((r) => r.id === "marker-seen")?.verdict).toBe("pass");
    expect(rows.find((r) => r.id === "never-seen")?.verdict).toBe("fail");
    expect(rows).toHaveLength(3);
  });

  it("a missing probe file is path_not_found without help", () => {
    const r = cli(["lookup", sessions[0]!.agent, sessions[0]!.path, "--probes", path.join(os.tmpdir(), "no-probes-here.json")]);
    expect((r.json?.["error"] as string).startsWith("path_not_found:")).toBe(true);
  });
});

describe("a large full output survives the pipe (NFR-TRNS-0002, stdout flush before exit)", () => {
  it("a dig at level full of a 1.4 MB entry asking for 5 MB stays under the output ceiling: one parseable JSON document, exit 0 (FR-TRNS-0100)", () => {
    const big = "alpha bravo cedar delta ember fjord\n".repeat(40_000);
    const t = new Thread().prompt("start").tick(1)
      .assistant("m1", [toolUse("t1", "Bash", { command: "cat big" })], usage(1, 1, 0, 1)).tick(1)
      .result("t1", big).tick(1)
      .assistant("m2", [textBlock("done")], usage(1, 1, 0, 1));
    const s = writeClaudeSession({ main: t });
    tmpRoots.push(s.dir);
    const r = cli(["dig", "claude", s.main, "main", "--level", "full", "--budget-bytes", "5000000"]);
    expect(r.status).toBe(0);
    expect(Buffer.byteLength(r.stdout)).toBeLessThanOrEqual(28_000);
    expect(r.json).not.toBeNull();
    // the 1.4 MB entry is rendered truncated; the rest follows through `next`
    expect((r.json?.["entries"] as unknown[]).length).toBeGreaterThanOrEqual(2);
    expect(r.json?.["next"]).toBeDefined();
    expect(JSON.stringify(r.json?.["warnings"])).toContain("budget_clamped");
    expect(r.stderr).toBe("");
    expect(r.stdout.trimEnd().endsWith("}")).toBe(true);
  });
});

describe("a closed stdout and a narrowed call (final trial defects)", () => {
  const bigSession = (): string => {
    const big = "alpha bravo cedar delta ember fjord\n".repeat(40_000);
    const t = new Thread().prompt("start").tick(1)
      .assistant("m1", [toolUse("t1", "Bash", { command: "cat big" })], usage(1, 1, 0, 1)).tick(1)
      .result("t1", big).tick(1)
      .assistant("m2", [textBlock("done")], usage(1, 1, 0, 1));
    const s = writeClaudeSession({ main: t });
    tmpRoots.push(s.dir);
    return s.main;
  };

  const piped = (main: string, dir: string): { out: string; status: string; err: string } => {
    const cmd = `"${process.execPath}" "${BIN}" transcript dig claude "${main}" main --level full --budget-bytes 5000000`;
    const full = spawnSync("sh", ["-c", `${cmd} 2>/dev/null | wc -c`], { encoding: "utf8", timeout: 60_000, cwd: dir });
    const r = spawnSync("bash", ["-c", `${cmd} 2>err.txt | head -c 10 >/dev/null; echo "\${PIPESTATUS[0]}" > cli-status.txt; cat err.txt`],
      { encoding: "utf8", timeout: 60_000, cwd: dir });
    return { out: full.stdout.trim() + "|" + r.stdout, status: fs.readFileSync(path.join(dir, "cli-status.txt"), "utf8").trim(), err: r.stderr };
  };

  it("FR-ARCH-0014: output piped into a reader that closes early exits 0 with no stack trace", () => {
    const dir = tmp();
    const r = piped(bigSession(), dir);
    const [size, errText] = r.out.split("|");
    // the output ceiling keeps it at or under 28,000 bytes (FR-TRNS-0100); the early close must still exit 0 quietly
    expect(Number(size)).toBeGreaterThan(1_000);
    expect(Number(size)).toBeLessThanOrEqual(28_000);
    expect(r.status).toBe("0");
    expect(errText).toBe("");
    expect(r.err).not.toMatch(/EPIPE|\bat .*\(|Error:/);
  });

  it("exit status of the CLI itself is 0 when stdout closes early", () => {
    const dir = tmp();
    const r = piped(bigSession(), dir);
    expect(r.status).toBe("0");
    expect(fs.statSync(path.join(dir, "err.txt")).size).toBe(0);
  });

  it("--sections turns on a session whose turn rows exceed the budget names the cut", () => {
    const t = new Thread().prompt("p0").tick(1);
    for (let i = 0; i < 40; i++) {
      t.assistant(`m${i}`, [textBlock("answer " + "w".repeat(80))], usage(1, 1, 0, 1)).tick(1).prompt(`p${i + 1}`).tick(1);
    }
    const s = writeClaudeSession({ main: t });
    tmpRoots.push(s.dir);
    const r = cli(["extract", "claude", s.main, "--sections", "turns", "--budget-bytes", "3000"]);
    expect(r.status).toBe(0);
    const j = r.json!;
    const cut = (j["cut"] ?? []) as Array<{ removed: string }>;
    expect(cut.length).toBeGreaterThan(0);
    expect(cut.some((c) => c.removed.includes("turn"))).toBe(true);
  });
});

describe("thread rows under an area (final round)", () => {
  const withKid = (): { main: string; alias: string } => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("tm", "Agent", { description: "d", prompt: "do", subagent_type: "engineer" })], usage(1, 5, 2, 1)).tick(1)
      .result("tm", "started", { toolUseResult: { agentId: "aa11" } }).tick(1)
      .assistant("m2", [textBlock("done")], usage(1, 9, 0, 1));
    const kid = new Thread(true, "aa11").plain("t").tick(1).assistant("k1", [toolUse("kt", "Bash", { command: "ls" })], usage(1, 3, 1, 1)).tick(1).result("kt", "out out").tick(1).assistant("k2", [textBlock("ok")], usage(1, 4, 0, 1));
    const s = writeClaudeSession({ main, subs: [{ agentId: "aa11", thread: kid, meta: { toolUseId: "tm" } }] });
    tmpRoots.push(s.dir);
    const j = cli(["extract", "claude", s.main, "--sections", "threads"]).json!;
    return { main: s.main, alias: (j["threads"] as Array<{ alias: string }>)[1]!.alias };
  };

  it("an area naming a whole thread keeps time, output_chars and cache_read_share on its row", () => {
    const { main, alias } = withKid();
    const row = (cli(["extract", "claude", main, "--area", alias, "--sections", "threads"]).json!["threads"] as Array<Record<string, unknown>>)[0]!;
    expect(row["alias"]).toBe(alias);
    for (const f of ["time", "output_chars", "cache_read_share"]) expect(row).toHaveProperty(f);
  });

  it("an area naming a range leaves them out and a warning names the thread", () => {
    const { main } = withKid();
    const j = cli(["extract", "claude", main, "--area", "main:1-2", "--sections", "threads"]).json!;
    const row = (j["threads"] as Array<Record<string, unknown>>)[0]!;
    expect(row).not.toHaveProperty("time");
    const w = (j["warnings"] as Array<{ code: string; message: string; threads?: string[] }>).find((x) => x.message.includes("cache_read_share"));
    expect(w?.code).toBe("anomaly");
    expect(w?.threads).toEqual(["main"]);
  });
});

describe("the help topic forms named by the help text work", () => {
  it("`help transcript --topic schemas` and `transcript --help --topic schemas` both return the schemas", () => {
    const a = spawnSync(process.execPath, [BIN, "help", "transcript", "--topic", "schemas"], { encoding: "utf8", timeout: 60_000 });
    const b = cli(["--help", "--topic", "schemas"]);
    expect(a.status).toBe(0);
    expect(b.status).toBe(0);
    expect(JSON.parse(a.stdout).topic).toBe("schemas");
    expect(b.json!["topic"]).toBe("schemas");
  });
});

describe("read-only on the built binary (NFR-TRNS-0001.AC1)", () => {
  it("every subcommand with every include switch leaves bytes and mtimes of the session folder unchanged", () => {
    const snap = (dir: string): string => {
      const out: string[] = [];
      const walk = (d: string): void => {
        for (const n of fs.readdirSync(d).sort()) {
          const p = path.join(d, n);
          const st = fs.statSync(p);
          if (st.isDirectory()) walk(p);
          else out.push(`${p}:${st.size}:${st.mtimeMs}`);
        }
      };
      walk(dir);
      return out.join("\n");
    };
    const flags = ["--include-sqlite", "--include-subagent-meta", "--include-tool-results", "--include-workspace-meta"];
    for (const s of sessions) {
      const root = s.root;
      const before = snap(root);
      cli(["extract", s.agent, s.path, ...flags]);
      cli(["dig", s.agent, s.path, "main", ...flags]);
      cli(["lookup", s.agent, s.path, MARKER, ...flags]);
      expect(snap(root), s.label).toBe(before);
    }
  }, 60_000); // spawns CLI processes: bounded per test
});
