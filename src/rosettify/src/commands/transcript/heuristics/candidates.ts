/**
 * Regex artifact sweep (FR-TRNS-0080, method `regex-heuristic`). Pure. Scans every string field of an entry that holds a tool
 * call or a tool result for path-like tokens, URLs and search queries. Candidates are guesses: they are counted apart from every
 * exact artifact count and never merged into one. Unresolved shell variables (`$`) are never reported.
 */
import type { EntryFacts } from "../dialects/types.js";
import { filesTable } from "../tables/files.js";

export interface Candidate {
  kind: "file" | "url" | "query";
  value: string;
  source: "input" | "output";
}

export const MAX_PER_ENTRY = 100;
const MAX_TOKEN = 400;
const MAX_SCAN = 200_000;
const MAX_DEPTH = 14;

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const URL_RE = /(?:https?|file):\/\/[^\s"'`<>()[\]{}\\,;|^$]+|git@[\w.-]+:[\w./~@+-]+/g;
const SEG = "[\\w.@+-]";
const TAIL = "[^\\s\"'`<>()[\\]{}\\\\,;|*?$=]";
const PATH_RES: RegExp[] = [
  // absolute with two or more segments, or one segment with an extension (a lone `/word` is a slash command)
  new RegExp(`(?<![\\w.:/~$}-])/${SEG}+(?:/${TAIL}+|\\.[A-Za-z][A-Za-z0-9]{0,7}(?![\\w]))`, "g"),
  new RegExp(`(?<![\\w.:/~$}-])~/${TAIL}+`, "g"),
  new RegExp(`(?<![\\w.:/~$}-])\\.{1,2}/${TAIL}+`, "g"),
  new RegExp(`(?<![\\w:~$}-])[A-Za-z]:[\\\\/][^\\s"'\`<>()[\\]{}|*?$,;]+`, "g"),
];
/** Relative: a maximal `seg/seg...` token (no backtracking), kept when its last segment has an extension. */
const REL_RE = new RegExp(`(?<![\\w.:/~$}@-])${SEG}+(?:/${SEG}*)+`, "g");
const EXT_END = /\/[\w.@+-]*\.[A-Za-z][A-Za-z0-9]{0,7}$/;
const NAME_RE = new RegExp(`(?<![\\w./\\\\$}-])(?:${filesTable.skillFiles.concat(filesTable.ruleFiles, filesTable.knownNames).map(escape).join("|")})(?![\\w/-])`, "g");
const INPUT_KEY = /(^|\.)(input|arguments|args|params|parameters|command|cmd|script|code|patch|toolInput|tool_input|rawInput|rawArgs)(\.|\[|$)/i;
const QUERY_KEY = /(^|\.)(query|queries|q|search_query|pattern)(\.|\[|$)/i;
/** Result-like keys: only strings under one of them are swept as `output` (record envelope fields such as cwd are not). */
const OUTPUT_KEY = /(^|\.)(content|output|outputs|result|results|stdout|stderr|toolUseResult|aggregated_output|resultDetails|error|text)(\.|\[|$)/i;
/** Device files and interpreter launchers named in nearly every shell call; never an artifact. */
const NOISE = new Set(["/dev/null", "/dev/stdout", "/dev/stderr", "/dev/stdin", "/dev/tty", "/usr/bin/env", "/bin/sh", "/bin/bash", "/bin/zsh"]);

const trimEnd = (v: string): string => v.replace(/[.:!?]+$/, "");

/** Encoded binary (base64, data URIs): its `/` and `+` look like paths, so it is never swept. Checked on a prefix only. */
const BASE64_HEAD = /^(?:data:[\w/+.-]+;base64,)?[A-Za-z0-9+/=_-]{256,}/;
export const opaque = (text: string): boolean => text.length >= 256 && BASE64_HEAD.test(text.slice(0, 600));

/** Candidates of one string. */
export function sweepString(text: string, source: Candidate["source"], out: Map<string, Candidate>): void {
  if (opaque(text)) return;
  const s = text.length > MAX_SCAN ? text.slice(0, MAX_SCAN) : text;
  if (s.indexOf("/") < 0 && s.indexOf(".") < 0) return;
  const put = (kind: Candidate["kind"], raw: string): void => {
    if (out.size >= MAX_PER_ENTRY) return;
    const value = trimEnd(raw);
    if (value.length < 2 || value.length > MAX_TOKEN || value.includes("$") || NOISE.has(value)) return;
    const k = `${kind}\0${value}\0${source}`;
    if (!out.has(k)) out.set(k, { kind, value, source });
  };
  // without a `/` (or a drive `\`) only a known file name can match
  if (s.indexOf("/") < 0 && s.indexOf("\\") < 0) {
    for (const m of s.matchAll(NAME_RE)) put("file", m[0]);
    return;
  }
  const rest = s.replace(URL_RE, (m) => (put("url", m.replace(/[.:!?]+$/, "")), " "));
  for (const re of PATH_RES) for (const m of rest.matchAll(re)) put("file", m[0]);
  for (const m of rest.matchAll(REL_RE)) if (EXT_END.test(m[0])) put("file", m[0]);
  for (const m of rest.matchAll(NAME_RE)) put("file", m[0]);
}

/** Every string leaf of a record with its dotted key path. Cycles cannot occur (parsed JSON); depth is capped. */
function leaves(v: unknown, path: string, depth: number, fn: (path: string, text: string) => void): void {
  if (typeof v === "string") fn(path, v);
  else if (depth >= MAX_DEPTH || v === null || typeof v !== "object") return;
  else if (Array.isArray(v)) for (const x of v) leaves(x, `${path}[]`, depth + 1, fn);
  else for (const [k, x] of Object.entries(v)) leaves(x, path === "" ? k : `${path}.${k}`, depth + 1, fn);
}

/**
 * Candidates of one raw record. Only records with a tool call or a tool result are swept: strings under an input-like key are
 * source `input`; with a result fact the strings under a result-like key are source `output`; envelope strings are never swept. Search queries come from query-like keys of search tools.
 */
export function sweepRecord(record: unknown, facts: readonly EntryFacts[]): Candidate[] {
  const hasCall = facts.some((f) => f.call !== undefined);
  const hasResult = facts.some((f) => f.result !== undefined);
  if (!hasCall && !hasResult) return [];
  const searchTool = facts.some((f) => f.call !== undefined && (f.call.tool.kind === "search" || f.call.tool.kind === "websearch"));
  const out = new Map<string, Candidate>();
  leaves(record, "", 0, (path, text) => {
    const input = INPUT_KEY.test(path);
    if (input) sweepString(text, "input", out);
    else if (hasResult && OUTPUT_KEY.test(path)) sweepString(text, "output", out);
    if (searchTool && hasCall && QUERY_KEY.test(path) && text.length >= 2 && text.length <= MAX_TOKEN && out.size < MAX_PER_ENTRY) {
      out.set(`query\0${text}\0input`, { kind: "query", value: text, source: "input" });
    }
  });
  return [...out.values()];
}
