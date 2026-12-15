/**
 * Copilot workspace sidecars (FR-TRNS-0022), read only when `include_workspace_meta` is true: the CLI
 * `<session>/workspace.yaml` and the VS Code `<hash>/workspace.json`. A missing or unreadable file adds one
 * `sidecar_unreadable` warning for the kind and never fails the call. No YAML dependency (NFR-STAB-0002).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { WorkspaceMeta } from "../../output-types.js";
import type { Warnings } from "../../types.js";

type PathMod = Pick<typeof path, "join" | "dirname">;

/** `<session>/events.jsonl` to `<session>/workspace.yaml`. */
export const yamlPathOf = (events: string, pm: PathMod = path): string => pm.join(pm.dirname(events), "workspace.yaml");

/** `<hash>/chatSessions/<id>.jsonl` to `<hash>/workspace.json`. */
export const workspaceJsonPathOf = (chat: string, pm: PathMod = path): string =>
  pm.join(pm.dirname(pm.dirname(chat)), "workspace.json");

const KEY = /^([A-Za-z_][\w-]*):(?:[ \t]+(.*))?$/;

/** A scalar written on one line: plain, single-quoted or double-quoted. Null when a quote is not closed on the line. */
function inline(v: string): string | null {
  const t = v.trim();
  if (t.startsWith('"')) return t.length > 1 && t.endsWith('"') ? (JSON.parse(t) as string) : null;
  if (t.startsWith("'")) return t.length > 1 && t.endsWith("'") ? t.slice(1, -1).replace(/''/g, "'") : null;
  return t;
}

/**
 * Minimal flat-YAML reader: top-level `key: value` pairs. Values may be plain, quoted (also over several lines),
 * or block scalars (`|`, `>` with `-`/`+`); an indented line after a plain scalar continues it. Throws when a line
 * fits none of these (tabs, nesting, lists), so the caller can warn instead of guessing.
 */
export function parseFlatYaml(text: string): Record<string, string> {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: Record<string, string> = {};
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] as string;
    i += 1;
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (/^\s/.test(line)) throw new Error("unexpected indentation");
    const m = KEY.exec(line);
    if (!m) throw new Error("not a key line");
    const key = m[1] as string;
    const raw0 = m[2] ?? "";
    const raw = /^\s*["'|>]/.test(raw0) ? raw0 : raw0.replace(/\s+#.*$/, "");
    const body: string[] = [];
    while (i < lines.length && (/^\s+\S/.test(lines[i] as string) || (lines[i] as string).trim() === "")) {
      body.push(lines[i] as string);
      i += 1;
    }
    while (body.length > 0 && (body[body.length - 1] as string).trim() === "") body.pop();
    const block = /^([|>])([+-]?)\d*$/.exec(raw.trim());
    if (block) {
      const widths = body.filter((l) => l.trim() !== "").map((l) => (/^ */.exec(l) as RegExpExecArray)[0].length);
      const indent = widths.length > 0 ? Math.min(...widths) : 0;
      const rows = body.map((l) => (l.trim() === "" ? "" : l.slice(indent)));
      const joined = block[1] === "|" ? rows.join("\n") : rows.join("\n").replace(/(?<!\n)\n(?!\n)/g, " ").replace(/\n\n/g, "\n");
      out[key] = block[2] === "-" ? joined : `${joined}\n`;
      continue;
    }
    const first = raw.trim();
    if (first.startsWith('"') || first.startsWith("'")) {
      let all = [first, ...body.map((l) => l.trim())].join(" ");
      const q = first[0] as string;
      if (!(all.length > 1 && all.endsWith(q))) throw new Error("unterminated quoted scalar");
      if (q === '"') all = all.replace(/\n/g, " ");
      const v = inline(all);
      if (v === null) throw new Error("unterminated quoted scalar");
      out[key] = v;
      continue;
    }
    out[key] = [first, ...body.map((l) => l.trim()).filter((l) => l !== "")].filter((l) => l !== "").join(" ");
  }
  return out;
}

const pick = (o: Record<string, unknown>, k: string): string | undefined => (typeof o[k] === "string" ? (o[k] as string) : undefined);

/** Workspace values of a parsed `workspace.yaml`: name, summary, client (`client_name`), git root. */
export function workspaceOfYaml(y: Record<string, unknown>): WorkspaceMeta {
  const out: WorkspaceMeta = {};
  const name = pick(y, "name");
  const summary = pick(y, "summary");
  const client = pick(y, "client_name");
  const root = pick(y, "git_root");
  if (name !== undefined) out.name = name;
  if (summary !== undefined) out.summary = summary;
  if (client !== undefined) out.client = client;
  if (root !== undefined) out.git_root = root;
  return out;
}

/** The workspace folder of a parsed `workspace.json`: `folder`, else `workspace` (multi-root), as written. */
export function workspaceOfJson(j: unknown): WorkspaceMeta {
  const o = typeof j === "object" && j !== null ? (j as Record<string, unknown>) : {};
  const folder = pick(o, "folder") ?? pick(o, "workspace");
  return folder !== undefined ? { workspace_folder: folder } : {};
}

export type WorkspaceKind = "yaml" | "json";

/** Reads one workspace sidecar; on any failure adds one warning for the kind and returns undefined. */
export async function readWorkspace(kind: WorkspaceKind, file: string, w: Warnings): Promise<WorkspaceMeta | undefined> {
  try {
    const text = await fs.promises.readFile(file, "utf8");
    return kind === "yaml" ? workspaceOfYaml(parseFlatYaml(text)) : workspaceOfJson(JSON.parse(text));
  } catch {
    const name = kind === "yaml" ? "workspace.yaml" : "workspace.json";
    w.add({
      code: "sidecar_unreadable", key: `copilot-${name}`, count: 1,
      message: `${name} is missing or not readable; the session has no workspace values from it`,
    });
    return undefined;
  }
}
