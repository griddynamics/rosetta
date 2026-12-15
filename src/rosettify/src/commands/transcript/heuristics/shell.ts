/** Shell command parsing for artifacts. FR-TRNS-0081, FR-TRNS-0080 (method shell-heuristic), FR-TRNS-0039. Pure: no I/O, no network. */
import type { Artifact } from "../types.js";
import { shellTable, type ShellOp } from "../tables/shell.js";

interface Redirect {
  op: ">" | ">>" | "<";
  target: string;
}
interface Segment {
  words: string[];
  redirects: Redirect[];
}
interface Flag {
  name: string;
  value?: string;
}

const MAX_DEPTH = 3;
const URL_RE = /https?:\/\/[^\s'"`<>()\\]+/g;

/** Split into segments; null = unparseable (unclosed quote or substitution). Heredoc bodies are skipped. */
function parse(cmd: string): Segment[] | null {
  const segs: Segment[] = [];
  let words: string[] = [];
  let redirects: Redirect[] = [];
  let buf = "";
  let inWord = false;
  let pending: ">" | ">>" | "<" | "ignore" | null = null;
  const heredocs: Array<{ delim: string; dash: boolean }> = [];
  let i = 0;
  const n = cmd.length;

  const endWord = (): void => {
    if (!inWord) return;
    if (pending === "ignore") {
      // here-string or fd duplication target: not a file
    } else if (pending) redirects.push({ op: pending, target: buf });
    else words.push(buf);
    pending = null;
    buf = "";
    inWord = false;
  };
  const endSegment = (): void => {
    endWord();
    pending = null;
    if (words.length || redirects.length) segs.push({ words, redirects });
    words = [];
    redirects = [];
  };
  const balanced = (open: string, close: string): boolean => {
    // at cmd[i] === open; append the raw balanced text to buf
    let depth = 0;
    for (let j = i; j < n; j++) {
      const ch = cmd[j];
      if (ch === open) depth++;
      else if (ch === close && --depth === 0) {
        buf += cmd.slice(i, j + 1);
        inWord = true;
        i = j + 1;
        return true;
      }
    }
    return false;
  };

  while (i < n) {
    const c = cmd[i]!;
    if (c === "'") {
      const e = cmd.indexOf("'", i + 1);
      if (e < 0) return null;
      buf += cmd.slice(i + 1, e);
      inWord = true;
      i = e + 1;
    } else if (c === '"') {
      let j = i + 1;
      let closed = false;
      while (j < n) {
        const d = cmd[j]!;
        if (d === "\\" && j + 1 < n) {
          const nx = cmd[j + 1]!;
          buf += '"\\$`'.includes(nx) ? nx : d + nx;
          j += 2;
        } else if (d === '"') {
          closed = true;
          break;
        } else {
          buf += d;
          j++;
        }
      }
      if (!closed) return null;
      inWord = true;
      i = j + 1;
    } else if (c === "\\") {
      if (i + 1 < n) {
        if (cmd[i + 1] !== "\n") {
          buf += cmd[i + 1];
          inWord = true;
        }
        i += 2;
      } else i++;
    } else if (c === " " || c === "\t" || c === "\r") {
      endWord();
      i++;
    } else if (c === "\n") {
      endSegment();
      i++;
      while (heredocs.length) {
        const h = heredocs.shift()!;
        while (i < n) {
          let e = cmd.indexOf("\n", i);
          if (e < 0) e = n;
          let line = cmd.slice(i, e).replace(/\r$/, "");
          if (h.dash) line = line.replace(/^\t+/, "");
          i = Math.min(e + 1, n);
          if (line === h.delim) break;
        }
      }
    } else if (c === "$" && cmd[i + 1] === "(") {
      buf += "$";
      i++;
      if (!balanced("(", ")")) return null;
    } else if (c === "`") {
      const e = cmd.indexOf("`", i + 1);
      if (e < 0) return null;
      buf += cmd.slice(i, e + 1);
      inWord = true;
      i = e + 1;
    } else if (c === "#" && !inWord) {
      const e = cmd.indexOf("\n", i);
      i = e < 0 ? n : e;
    } else if (c === "|") {
      endSegment();
      i += cmd[i + 1] === "|" || cmd[i + 1] === "&" ? 2 : 1;
    } else if (c === ";") {
      endSegment();
      i++;
    } else if (c === "&") {
      if (cmd[i + 1] === ">") {
        endWord();
        pending = cmd[i + 2] === ">" ? ">>" : ">";
        i += cmd[i + 2] === ">" ? 3 : 2;
      } else {
        endSegment();
        i += cmd[i + 1] === "&" ? 2 : 1;
      }
    } else if (c === "(" || c === ")") {
      endWord();
      i++;
    } else if (c === ">" || c === "<") {
      if (inWord && /^\d+$/.test(buf)) {
        buf = "";
        inWord = false;
      } else endWord();
      if (c === "<" && cmd[i + 1] === "<" && cmd[i + 2] === "<") {
        pending = "ignore";
        i += 3;
      } else if (c === "<" && cmd[i + 1] === "<") {
        i += 2;
        const dash = cmd[i] === "-";
        if (dash) i++;
        while (cmd[i] === " " || cmd[i] === "\t") i++;
        let delim = "";
        const q = cmd[i];
        if (q === "'" || q === '"') {
          const e = cmd.indexOf(q, i + 1);
          if (e < 0) return null;
          delim = cmd.slice(i + 1, e);
          i = e + 1;
        } else {
          const m = /^[^\s;|&<>()]+/.exec(cmd.slice(i));
          if (!m) return null;
          delim = m[0].replace(/\\/g, "");
          i += m[0].length;
        }
        heredocs.push({ delim, dash });
      } else if ((c === "<" || c === ">") && cmd[i + 1] === "(") {
        i++;
        if (!balanced("(", ")")) return null;
      } else if (c === ">" && cmd[i + 1] === "&") {
        pending = "ignore";
        i += 2;
      } else {
        pending = c === ">" && cmd[i + 1] === ">" ? ">>" : c;
        i += c === ">" && (cmd[i + 1] === ">" || cmd[i + 1] === "|") ? 2 : 1;
      }
    } else {
      buf += c;
      inWord = true;
      i++;
    }
  }
  endSegment();
  return segs;
}

function splitArgs(args: string[], valueOpts: string[]): { flags: Flag[]; pos: string[] } {
  const flags: Flag[] = [];
  const pos: string[] = [];
  let rest = false;
  for (let k = 0; k < args.length; k++) {
    const a = args[k]!;
    if (rest) pos.push(a);
    else if (a === "--") rest = true;
    else if (a.startsWith("--") && a.includes("=")) {
      const eq = a.indexOf("=");
      flags.push({ name: a.slice(0, eq), value: a.slice(eq + 1) });
    } else if (a.length > 1 && a.startsWith("-")) {
      if (valueOpts.includes(a) && k + 1 < args.length) flags.push({ name: a, value: args[++k]! });
      else flags.push({ name: a });
    } else pos.push(a);
  }
  return { flags, pos };
}

const art = (kind: Artifact["kind"], value: string, op?: ShellOp, via?: string): Artifact => {
  const a: Artifact = { kind, value, method: "shell-heuristic" };
  if (op) a.op = op;
  if (via) a.via = via;
  return a;
};
/** An unresolved shell variable ($f, ${x}) names no file. */
const UNRESOLVED_VAR_RE = /\$[{A-Za-z_0-9@*#?(]/;
/** `via` names the source: the verb (`cat`, `sed`, `wc`, `python`, ...), `sed -i`, `tee -a` or the redirect (`>`, `>>`, `<`). */
const file = (value: string, op: ShellOp, out: Artifact[], via: string): void => {
  if (value && !UNRESOLVED_VAR_RE.test(value) && !shellTable.ignoredTargets.includes(value)) out.push(art("file", value, op, via));
};
const verbOps = (verb: string): string | undefined => Object.keys(shellTable.verbs).find((k) => shellTable.verbs[k]!.includes(verb));

function gitArtifacts(args: string[], out: Artifact[]): void {
  let k = 0;
  while (k < args.length && args[k]!.startsWith("-")) k += shellTable.gitGlobalValueOptions.includes(args[k]!) ? 2 : 1;
  const sub = args[k];
  if (!sub) return;
  out.push(art("git", `git ${sub}`));
  const row = shellTable.git[sub];
  if (!row || row.paths === "none") return;
  const rest = args.slice(k + 1);
  const dd = rest.indexOf("--");
  const paths = row.paths === "dashdash" ? (dd < 0 ? [] : rest.slice(dd + 1)) : rest.filter((a, idx) => (dd < 0 || idx < dd) && !a.startsWith("-")).concat(dd < 0 ? [] : rest.slice(dd + 1));
  for (const p of paths) if (p) out.push(art("file", p, row.op, "git"));
}

function scriptArtifacts(verb: string, args: string[], out: Artifact[]): void {
  let a = args;
  const inPlace = verb === "sed" && a.some((x) => (!x.startsWith("--") && /^-[A-Za-z]*i/.test(x)) || x.startsWith("--in-place"));
  if (inPlace) {
    const idx = a.findIndex((x) => x === "-i");
    if (idx >= 0 && a[idx + 1] === "") a = a.filter((_, j) => j !== idx + 1);
  }
  const { flags, pos } = splitArgs(a, shellTable.optionsWithValue[verb] ?? []);
  const hasScript = flags.some((f) => ["-e", "-f", "--expression", "--file"].includes(f.name));
  for (const p of hasScript ? pos : pos.slice(1)) file(p, inPlace ? "edit" : "read", out, inPlace ? `${verb} -i` : verb);
}

function searchArtifacts(verb: string, args: string[], out: Artifact[]): void {
  if (verb === "find") {
    for (const a of args) {
      if (a.startsWith("-") || a === "(" || a === "!" || a === ",") break;
      file(a, "search", out, verb);
    }
    return;
  }
  const { flags, pos } = splitArgs(args, shellTable.optionsWithValue[verb] ?? []);
  if (verb === "rg" && flags.some((f) => f.name === "--files")) {
    for (const p of pos) file(p, "list", out, verb);
    return;
  }
  const patternFlags = flags.filter((f) => shellTable.patternOptions.includes(f.name));
  for (const f of patternFlags) if (f.value && shellTable.queryOptions.includes(f.name)) out.push(art("query", f.value, "search"));
  let paths = pos;
  if (!patternFlags.length) {
    if (pos[0] !== undefined) out.push(art("query", pos[0], "search"));
    paths = pos.slice(1);
  }
  for (const p of paths) file(p, "search", out, verb);
}

function transferArtifacts(verb: string, op: "copy" | "move", args: string[], out: Artifact[]): void {
  const { flags, pos } = splitArgs(args, shellTable.optionsWithValue[verb] ?? []);
  const t = flags.find((f) => f.name === "-t" || f.name === "--target-directory")?.value;
  const srcs = t !== undefined || pos.length < 2 ? pos : pos.slice(0, -1);
  const dest = t !== undefined ? t : pos.length >= 2 ? pos[pos.length - 1] : undefined;
  for (const s of srcs) file(s, op, out, verb);
  if (dest) file(dest, "create", out, verb);
}

function interpreterArtifacts(name: string, args: string[], out: Artifact[]): boolean {
  const key = shellTable.interpreterAliases[name] ?? name.replace(/^(python)[\d.]+$/, "$1");
  const row = shellTable.interpreters[key];
  if (!row) return false;
  let code: string | undefined;
  for (let k = 0; k < args.length && code === undefined; k++) {
    const a = args[k]!;
    if (row.flags.includes(a)) code = args[k + 1];
    else if (a.startsWith("--") && row.flags.some((f) => a.startsWith(f + "="))) code = a.slice(a.indexOf("=") + 1);
  }
  if (code === undefined) return true;
  for (const p of row.patterns) for (const m of code.matchAll(p.re)) if (m[1]) file(m[1], p.op, out, key);
  return true;
}

function segmentArtifacts(seg: Segment, out: Artifact[], depth: number): void {
  for (const r of seg.redirects) file(r.target, r.op === ">" ? "write" : r.op === ">>" ? "append" : "read", out, r.op);
  let w = seg.words.slice();
  for (;;) {
    const head = w[0];
    if (head === undefined) return;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(head) || shellTable.keywords.includes(head)) w.shift();
    else if (shellTable.wrappers.includes(head.replace(/^.*\//, ""))) {
      w.shift();
      while (w[0] !== undefined && (w[0].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]))) w.shift();
    } else break;
  }
  const verb = (w[0] ?? "").replace(/^.*\//, "");
  const args = w.slice(1);

  if (shellTable.shells.includes(verb)) {
    const k = args.findIndex((a) => shellTable.shellFlags.includes(a));
    const inner = k >= 0 ? args[k + 1] : undefined;
    if (inner !== undefined && depth < MAX_DEPTH) {
      const segs = parse(inner);
      if (segs) for (const s of segs) segmentArtifacts(s, out, depth + 1);
    }
    return;
  }
  if (verb === "git") gitArtifacts(args, out);
  else if (verb === "tee") {
    const { flags, pos } = splitArgs(args, []);
    const op = flags.some((f) => f.name === "-a" || f.name === "--append") ? "append" : "write";
    for (const p of pos) file(p, op, out, op === "append" ? "tee -a" : "tee");
  }
  else if (interpreterArtifacts(verb, args, out)) {
    // one-liner scanned
  } else {
    const group = verbOps(verb);
    if (group === "read") for (const p of splitArgs(args, shellTable.optionsWithValue[verb] ?? []).pos) file(p, "read", out, verb);
    else if (group === "script") scriptArtifacts(verb, args, out);
    else if (group === "search") searchArtifacts(verb, args, out);
    else if (group === "list") for (const p of splitArgs(args, shellTable.optionsWithValue[verb] ?? []).pos) file(p, "list", out, verb);
    else if (group === "copy" || group === "move") transferArtifacts(verb, group, args, out);
    else if (group === "delete" || group === "create") for (const p of splitArgs(args, shellTable.optionsWithValue[verb] ?? []).pos) file(p, group, out, verb);
  }
  if (shellTable.urlVerbs.includes(verb)) {
    const { flags } = splitArgs(args, shellTable.optionsWithValue[verb] ?? []);
    for (const f of flags) if (f.value) file(f.value, "write", out, verb); // table lists only output options for fetchers
  }
}

/** Artifacts a shell command touches (FR-TRNS-0081). Unparseable input yields []. Relative paths are kept as given. Codex code-mode `exec` JavaScript must not be passed here. */
export function shellArtifacts(cmd: string): Artifact[] {
  const out: Artifact[] = [];
  collect(cmd, out, 0);
  return dedupe(out);
}

function collect(cmd: string, out: Artifact[], depth: number): void {
  const segs = parse(cmd);
  if (!segs) return;
  for (const s of segs) {
    segmentArtifacts(s, out, depth);
    for (const wd of s.words) for (const m of wd.matchAll(URL_RE)) out.push(art("url", m[0].replace(/[.,;]+$/, "")));
  }
}

/** One artifact per kind, value and op; a file operand of a counted verb (`countedShellOp`) wins over another source. */
function dedupe(list: Artifact[]): Artifact[] {
  const at = new Map<string, number>();
  const out: Artifact[] = [];
  for (const a of list) {
    const k = `${a.kind}\0${a.value}\0${a.op ?? ""}`;
    const i = at.get(k);
    if (i === undefined) { at.set(k, out.length); out.push(a); }
    else if (!countedShellOp(out[i]!) && countedShellOp(a)) out[i] = a;
  }
  return out;
}

/** Sources whose file operands the shell scope counts (FR-TRNS-0102): reads of the read verbs and `sed` without `-i`, writes by `>`, `tee` and `sed -i`. */
const COUNTED_READ = new Set(["cat", "head", "tail", "nl", "less", "more", "bat", "tac", "sed"]);
const COUNTED_WRITE = new Set([">", "tee", "sed -i"]);
/** A file-like operand: no glob, no directory token, and an extension or an absolute or home path. */
const fileLike = (p: string): boolean => !/[*?[\]{}]/.test(p) && !/(^|[\\/])\.{0,2}$/.test(p) && !/[\\/]$/.test(p) && (/\.[A-Za-z0-9_]{1,8}$/.test(p) || /^(\/|~\/|[A-Za-z]:[\\/])/.test(p));

const SOURCE_GROUP: Record<string, string> = {
  cat: "cat|head|tail", head: "cat|head|tail", tail: "cat|head|tail", sed: "sed -n", nl: "nl|less|more|bat|tac", less: "nl|less|more|bat|tac",
  more: "nl|less|more|bat|tac", bat: "nl|less|more|bat|tac", tac: "nl|less|more|bat|tac", ">": ">", tee: "tee", "sed -i": "sed -i", ">>": ">>|tee -a", "tee -a": ">>|tee -a",
};
/**
 * The source group of a shell file operand for `file_scopes.shell.by_source` (FR-TRNS-0102): read verbs, `>`, tee, `sed -i`, and appends
 * (`>>`, `tee -a`, listed apart and not in written); undefined for other sources and for operands that are no file.
 */
export function shellSourceOf(a: Artifact): string | undefined {
  if (a.kind !== "file" || a.method !== "shell-heuristic" || a.via === undefined || !fileLike(a.value)) return undefined;
  if (a.op === "append") return SOURCE_GROUP[a.via];
  return countedShellOp(a) && a.op !== "delete" ? SOURCE_GROUP[a.via] : undefined;
}

/** True when a shell-heuristic file artifact counts in the shell file scope: a read or write file operand (FR-TRNS-0102). */
export function countedShellOp(a: Artifact): boolean {
  if (a.kind !== "file" || a.method !== "shell-heuristic" || a.via === undefined || !fileLike(a.value)) return false;
  if (a.op === "read") return COUNTED_READ.has(a.via);
  if (a.op === "write" || a.op === "edit") return COUNTED_WRITE.has(a.via);
  return a.op === "delete";
}
