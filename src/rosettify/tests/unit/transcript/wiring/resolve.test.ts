/** resolveSession / discoverSession over an injected registry. 0002, 0012, 0015, 0016, 0017, 0020. */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { resolveSession } from "../../../../src/commands/transcript/session/resolve.js";
import { discoverSession, openSession } from "../../../../src/commands/transcript/session/files.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { defaultRegistry } from "../../../../src/commands/transcript/dialects/index.js";
import { fakeRegistry } from "./fake-dialects.js";
import { syntheticId } from "../../../fixtures/transcript/ids.js";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-resolve-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const write = (rel: string, content: string): string => {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
};
const params = (agent: string, p: string, extra: Record<string, unknown> = {}) =>
  resolveParams({ subcommand: "extract", agent, path: p, ...extra }, "extract");
const err = async (agent: string, p: string, extra: Record<string, unknown> = {}) => {
  const r = await resolveSession(params(agent, p, extra), fakeRegistry());
  expect(r).toBeInstanceOf(TranscriptError);
  return r as TranscriptError;
};

describe("resolveSession errors", () => {
  it("FR-TRNS-0012.AC3: missing path is path_not_found without help", async () => {
    const e = await err("claude", path.join(dir, "nope.jsonl"));
    expect(e.code).toBe("path_not_found");
    expect(e.toEnvelope().include_help).toBe(false);
  });
  it("FR-TRNS-0012.AC4: a folder is invalid_path", async () => {
    expect((await err("claude", dir)).code).toBe("invalid_path");
  });
  it("FR-TRNS-0015.AC5: missing codex_root names codex_root", async () => {
    const p = write("a.jsonl", '{"type":"session_meta"}\n');
    const e = await err("codex", p, { codex_root: path.join(dir, "gone") });
    expect(e.code).toBe("path_not_found");
    expect(e.detail).toContain("codex_root");
  });
  it("a file given as codex_root is invalid_path", async () => {
    const p = write("a.jsonl", '{"type":"session_meta"}\n');
    const e = await err("codex", p, { codex_root: p });
    expect(e.code).toBe("invalid_path");
    expect(e.detail).toContain("codex_root");
  });
  it("FR-TRNS-0016.AC1: a Codex file given as claude names codex", async () => {
    const e = await err("claude", write("a.jsonl", '{"type":"session_meta"}\n'));
    expect(e.code).toBe("agent_mismatch");
    expect(e.detail).toContain("looks like: codex");
  });
  it("names the agent, not the store, for a copilot file", async () => {
    const e = await err("claude", write("a.jsonl", '{"type":"session.start"}\n'));
    expect(e.detail).toContain("looks like: copilot");
  });
  it("agent_mismatch without a detected agent for unknown, empty and unparsable files", async () => {
    for (const content of ['{"type":"zzz"}\n', "", "not json\n"]) {
      const e = await err("claude", write("b.jsonl", content));
      expect(e.code).toBe("agent_mismatch");
      expect(e.detail).toContain("no supported format recognized");
    }
  });
  it("FR-TRNS-0002.AC2 / 0016.AC3: an unsupported store is reported by the dialect verdict", async () => {
    const e = await err("copilot", write("other.jsonl", '{"type":"session.start"}\n'));
    expect(e.code).toBe("unsupported_store");
  });
  it("FR-TRNS-0017.AC1: a subagent file is not_main_file with the main path", async () => {
    const e = await err("claude", write("s/subagents/agent-x.jsonl", '{"type":"user"}\n'));
    expect(e.code).toBe("not_main_file");
    expect(e.detail).toContain(path.join(dir, "s", "main.jsonl"));
  });
});

describe("resolveSession success", () => {
  it("returns dialect, session id and the path as given", async () => {
    const id = syntheticId(1);
    const p = write(`${id}.jsonl`, '{"type":"user"}\n');
    const r = await resolveSession(params("claude", p), fakeRegistry());
    expect(r).not.toBeInstanceOf(TranscriptError);
    if (r instanceof TranscriptError) return;
    expect(r.sessionId).toBe(id);
    expect(r.givenPath).toBe(p);
    expect(r.path).toBe(p);
    expect(r.dialect.id).toBe("claude");
    expect(r.warnings).toEqual([]);
  });
  it("copilot tries both stores; the matching one wins", async () => {
    const p = write("c.jsonl", '{"type":"kind0"}\n');
    const r = await resolveSession(params("copilot", p), fakeRegistry());
    expect(r).not.toBeInstanceOf(TranscriptError);
    if (!(r instanceof TranscriptError)) expect(r.dialect.id).toBe("copilot-vscode");
  });
  it("FR-TRNS-0012.AC2: a .json with a .jsonl twin reads the twin and warns once with the .json path", async () => {
    const json = write("c.json", '{"type":"kind0"}\n');
    const twin = write("c.jsonl", '{"type":"kind0"}\n');
    const r = await resolveSession(params("copilot", json), fakeRegistry());
    if (r instanceof TranscriptError) throw new Error("unexpected");
    expect(r.path).toBe(twin);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]!.code).toBe("twin_session_file");
    expect(r.warnings[0]!.message).toContain(json);
  });
  it("FR-TRNS-0002.AC3: a .json without a twin is read itself", async () => {
    const json = write("d.json", '{"type":"kind0"}\n');
    const r = await resolveSession(params("copilot", json), fakeRegistry());
    if (r instanceof TranscriptError) throw new Error("unexpected");
    expect(r.path).toBe(json);
    expect(r.warnings).toEqual([]);
  });
  it("keeps a valid codex_root", async () => {
    const p = write("a.jsonl", '{"type":"session_meta"}\n');
    const r = await resolveSession(params("codex", p, { codex_root: dir }), fakeRegistry());
    if (r instanceof TranscriptError) throw new Error("unexpected");
    expect(r.codexRoot).toBe(dir);
  });
});

describe("discoverSession / openSession", () => {
  it("FR-TRNS-0020.AC1: lists transcript files only and merges resolve warnings", async () => {
    write("c.jsonl", '{"type":"kind0"}\n');
    const json = write("c.json", '{"type":"kind0"}\n');
    write("c.meta.json", "{}");
    const p = params("copilot", json);
    const r = await resolveSession(p, fakeRegistry());
    if (r instanceof TranscriptError) throw new Error("unexpected");
    const d = await discoverSession(r, p);
    expect(d.files.map((f) => path.basename(f.path))).toEqual(["c.jsonl"]);
    expect(d.warnings.map((w) => w.code)).toEqual(["twin_session_file"]);
  });
  it("openSession returns the error of resolve, or both stages", async () => {
    const bad = await openSession(params("claude", path.join(dir, "no")), fakeRegistry());
    expect(bad).toBeInstanceOf(TranscriptError);
    const p = write("a.jsonl", '{"type":"user"}\n');
    const ok = await openSession(params("claude", p), fakeRegistry());
    expect(ok).not.toBeInstanceOf(TranscriptError);
    if (!(ok instanceof TranscriptError)) expect(ok.discovered.files).toHaveLength(1);
  });
});

describe("default registry", () => {
  it("has five dialects mapped onto four agents", () => {
    expect(defaultRegistry.all()).toHaveLength(5);
    expect(defaultRegistry.forAgent("copilot").map((d) => d.id)).toEqual(["copilot-cli", "copilot-vscode"]);
    expect(defaultRegistry.forAgent("claude")).toHaveLength(1);
  });
  it("every dialect is real: none throws a not-available error on a foreign record", () => {
    for (const d of defaultRegistry.all()) {
      let msg = "";
      try {
        d.classify({}, "x");
      } catch (e) {
        msg = String(e);
      }
      expect(msg).not.toMatch(/not available yet/);
    }
  });
});
