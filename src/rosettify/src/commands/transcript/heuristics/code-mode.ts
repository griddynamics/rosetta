/**
 * Tool calls a code-mode script makes (Codex `exec`: `tools.collaboration__spawn_agent({...})`, `tools.exec_command({...})`).
 * The script is read as text, never run (FR-TRNS-0038): only literal argument values are taken; any other value is absent.
 * Collaboration calls become item-layer calls of the script call (FR-TRNS-0114); `cmd` values class its output (FR-TRNS-0075).
 */
export type Literal = string | number | boolean | null;
export interface ScriptCall { fn: string; args: Record<string, Literal> }

const CALL = /\btools\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
const NUMBER = /^-?(?:\d[\d_]*)(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const IDENT = /^[A-Za-z_$][\w$]*/;

/** End index (exclusive) of the string literal that starts at `i`, and its value when it has no substitution. */
function stringAt(s: string, i: number): { end: number; value?: string } {
  const q = s[i] as string;
  let out = "";
  let subst = false;
  for (let k = i + 1; k < s.length; k++) {
    const ch = s[k] as string;
    if (ch === "\\") {
      const nx = s[k + 1] ?? "";
      out += nx === "n" ? "\n" : nx === "t" ? "\t" : nx;
      k++;
    } else if (ch === q) return { end: k + 1, ...(subst ? {} : { value: out }) };
    else {
      if (q === "`" && ch === "$" && s[k + 1] === "{") subst = true;
      out += ch;
    }
  }
  return { end: s.length };
}

/** Index after the balanced bracket group that starts at `i` (strings inside are skipped). */
function skipGroup(s: string, i: number): number {
  let depth = 0;
  for (let k = i; k < s.length; k++) {
    const ch = s[k] as string;
    if (ch === "\"" || ch === "'" || ch === "`") { k = stringAt(s, k).end - 1; continue; }
    if (ch === "{" || ch === "[" || ch === "(") depth++;
    else if (ch === "}" || ch === "]" || ch === ")") {
      depth--;
      if (depth === 0) return k + 1;
    }
  }
  return s.length;
}

/** Index of the next `,` or `}` at depth 0 from `i`: the end of a value that is not a literal. */
function skipValue(s: string, i: number): number {
  for (let k = i; k < s.length; k++) {
    const ch = s[k] as string;
    if (ch === "," || ch === "}") return k;
    if (ch === "\"" || ch === "'" || ch === "`") k = stringAt(s, k).end - 1;
    else if (ch === "{" || ch === "[" || ch === "(") k = skipGroup(s, k) - 1;
  }
  return s.length;
}

const ws = (s: string, i: number): number => {
  while (i < s.length && /\s/.test(s[i] as string)) i++;
  return i;
};

/** Parses the object literal at `i` (`{key: literal, ...}`); keys whose value is not a literal are left out. */
export function objectLiteral(s: string, i: number): Record<string, Literal> {
  const out: Record<string, Literal> = {};
  if (s[i] !== "{") return out;
  let k = i + 1;
  while (k < s.length) {
    k = ws(s, k);
    const ch = s[k];
    if (ch === undefined || ch === "}") break;
    if (ch === ",") { k++; continue; }
    let key: string | undefined;
    if (ch === "\"" || ch === "'") {
      const r = stringAt(s, k);
      key = r.value;
      k = r.end;
    } else {
      const m = IDENT.exec(s.slice(k, k + 200));
      if (!m) { k = skipValue(s, k); continue; }
      key = m[0];
      k += m[0].length;
    }
    k = ws(s, k);
    if (s[k] !== ":") { k = skipValue(s, k); continue; } // shorthand `{a}` or a spread: no literal value
    k = ws(s, k + 1);
    const v = s[k];
    let value: Literal | undefined;
    if (v === "\"" || v === "'" || v === "`") {
      const r = stringAt(s, k);
      value = r.value;
      k = r.end;
    } else {
      const rest = s.slice(k, k + 40);
      const num = NUMBER.exec(rest);
      const word = IDENT.exec(rest)?.[0];
      if (num) { value = Number(num[0].replace(/_/g, "")); k += num[0].length; }
      else if (word === "true" || word === "false" || word === "null") { value = word === "null" ? null : word === "true"; k += word.length; }
    }
    const end = skipValue(s, k);
    // a literal followed by more expression (`"a" + b`, `20000 * n`) is no literal
    if (value !== undefined && s.slice(k, end).trim() === "" && key !== undefined) out[key] = value;
    k = end;
  }
  return out;
}

/** The tool calls of a code-mode script (`tools.<name>(...)`), in source order. */
export function scriptCalls(input: string): ScriptCall[] {
  if (!input.includes("tools.")) return [];
  const out: ScriptCall[] = [];
  CALL.lastIndex = 0;
  for (let m = CALL.exec(input); m !== null; m = CALL.exec(input)) {
    const at = ws(input, m.index + m[0].length);
    out.push({ fn: m[1] as string, args: input[at] === "{" ? objectLiteral(input, at) : {} });
    // an unbalanced group runs to the end of the script: no call after it is read (keeps the scan linear)
    if (input[at] === "{" && skipGroup(input, at) >= input.length) break;
  }
  return out;
}

const COLLAB = "collaboration__";

/** The collaboration calls of a code-mode script, names without the namespace. */
export const collabCalls = (input: string): ScriptCall[] =>
  input.includes(COLLAB) ? scriptCalls(input).filter((c) => c.fn.startsWith(COLLAB)).map((c) => ({ fn: c.fn.slice(COLLAB.length), args: c.args })) : [];

/** A `timed_out: true` return in the output of a script (any output part, FR-TRNS-0078). */
export const outputTimedOut = (text: string): boolean => /"timed_out"\s*:\s*true\b/.test(text);
